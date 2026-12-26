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

export const refreshRequest = async () => {
  const response = await apiRequest<AuthTokenDto>('/api/v1/auth/refresh', { method: 'POST' })
  return response.data
}

export const currentUserRequest = async (accessToken: string, recoverAuth = true) => {
  const response = await apiRequest<CurrentUserDto>('/api/v1/me', {
    headers: authHeaders(accessToken),
    recoverAuth,
  })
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

export const registrationStatusRequest = async (accessToken: string, recoverAuth = true) => {
  const response = await apiRequest<RegistrationStatusDto>('/api/v1/auth/registration-status', {
    headers: authHeaders(accessToken),
    recoverAuth,
  })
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
