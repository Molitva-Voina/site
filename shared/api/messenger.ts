import { apiRequest, authHeaders } from './client'

export interface MessengerProfileDto {
  id: string
  displayName: string
  avatarUrl?: string | null
}

export interface ConversationMemberDto {
  userId: string
  lastReadAt?: string | null
  user?: MessengerProfileDto
}

export interface DirectConversationDto {
  id: string
  conversationType: 'DIRECT'
  status: string
  createdAt: string
  updatedAt: string
  members: ConversationMemberDto[]
  messages?: DirectMessageDto[]
}

export interface DirectMessageDto {
  id: string
  senderUserId: string
  body: string
  status: string
  createdAt: string
  editedAt?: string | null
}

export const listDirectConversations = async (accessToken: string, signal?: AbortSignal, cursor?: string) => {
  const response = await apiRequest<DirectConversationDto[]>('/v1/conversations', {
    query: { limit: 100, type: 'DIRECT', cursor },
    headers: authHeaders(accessToken),
    signal,
  })
  return { items: response.data.filter(conversation => conversation.conversationType === 'DIRECT'), nextCursor: response.meta?.nextCursor ?? null }
}

export const openDirectConversation = async (accessToken: string, userId: string, signal?: AbortSignal) => {
  const response = await apiRequest<DirectConversationDto>('/v1/conversations/direct', {
    method: 'POST',
    headers: authHeaders(accessToken),
    signal,
    body: { userId },
  })
  return getDirectConversation(accessToken, response.data.id, signal)
}

export const getDirectConversation = async (accessToken: string, conversationId: string, signal?: AbortSignal) => {
  const response = await apiRequest<DirectConversationDto>(`/v1/conversations/${conversationId}`, {
    headers: authHeaders(accessToken),
    signal,
  })
  return response.data
}

export const listDirectMessages = async (accessToken: string, conversationId: string, after?: string, signal?: AbortSignal, cursor?: string) => {
  const response = await apiRequest<DirectMessageDto[]>(`/v1/conversations/${conversationId}/messages`, {
    query: { limit: 100, ...(after ? { after } : { cursor }) },
    headers: authHeaders(accessToken),
    signal,
  })
  return { items: after ? response.data : [...response.data].reverse(), nextCursor: response.meta?.nextCursor ?? null }
}

export const sendDirectMessage = async (accessToken: string, conversationId: string, body: string) => {
  const response = await apiRequest<DirectMessageDto>(`/v1/conversations/${conversationId}/messages`, {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: { body },
  })
  return response.data
}

export const markDirectConversationRead = async (accessToken: string, conversationId: string, signal?: AbortSignal) => {
  await apiRequest(`/v1/conversations/${conversationId}/read`, {
    method: 'POST',
    headers: authHeaders(accessToken),
    signal,
  })
}
