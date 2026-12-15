import { $fetch, type FetchOptions } from 'ofetch'
import { ApiError, type ApiEnvelope, type ApiErrorBody } from './types'

const apiBase = () => {
  const config = useRuntimeConfig()
  return import.meta.server ? config.apiBase : config.public.apiBase
}

type AuthRecovery = () => Promise<string | null>
type AuthRequiredHandler = () => void
type RateLimitHandler = (retryAfterSeconds: number) => void

let authRecovery: AuthRecovery | null = null
let authRecoveryPromise: Promise<string | null> | null = null
let authRequiredHandler: AuthRequiredHandler | null = null
let rateLimitHandler: RateLimitHandler | null = null
const readLimits = new Map<string, number>()
let guestSessionIdMemory = ''
const guestSessionStorageKey = 'molitva-guest-session-id'

export const configureAuthRecovery = (recovery: AuthRecovery) => {
  if (import.meta.client) authRecovery = recovery
}

export const configureAuthRequired = (handler: AuthRequiredHandler) => {
  if (import.meta.client) authRequiredHandler = handler
}

export const configureRateLimitNotice = (handler: RateLimitHandler) => {
  if (import.meta.client) rateLimitHandler = handler
}

const guestSessionId = () => {
  if (!import.meta.client) return ''
  if (guestSessionIdMemory) return guestSessionIdMemory
  try {
    const stored = localStorage.getItem(guestSessionStorageKey)
    if (stored) return (guestSessionIdMemory = stored)
    guestSessionIdMemory = crypto.randomUUID()
    localStorage.setItem(guestSessionStorageKey, guestSessionIdMemory)
    return guestSessionIdMemory
  }
  catch {
    return (guestSessionIdMemory ||= crypto.randomUUID())
  }
}

const recoverAccessToken = async () => {
  if (!authRecovery) {
    authRequiredHandler?.()
    return null
  }
  authRecoveryPromise ??= authRecovery()
    .then((token) => {
      if (!token) authRequiredHandler?.()
      return token
    })
    .finally(() => {
      authRecoveryPromise = null
    })
  return await authRecoveryPromise
}

const normalizeApiError = (error: unknown) => {
  if (error instanceof ApiError) return error

  const value = error as {
    status?: number
    statusCode?: number
    data?: ApiErrorBody
    response?: { status?: number, _data?: ApiErrorBody, headers?: Headers }
    message?: string
  }
  const body = value.data ?? value.response?._data
  const h3Body = body as ApiErrorBody & { message?: string, data?: ApiErrorBody }
  const apiError = typeof h3Body?.error === 'object' ? h3Body.error : h3Body?.data?.error
  const status = value.statusCode ?? value.status ?? value.response?.status ?? 0
  const pendingAccountToken = apiError?.code === 'AUTH_INVALID'
    && /status токена/i.test(apiError.message ?? '')
  const requestId = apiError?.requestId
  const retryAfterValue = value.response?.headers?.get('retry-after')
  const retryAfterSeconds = Math.max(1, Number.parseInt(retryAfterValue || '60', 10) || 60)
  const baseMessage = pendingAccountToken
    ? 'Ваш аккаунт находится на модерации. Доступ откроется после подтверждения администратором.'
    : apiError?.message ?? h3Body?.message ?? (status ? 'Не удалось выполнить запрос' : 'Нет связи с сервером')
  return new ApiError({
    status,
    code: apiError?.code ?? (status ? `HTTP_${status}` : 'NETWORK_ERROR'),
    message: requestId && status >= 500 ? `${baseMessage}. Код обращения: ${requestId}` : baseMessage,
    details: apiError?.details ?? [],
    requestId,
    retryAfterSeconds: status === 429 ? retryAfterSeconds : undefined,
  })
}

const isPublicReadMethod = (options: FetchOptions<'json'>) => {
  const method = String(options.method ?? 'GET').toUpperCase()
  return method === 'GET' || method === 'HEAD'
}

const notifyRateLimit = (error: ApiError, anonymousRequest: boolean, scope: string) => {
  if (error.status !== 429) return
  const retryAfterSeconds = error.retryAfterSeconds || 60
  const publicReadLimit = error.code === 'PUBLIC_READ_RATE_LIMIT_EXCEEDED'
  if (import.meta.client && anonymousRequest && publicReadLimit) {
    readLimits.set(scope, Date.now() + retryAfterSeconds * 1000)
  }
  if (!anonymousRequest || publicReadLimit) rateLimitHandler?.(retryAfterSeconds)
}

export const apiRequest = async <T>(
  path: string,
  options: FetchOptions<'json'> = {},
  { allowRecovery = true }: { allowRecovery?: boolean } = {},
) => {
  const headers = new Headers(options.headers)
  const isAuthEndpoint = path.startsWith('/api/v1/auth/')
  const scope = path.split(/[?#]/, 1)[0]!.match(/^\/(?:api\/)?v1\/[a-z-]+/)?.[0] ?? 'other'
  const publicReadLimitedUntil = import.meta.client ? readLimits.get(scope) ?? 0 : 0
  const publicReadRequest = isPublicReadMethod(options)
  if (!headers.has('accept')) headers.set('accept', 'application/json')
  if (!headers.has('authorization') && !isAuthEndpoint) {
    const sessionId = guestSessionId()
    if (sessionId) headers.set('x-guest-session-id', sessionId)
  }
  if (!headers.has('authorization') && !isAuthEndpoint && publicReadRequest && publicReadLimitedUntil > Date.now()) {
    const retryAfterSeconds = Math.max(1, Math.ceil((publicReadLimitedUntil - Date.now()) / 1000))
    const error = new ApiError({
      status: 429,
      code: 'PUBLIC_READ_RATE_LIMIT_EXCEEDED',
      message: 'Лимит просмотра исчерпан',
      details: [],
      retryAfterSeconds,
    })
    rateLimitHandler?.(retryAfterSeconds)
    throw error
  }
  const request = () => $fetch<ApiEnvelope<T>>(path, {
    baseURL: apiBase() || undefined,
    credentials: 'include',
    retry: 0,
    timeout: 12_000,
    ...options,
    headers,
  })

  try {
    return await request()
  }
  catch (error) {
    const normalized = normalizeApiError(error)
    if (!isAuthEndpoint) notifyRateLimit(normalized, !headers.has('authorization'), scope)
    const pendingAccountToken = normalized.code === 'AUTH_INVALID'
      && /аккаунт находится на модерации/i.test(normalized.message)
    if (isAuthEndpoint || import.meta.server) throw normalized
    if (normalized.status === 401 && !headers.has('authorization')) {
      authRequiredHandler?.()
      throw normalized
    }
    const mayRecover = allowRecovery && normalized.status === 401
      && headers.has('authorization')
      && !pendingAccountToken

    if (!mayRecover) throw normalized

    const token = await recoverAccessToken()
    if (!token) throw normalized
    headers.set('authorization', `Bearer ${token}`)

    try {
      return await request()
    }
    catch (retryError) {
      const retryNormalized = normalizeApiError(retryError)
      notifyRateLimit(retryNormalized, false, scope)
      if (retryNormalized.status === 401) authRequiredHandler?.()
      throw retryNormalized
    }
  }
}

export const authHeaders = (token: string | null): Record<string, string> => token
  ? { authorization: `Bearer ${token}` }
  : {}
