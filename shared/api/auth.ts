import { apiRequest, authHeaders } from './client'
import type { AuthTokenDto, CurrentUserDto, RegistrationStatusDto, UserProfileDto } from './types'

export interface RegisterPayload {
  email: string
  password: string
  passwordConfirmation: string
  accountKind: 'LAYPERSON' | 'CLERGY' | 'CHURCH'
  profile: {
    displayName?: string
    phone?: string | null
    address?: string | null
    dioceseId?: string | null
    churchName?: string | null
    churchAddress?: string | null
    supervisorName?: string | null
    supervisorPhone?: string | null
  }
  consents: Array<{ documentCode: string, documentVersion: string }>
  website?: string
}

export interface DioceseDto {
  id: string
  name: string
  isActive: boolean
}

export type OAuthProvider = 'vk' | 'yandex'

export interface OAuthProviderDto {
  provider: OAuthProvider
  enabled: boolean
  startUrl: string
}

export interface OAuthRegistrationPayload {
  email?: string
  accountKind: 'LAYPERSON' | 'CLERGY' | 'CHURCH'
  profile?: {
    displayName?: string
    dioceseId?: string
    churchName?: string
    churchAddress?: string
    supervisorName?: string
    supervisorPhone?: string
  }
  consents: Array<{ documentCode: string, documentVersion: string }>
}

export interface OAuthRegistrationContextDto {
  provider: OAuthProvider
  requiredFields: {
    displayName: boolean
    email: boolean
  }
}

export const loginRequest = async (email: string, password: string) => {
  const response = await apiRequest<AuthTokenDto>('/api/v1/auth/login', {
    method: 'POST',
    body: { email, password, clientType: 'web', deviceName: 'Web' },
  })
  return response.data
}

export const registerRequest = async (payload: RegisterPayload) => {
  await apiRequest<{ accepted: true }>('/api/v1/auth/register', { method: 'POST', body: payload })
}

export const diocesesRequest = async () => {
  const response = await apiRequest<DioceseDto[]>('/api/v1/dioceses')
  return response.data
}

const rotate = async () => {
  const response = await apiRequest<AuthTokenDto>('/api/v1/auth/refresh', { method: 'POST' })
  return response.data
}

// Read/write transactions serialize lease acquisition across same-origin tabs.
// Store only an opaque owner and a deadline. The refresh cookie remains HttpOnly.
const coordinationError = () => new Error('Не удалось согласовать обновление сессии между вкладками. Повторите попытку.')
const openRotationDatabase = () => new Promise<IDBDatabase>((resolve, reject) => {
  const request = indexedDB.open('molitva-refresh', 1)
  let abandoned = false
  const fail = () => {
    abandoned = true
    clearTimeout(timer)
    reject(coordinationError())
  }
  const timer = setTimeout(fail, 4000)
  request.onerror = request.onblocked = fail
  request.onupgradeneeded = () => request.result.createObjectStore('leases')
  request.onsuccess = () => {
    clearTimeout(timer)
    if (abandoned) request.result.close()
    else resolve(request.result)
  }
})

const leaseMs = 30_000 // Longer than the 12s HTTP timeout. Recovers a closed tab.
function updateRotationLease(db: IDBDatabase, owner: string, release: boolean) {
  return new Promise<number>((resolve, reject) => {
    const tx = db.transaction('leases', 'readwrite')
    const table = tx.objectStore('leases')
    const read = table.get('session')
    let expires = 0
    read.onsuccess = () => {
      const current = read.result
      if (release) {
        if (current?.owner === owner) table.delete('session')
        return
      }
      const now = Date.now()
      if (current && current.expires > now && current.expires <= now + leaseMs) return
      expires = now + leaseMs
      table.put({ owner, expires }, 'session')
    }
    tx.oncomplete = () => resolve(expires)
    tx.onabort = () => reject(coordinationError())
  })
}

async function rotateWithDatabase() {
  const owner = Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')
  const db = await openRotationDatabase()
  const deadline = Date.now() + leaseMs + 5000
  try {
    while (Date.now() < deadline) {
      const expires = await updateRotationLease(db, owner, false)
      if (expires) {
        try {
          // A suspended tab may resume after its lease has already expired.
          if (expires - Date.now() < 15_000) throw coordinationError()
          return await rotate()
        }
        finally {
          await updateRotationLease(db, owner, true).catch(() => undefined)
        }
      }
      await new Promise(resolve => setTimeout(resolve, 100 + Math.random() * 100))
    }
    throw coordinationError()
  }
  finally { db.close() }
}

