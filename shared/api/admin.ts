import { apiRequest, authHeaders } from './client'
import type { AccountKind, ApiMeta, UserProfileDto } from './types'

export type UserStatus = 'PENDING' | 'ACTIVE' | 'BLOCKED' | 'DELETED'
export type ReviewStatus = 'NOT_REQUIRED' | 'PENDING' | 'APPROVED' | 'REJECTED'

export interface AdminUserDto {
  id: string
  email: string
  status: UserStatus
  accountKind: AccountKind
  emailVerifiedAt?: string | null
  createdAt?: string
  lastLoginAt?: string | null
  profile: UserProfileDto
  accountReview?: {
    id: string
    status: ReviewStatus
    submittedAt?: string
    reviewedAt?: string | null
    reason?: string | null
  } | null
  roleAssignments?: AdminRoleAssignmentDto[]
}

export interface AdminPermissionDto {
  id: string
  code: string
  name: string
  description?: string | null
}

export interface AdminRoleDto {
  id: string
  code: string
  name: string
  description?: string | null
  isSystem: boolean
  isActive: boolean
  _count?: { assignments: number, permissions: number }
  permissions?: Array<{ permissionId: string, permission: AdminPermissionDto }>
}

export interface AdminRoleAssignmentDto {
  id: string
  userId: string
  roleId: string
  grantedAt: string
  expiresAt?: string | null
  revokedAt?: string | null
  revokedReason?: string | null
  role: AdminRoleDto
}

export interface AccountReviewDto {
  id: string
  userId: string
  status: ReviewStatus
  submittedAt: string
  reviewedAt?: string | null
  reason?: string | null
  user: AdminUserDto
}

export interface AdminPage<T> {
  items: T[]
  meta: ApiMeta
}

const queryString = (params: Record<string, string | number | undefined>) => {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') query.set(key, String(value))
  }
  const suffix = query.toString()
  return suffix ? `?${suffix}` : ''
}

export const listAdminUsers = async (
  accessToken: string,
  params: {
    page?: number
    limit?: number
    email?: string
    displayName?: string
    status?: UserStatus
    accountKind?: AccountKind
    reviewStatus?: ReviewStatus
  } = {},
): Promise<AdminPage<AdminUserDto>> => {
  const response = await apiRequest<AdminUserDto[]>(`/api/v1/admin/users${queryString({ page: 1, limit: 30, ...params })}`, {
    headers: authHeaders(accessToken),
  })
  return { items: response.data, meta: response.meta ?? {} }
}

export const getAdminUser = async (accessToken: string, userId: string) => {
  const response = await apiRequest<AdminUserDto>(`/api/v1/admin/users/${userId}`, {
    headers: authHeaders(accessToken),
  })
  return response.data
}

export const createAdminUser = async (
  accessToken: string,
  payload: { email: string, accountKind: AccountKind, profile: Partial<UserProfileDto> },
) => {
  const response = await apiRequest<AdminUserDto>('/api/v1/admin/users', {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: payload,
  })
  return response.data
}

export const updateAdminUser = async (
  accessToken: string,
  userId: string,
  payload: { accountKind: AccountKind, profile: Partial<UserProfileDto> },
) => {
  const response = await apiRequest<AdminUserDto>(`/api/v1/admin/users/${userId}`, {
    method: 'PATCH', headers: authHeaders(accessToken), body: payload,
  })
  return response.data
}

export const changeAdminUserStatus = async (
  accessToken: string,
  userId: string,
  status: UserStatus,
  reason: string,
) => {
  const response = await apiRequest<AdminUserDto>(`/api/v1/admin/users/${userId}/status`, {
    method: 'PATCH',
    headers: authHeaders(accessToken),
    body: { status, reason },
  })
  return response.data
}

export const listAccountReviews = async (
  accessToken: string,
  params: { page?: number, limit?: number, status?: ReviewStatus, accountKind?: AccountKind } = {},
): Promise<AdminPage<AccountReviewDto>> => {
  const response = await apiRequest<AccountReviewDto[]>(`/api/v1/admin/account-reviews${queryString({ page: 1, limit: 50, ...params })}`, {
    headers: authHeaders(accessToken),
  })
  return { items: response.data, meta: response.meta ?? {} }
}

export const decideAccountReview = async (
  accessToken: string,
  reviewId: string,
  decision: 'APPROVE' | 'REJECT',
  reason: string,
) => {
  const response = await apiRequest<AccountReviewDto>(`/api/v1/admin/account-reviews/${reviewId}/decision`, {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: { decision, reason },
  })
  return response.data
}

export const listAdminRoles = async (accessToken: string) => {
  const response = await apiRequest<AdminRoleDto[]>('/api/v1/admin/roles', {
    headers: authHeaders(accessToken),
  })
  return response.data
}

export const getAdminRole = async (accessToken: string, roleId: string) => {
  const response = await apiRequest<AdminRoleDto>(`/api/v1/admin/roles/${roleId}`, {
    headers: authHeaders(accessToken),
  })
  return response.data
}

export const listUserRoles = async (accessToken: string, userId: string) => {
  const response = await apiRequest<AdminRoleAssignmentDto[]>(`/api/v1/admin/users/${userId}/roles`, {
    headers: authHeaders(accessToken),
  })
  return response.data
}

export const grantUserRole = async (accessToken: string, userId: string, roleId: string) => {
  const response = await apiRequest<AdminRoleAssignmentDto>(`/api/v1/admin/users/${userId}/roles`, {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: { roleId },
  })
  return response.data
}

export const revokeUserRole = async (accessToken: string, userId: string, roleId: string, reason: string) => {
  await apiRequest<AdminRoleAssignmentDto>(`/api/v1/admin/users/${userId}/roles/${roleId}`, {
    method: 'DELETE',
    headers: authHeaders(accessToken),
    body: { reason },
  })
}
