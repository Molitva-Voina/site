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

export const listDirectConversations = async (accessToken: string) => {
  const response = await apiRequest<DirectConversationDto[]>('/v1/conversations', {
    query: { limit: 100 },
    headers: authHeaders(accessToken),
  })
  return response.data.filter(conversation => conversation.conversationType === 'DIRECT')
}

export const openDirectConversation = async (accessToken: string, userId: string) => {
  const response = await apiRequest<DirectConversationDto>('/v1/conversations/direct', {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: { userId },
  })
  return getDirectConversation(accessToken, response.data.id)
}

export const getDirectConversation = async (accessToken: string, conversationId: string) => {
  const response = await apiRequest<DirectConversationDto>(`/v1/conversations/${conversationId}`, {
    headers: authHeaders(accessToken),
  })
  return response.data
}

export const listDirectMessages = async (accessToken: string, conversationId: string, after?: string) => {
  const response = await apiRequest<DirectMessageDto[]>(`/v1/conversations/${conversationId}/messages`, {
    query: { limit: 100, ...(after ? { after } : {}) },
    headers: authHeaders(accessToken),
  })
  return after ? response.data : [...response.data].reverse()
}

export const sendDirectMessage = async (accessToken: string, conversationId: string, body: string) => {
  const response = await apiRequest<DirectMessageDto>(`/v1/conversations/${conversationId}/messages`, {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: { body },
  })
  return response.data
}

export const markDirectConversationRead = async (accessToken: string, conversationId: string) => {
  await apiRequest(`/v1/conversations/${conversationId}/read`, {
    method: 'POST',
    headers: authHeaders(accessToken),
  })
}
