import { apiRequest, authHeaders } from './client'
import type { PrayerSessionDto } from './types'

export interface PrayerApprovalDto {
  status: string
  contentRevision: number
  requestNumber: number
  assignedToUserId?: string | null
  requestedAt: string
  reason?: string | null
  session: PrayerSessionDto
}

export interface SupportMessageDto {
  id: string
  senderUserId: string
  body: string
  createdAt: string
}

export interface SupportMemberDto {
  userId: string
  role: string
  user?: {
    id: string
    displayName: string
    avatarUrl: string | null
  }
}

export interface SupportStatusEventDto {
  id: string
  actorUserId: string
  previousStatus?: string | null
  newStatus: string
  previousAssigneeId?: string | null
  newAssigneeId?: string | null
  reason?: string | null
  createdAt: string
}

export interface SupportConversationDto {
  id: string
  title: string
  status: string
  createdByUserId: string
  assignedToUserId?: string | null
  createdAt: string
  updatedAt: string
  messages?: SupportMessageDto[]
  members?: SupportMemberDto[]
  statusEvents?: SupportStatusEventDto[]
}

export const createSupportConversation = async (
  accessToken: string,
  payload: { title: string, body: string },
) => {
  const response = await apiRequest<SupportConversationDto>('/v1/support/conversations', {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: payload,
  })
  return response.data
}

export const listMySupportConversations = async (accessToken: string) => {
  const response = await apiRequest<SupportConversationDto[]>('/v1/support/conversations', {
    query: { limit: 100 },
    headers: authHeaders(accessToken),
  })
  return response.data
}

export const getMySupportConversation = async (accessToken: string, conversationId: string) => {
  const [conversation, messages] = await Promise.all([
    apiRequest<SupportConversationDto>(`/v1/support/conversations/${conversationId}`, {
      headers: authHeaders(accessToken),
    }),
    apiRequest<SupportMessageDto[]>(`/v1/support/conversations/${conversationId}/messages`, {
      query: { limit: 100 },
      headers: authHeaders(accessToken),
    }),
  ])
  return { ...conversation.data, messages: [...messages.data].reverse() }
}

export const replyMySupportConversation = async (accessToken: string, conversationId: string, body: string) => {
  const response = await apiRequest<SupportMessageDto>(`/v1/support/conversations/${conversationId}/messages`, {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: { body },
  })
  return response.data
}

export const changeMySupportStatus = async (
  accessToken: string,
  conversationId: string,
  reopen: boolean,
) => {
  const response = await apiRequest<SupportConversationDto>(
    `/v1/support/conversations/${conversationId}/${reopen ? 'reopen' : 'close'}`,
    {
      method: 'POST',
      headers: authHeaders(accessToken),
      body: reopen ? { reason: 'Пользователь переоткрыл обращение' } : {},
    },
  )
  return response.data
}

export const listPrayerApprovals = async (
  accessToken: string,
  status = 'pending',
  scope: 'community' | 'global' = 'community',
  cursor?: string,
) => {
  const response = await apiRequest<PrayerApprovalDto[]>('/api/v1/moderation/approvals', {
    query: { limit: 100, status, scope, cursor },
    headers: authHeaders(accessToken),
  })
  return { items: response.data, nextCursor: response.meta?.nextCursor ?? null }
}

export const decidePrayerApproval = async (
  accessToken: string,
  approval: PrayerApprovalDto,
  approved: boolean,
  reason?: string,
) => {
  const response = await apiRequest(`/api/v1/moderation/sessions/${approval.session.id}/approval/${approved ? 'approve' : 'reject'}`, {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: {
      expectedRevision: approval.contentRevision,
      expectedRequestNumber: approval.requestNumber,
      ...(approved ? {} : { reason }),
    },
  })
  return response.data
}

export const listSupportQueue = async (accessToken: string) => {
  const response = await apiRequest<SupportConversationDto[]>('/v1/admin/support/conversations', {
    query: { limit: 100 },
    headers: authHeaders(accessToken),
  })
  return response.data
}

export const getSupportConversation = async (accessToken: string, conversationId: string) => {
  const response = await apiRequest<SupportConversationDto>(`/v1/admin/support/conversations/${conversationId}`, {
    headers: authHeaders(accessToken),
  })
  return response.data
}

export const assignSupportConversation = async (accessToken: string, conversationId: string) => {
  const response = await apiRequest<SupportConversationDto>(`/v1/admin/support/conversations/${conversationId}/assign`, {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: {},
  })
  return response.data
}

export const replySupportConversation = async (accessToken: string, conversationId: string, body: string) => {
  const response = await apiRequest<SupportMessageDto>(`/v1/admin/support/conversations/${conversationId}/messages`, {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: { body },
  })
  return response.data
}

export const changeSupportStatus = async (
  accessToken: string,
  conversationId: string,
  status: string,
  reason?: string,
) => {
  const response = await apiRequest<SupportConversationDto>(`/v1/admin/support/conversations/${conversationId}/status`, {
    method: 'PATCH',
    headers: authHeaders(accessToken),
    body: { status, ...(reason ? { reason } : {}) },
  })
  return response.data
}
