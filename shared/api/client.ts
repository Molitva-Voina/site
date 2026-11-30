import { $fetch, type FetchOptions } from 'ofetch'
import { ApiError, type ApiEnvelope, type ApiErrorBody } from './types'

const apiBase = () => {
  const config = useRuntimeConfig()
  return import.meta.server ? config.apiBase : config.public.apiBase
}

type AuthRecovery = () => Promise<string | null>
type AuthRequiredHandler = () => void

let authRecovery: AuthRecovery | null = null
let authRecoveryPromise: Promise<string | null> | null = null
let authRequiredHandler: AuthRequiredHandler | null = null

export const configureAuthRecovery = (recovery: AuthRecovery) => {
  authRecovery = recovery
}

export const configureAuthRequired = (handler: AuthRequiredHandler) => {
  authRequiredHandler = handler
}

const recoverAccessToken = async () => {
  if (!authRecovery) return null
  authRecoveryPromise ??= authRecovery().finally(() => {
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
    response?: { status?: number, _data?: ApiErrorBody }
    message?: string
  }
  const body = value.data ?? value.response?._data
  const h3Body = body as ApiErrorBody & { message?: string, data?: ApiErrorBody }
  const apiError = typeof h3Body?.error === 'object' ? h3Body.error : h3Body?.data?.error
  const status = value.statusCode ?? value.status ?? value.response?.status ?? 0
  const pendingAccountToken = apiError?.code === 'AUTH_INVALID'
    && /status токена/i.test(apiError.message ?? '')
  const requestId = apiError?.requestId
  const baseMessage = pendingAccountToken
    ? 'Ваш аккаунт находится на модерации. Доступ откроется после подтверждения администратором.'
    : apiError?.message ?? h3Body?.message ?? (status ? 'Не удалось выполнить запрос' : 'Нет связи с сервером')
  return new ApiError({
    status,
    code: apiError?.code ?? (status ? `HTTP_${status}` : 'NETWORK_ERROR'),
    message: requestId && status >= 500 ? `${baseMessage}. Код обращения: ${requestId}` : baseMessage,
    details: apiError?.details ?? [],
    requestId,
  })
}

export const apiRequest = async <T>(path: string, options: FetchOptions<'json'> = {}) => {
  const headers = new Headers(options.headers)
  if (!headers.has('accept')) headers.set('accept', 'application/json')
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
    const pendingAccountToken = normalized.code === 'AUTH_INVALID'
      && /аккаунт находится на модерации/i.test(normalized.message)
    const isAuthRefresh = path === '/api/v1/auth/refresh'
    if (normalized.status === 401 && !headers.has('authorization') && !isAuthRefresh) {
      authRequiredHandler?.()
      throw normalized
    }
    const mayRecover = normalized.status === 401
      && headers.has('authorization')
      && !isAuthRefresh
      && !pendingAccountToken

    if (!mayRecover) throw normalized

    const token = await recoverAccessToken()
    if (!token) {
      authRequiredHandler?.()
      throw normalized
    }
    headers.set('authorization', `Bearer ${token}`)

    try {
      return await request()
    }
    catch (retryError) {
      const retryNormalized = normalizeApiError(retryError)
      if (retryNormalized.status === 401) authRequiredHandler?.()
      throw retryNormalized
    }
  }
}

export const authHeaders = (token: string | null): Record<string, string> => token
  ? { authorization: `Bearer ${token}` }
  : {}