const rotateWithLock = async (): Promise<AuthTokenDto> => {
  if (typeof navigator !== 'undefined' && navigator.locks) {
    return await navigator.locks.request('molitva-refresh', rotate)
  }
  if (typeof indexedDB !== 'undefined') return await rotateWithDatabase()
  // Do not race a one-use cookie when browser storage is disabled.
  throw coordinationError()
}

let rotation: Promise<AuthTokenDto> | undefined
export const refreshRequest = () => {
  if (import.meta.server) return rotate()
  // The next tab must send the cookie set by the previous response.
  rotation ??= rotateWithLock().finally(() => { rotation = undefined })
  return rotation
}

export const currentUserRequest = async (accessToken: string, allowRecovery = true) => {
  const response = await apiRequest<CurrentUserDto>('/api/v1/me', {
    headers: authHeaders(accessToken),
  }, { allowRecovery })
  return response.data
}

export const updateProfileRequest = async (accessToken: string, profile: Partial<UserProfileDto>) => {
  const response = await apiRequest<UserProfileDto>('/api/v1/me/profile', {
    method: 'PATCH',
    headers: authHeaders(accessToken),
    body: profile,
  })
  return response.data
}

export const uploadAvatarRequest = async (accessToken: string, file: File) => {
  const prepared = await apiRequest<{
    uploadId: string
    uploadUrl: string
    method: 'PUT'
    headers: Record<string, string>
  }>('/api/v1/me/avatar/upload-url', {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: { fileName: file.name, contentType: file.type, size: file.size },
  })
  await $fetch(prepared.data.uploadUrl, {
    method: 'PUT',
    headers: prepared.data.headers,
    body: file,
  })
  const committed = await apiRequest<UserProfileDto>('/api/v1/me/avatar', {
    method: 'PUT',
    headers: authHeaders(accessToken),
    body: { uploadId: prepared.data.uploadId },
  })
  return committed.data
}

export const registrationStatusRequest = async (accessToken: string, allowRecovery = true) => {
  const response = await apiRequest<RegistrationStatusDto>('/api/v1/auth/registration-status', {
    headers: authHeaders(accessToken),
  }, { allowRecovery })
  return response.data
}

export const logoutRequest = async (accessToken: string | null) => {
  await apiRequest<void>('/api/v1/auth/logout', {
    method: 'POST',
    headers: authHeaders(accessToken),
  })
}

export const confirmEmailRequest = async (token: string) => {
  const response = await apiRequest<{ status: string, emailVerifiedAt: string }>('/api/v1/auth/email-verification/confirm', {
    method: 'POST',
    body: { token },
  })
  return response.data
}

export const resendVerificationRequest = async (email: string) => {
  await apiRequest<{ accepted: true }>('/api/v1/auth/email-verification/request', {
    method: 'POST',
    body: { email },
  })
}

export const forgotPasswordRequest = async (email: string) => {
  await apiRequest<{ accepted: true }>('/api/v1/auth/password/forgot', {
    method: 'POST',
    body: { email },
  })
}

export const resetPasswordRequest = async (token: string, password: string) => {
  await apiRequest<{ changed: true }>('/api/v1/auth/password/reset', {
    method: 'POST',
    body: { token, password },
  })
}

export const oauthProvidersRequest = async () => {
  const response = await apiRequest<OAuthProviderDto[]>('/api/v1/auth/providers')
  return response.data
}

export const exchangeOAuthRequest = async (flowCode: string) => {
  const response = await apiRequest<AuthTokenDto>('/api/v1/auth/oauth/exchange', {
    method: 'POST',
    body: { flowCode, clientType: 'web', deviceName: 'Web' },
  })
  return response.data
}

export const oauthRegistrationContextRequest = async (flowToken: string) => {
  const response = await apiRequest<OAuthRegistrationContextDto>('/api/v1/auth/oauth/registration-context', {
    method: 'POST',
    body: { flowToken },
  })
  return response.data
}

export const completeOAuthRegistrationRequest = async (flowToken: string, payload: OAuthRegistrationPayload) => {
  const response = await apiRequest<AuthTokenDto>('/api/v1/auth/oauth/complete-registration', {
    method: 'POST',
    body: { flowToken, ...payload, clientType: 'web', deviceName: 'Web' },
  })
  return response.data
}
