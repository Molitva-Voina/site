import { apiRequest, authHeaders } from './client'
import type {
  PrayerConnectionDto,
  PrayerConnectionHeartbeatDto,
  PrayerMediaAccessDto,
  PrayerMessageDto,
  PrayerSessionDto,
  PrayerSessionMemberDto,
  PrayerSpeakerRequestDto,
} from './types'

export interface CreatePrayerSessionPayload {
  tagIds: number[]
  communityId?: string | null
  website?: string
  name: string
  description?: string
  visibility: 'public' | 'invite_only'
  format: 'regular'
  urgency: 'normal'
  startImmediately?: boolean
  plannedAt?: string
  plannedEndAt?: string
  prayerSource?: 'catalog' | 'custom'
  prayerTextId?: string
  prayerCategoryId?: string
  customPrayerName?: string
  customPrayerText?: string
  assignedToUserId?: string
  clientRequestKey: string
}

export interface PrayerReviewerDto {
  id: string
  accountKind: string
  displayName: string
  dioceseId: string | null
}

export const getPrayerReviewers = async (accessToken: string, q?: string) => {
  const response = await apiRequest<PrayerReviewerDto[]>('/api/v1/sessions/reviewers', {
    headers: authHeaders(accessToken), query: q ? { q } : {},
  })
  return response.data
}

const withPrayerCover = async (session: PrayerSessionDto, accessToken?: string | null, signal?: AbortSignal): Promise<PrayerSessionDto> => {
  if (!session.coverAssetId || session.coverUrl) return session
  try {
    const response = await apiRequest<{ url: string }>(`/api/v1/assets/${session.coverAssetId}/url`, {
      headers: authHeaders(accessToken || null), signal,
    })
    return { ...session, coverUrl: response.data.url }
  }
  catch {
    return { ...session, coverUrl: null }
  }
}

const withPrayerCovers = (sessions: PrayerSessionDto[], accessToken?: string | null, signal?: AbortSignal) =>
  Promise.all(sessions.map(session => withPrayerCover(session, accessToken, signal)))

export const searchBroadcasts = async (
  mine: boolean,
  query: {
    status?: string, approvalStatus?: string, q?: string, categoryId?: string,
    communityId?: string, prayerTextId?: string, tagId?: number, cursor?: string,
  },
  accessToken: string | null,
  signal: AbortSignal,
) => {
  const response = await apiRequest<PrayerSessionDto[]>(mine ? '/api/v1/sessions/mine' : '/api/v1/sessions', {
    query: { ...query, limit: 24 },
    headers: authHeaders(accessToken),
    signal,
  })
  signal.throwIfAborted()
  return { items: await withPrayerCovers(response.data, accessToken, signal), nextCursor: response.meta?.nextCursor }
}

export const getPrayerSessions = async (query: {
  limit?: number
  status?: 'live' | 'scheduled' | 'live,scheduled'
  visibility?: 'public' | 'invite_only'
  communityId?: string
  prayerTextId?: string
  q?: string
  cursor?: string
  from?: string
  to?: string
} = {}, accessToken?: string | null) => {
  const response = await apiRequest<PrayerSessionDto[]>('/api/v1/sessions', {
    query,
    headers: authHeaders(accessToken || null),
  })
  return withPrayerCovers(response.data, accessToken)
}

export const getAllPrayerSessions = async (query: {
  status?: 'live' | 'scheduled' | 'live,scheduled'
  communityId?: string
  prayerTextId?: string
  q?: string
  from?: string
  to?: string
} = {}, accessToken?: string | null) => {
  const sessions: PrayerSessionDto[] = []
  let cursor: string | undefined

  do {
    const response = await apiRequest<PrayerSessionDto[]>('/api/v1/sessions', {
      query: { ...query, limit: 100, ...(cursor ? { cursor } : {}) },
      headers: authHeaders(accessToken || null),
    })
    sessions.push(...response.data)
    cursor = response.meta?.nextCursor || undefined
  } while (cursor)

  return withPrayerCovers(sessions, accessToken)
}

export const getMyPrayerSessions = async (
  accessToken: string,
  limit = 50,
  query: { status?: 'draft' | 'scheduled' | 'live' | 'finished' | 'cancelled', approvalStatus?: string } = {},
) => {
  const response = await apiRequest<PrayerSessionDto[]>('/api/v1/sessions/mine', {
    query: { limit, ...query },
    headers: authHeaders(accessToken),
  })
  return withPrayerCovers(response.data, accessToken)
}

export const getPrayerSession = async (id: string, accessToken?: string | null) => {
  const response = await apiRequest<PrayerSessionDto>(`/api/v1/sessions/${id}`, {
    headers: authHeaders(accessToken || null),
  })
  return withPrayerCover(response.data, accessToken)
}

export const createPrayerSession = async (accessToken: string, payload: CreatePrayerSessionPayload) => {
  const response = await apiRequest<PrayerSessionDto>('/api/v1/sessions', {
    method: 'POST',
    headers: {
      ...authHeaders(accessToken),
      'idempotency-key': payload.clientRequestKey,
    },
    body: payload,
  })
  return response.data
}

export const updatePrayerSession = async (
  accessToken: string,
  id: string,
  payload: {
    expectedRevision: number
    tagIds: number[]
    name?: string
    description?: string
    plannedAt?: string
    plannedEndAt?: string
  },
) => {
  const response = await apiRequest<PrayerSessionDto>(`/api/v1/sessions/${id}`, {
    method: 'PATCH',
    headers: authHeaders(accessToken),
    body: payload,
  })
  return response.data
}

export const schedulePrayerSession = async (
  accessToken: string,
  id: string,
  payload: { expectedRevision: number, plannedAt: string, plannedEndAt: string, tagIds: number[] },
) => {
  const response = await apiRequest<PrayerSessionDto>(`/api/v1/sessions/${id}/schedule`, {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: payload,
  })
  return response.data
}

export const startPrayerSession = async (accessToken: string, id: string, expectedRevision: number) => {
  const response = await apiRequest<PrayerSessionDto>(`/api/v1/sessions/${id}/start`, {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: { expectedRevision },
  })
  return response.data
}

export const finishPrayerSession = async (accessToken: string, id: string, reason = 'Завершено ведущим') => {
  const response = await apiRequest<PrayerSessionDto>(`/api/v1/sessions/${id}/finish`, {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: { reason },
  })
  return response.data
}

export const deletePrayerSession = async (accessToken: string, id: string, reason: string) => {
  await apiRequest(`/api/v1/sessions/${id}`, {
    method: 'DELETE',
    headers: authHeaders(accessToken),
    body: { reason },
  })
}

export const setPrayerSessionInterest = async (accessToken: string, id: string, interested: boolean) => {
  const response = await apiRequest<{ interestCount: number, interested: boolean }>(`/api/v1/sessions/${id}/interest`, {
    method: interested ? 'PUT' : 'DELETE',
    headers: authHeaders(accessToken),
  })
  return response.data
}

export const joinPrayerSession = async (accessToken: string, id: string) => {
  const response = await apiRequest(`/api/v1/sessions/${id}/join`, {
    method: 'POST',
    headers: authHeaders(accessToken),
  })
  return response.data
}

export const leavePrayerSession = async (accessToken: string, id: string) => {
  await apiRequest(`/api/v1/sessions/${id}/leave`, {
    method: 'POST',
    headers: authHeaders(accessToken),
  })
}

export const createPrayerConnection = async (accessToken: string, sessionId: string) => {
  const response = await apiRequest<PrayerConnectionDto>(`/api/v1/sessions/${sessionId}/connections`, {
    method: 'POST',
    headers: authHeaders(accessToken),
  })
  return response.data
}

export const heartbeatPrayerConnection = async (
  accessToken: string,
  sessionId: string,
  connectionId: string,
) => {
  const response = await apiRequest<PrayerConnectionHeartbeatDto>(
    `/api/v1/sessions/${sessionId}/connections/${connectionId}/heartbeat`,
    { method: 'PUT', headers: authHeaders(accessToken) },
  )
  return response.data
}

export const getPrayerMediaAccess = async (
  accessToken: string,
  sessionId: string,
  connectionId: string,
) => {
  const response = await apiRequest<PrayerMediaAccessDto>(
    `/api/v1/sessions/${sessionId}/connections/${connectionId}/media-token`,
    { method: 'POST', headers: authHeaders(accessToken) },
  )
  return response.data
}

export const closePrayerConnection = async (
  accessToken: string,
  sessionId: string,
  connectionId: string,
) => {
  await apiRequest(`/api/v1/sessions/${sessionId}/connections/${connectionId}`, {
    method: 'DELETE',
    headers: authHeaders(accessToken),
  })
}

export const issueGuestPrayerAccess = async (sessionId: string) => {
  const response = await apiRequest<{ guestToken: string, expiresAt: string }>(
    `/api/v1/sessions/${sessionId}/guest-access`,
    { method: 'POST', body: {} },
  )
  return response.data
}

const guestHeaders = (guestToken: string) => ({ 'X-Guest-Token': guestToken })

export const createGuestPrayerConnection = async (sessionId: string, guestToken: string) => {
  const response = await apiRequest<PrayerConnectionDto>(`/api/v1/sessions/${sessionId}/guest-connections`, {
    method: 'POST', headers: guestHeaders(guestToken),
  })
  return response.data
}

export const heartbeatGuestPrayerConnection = async (
  sessionId: string,
  connectionId: string,
  guestToken: string,
) => {
  const response = await apiRequest<{ connectionId: string, status: string, role: 'listener' }>(
    `/api/v1/sessions/${sessionId}/guest-connections/${connectionId}/heartbeat`,
    { method: 'PUT', headers: guestHeaders(guestToken), body: {} },
  )
  return response.data
}

export const getGuestPrayerMediaAccess = async (
  sessionId: string,
  connectionId: string,
  guestToken: string,
) => {
  const response = await apiRequest<PrayerMediaAccessDto>(
    `/api/v1/sessions/${sessionId}/guest-connections/${connectionId}/media-token`,
    { method: 'POST', headers: guestHeaders(guestToken), body: {} },
  )
  return response.data
}

export const closeGuestPrayerConnection = async (
  sessionId: string,
  connectionId: string,
  guestToken: string,
) => {
  await apiRequest(`/api/v1/sessions/${sessionId}/guest-connections/${connectionId}`, {
    method: 'DELETE', headers: guestHeaders(guestToken),
  })
}

export const getPrayerSessionMembers = async (accessToken: string, id: string) => {
  const response = await apiRequest<PrayerSessionMemberDto[]>(`/api/v1/sessions/${id}/members`, {
    query: { limit: 100, status: 'active' },
    headers: authHeaders(accessToken),
  })
  return response.data
}

export const setPrayerMemberVoiceRole = async (
  accessToken: string,
  sessionId: string,
  userId: string,
  voiceRole: 'speaker' | 'listener',
) => {
  const response = await apiRequest<PrayerSessionMemberDto>(
    `/api/v1/sessions/${sessionId}/members/${userId}/voice-role`,
    {
      method: 'PUT',
      headers: authHeaders(accessToken),
      body: { voiceRole, reason: 'Изменено ведущим молитвы' },
    },
  )
  return response.data
}

export const requestPrayerSpeakerAccess = async (accessToken: string, sessionId: string) => {
  const response = await apiRequest<PrayerSpeakerRequestDto>(`/api/v1/sessions/${sessionId}/speaker-requests`, {
    method: 'POST',
    headers: authHeaders(accessToken),
  })
  return response.data
}

export const getMyPrayerSpeakerRequests = async (accessToken: string, sessionId: string) => {
  const response = await apiRequest<PrayerSpeakerRequestDto[]>(
    `/api/v1/sessions/${sessionId}/speaker-requests/mine`,
    { headers: authHeaders(accessToken) },
  )
  return response.data
}

export const getPrayerSessionMessages = async (
  sessionId: string,
  accessToken?: string | null,
  afterId?: string,
) => {
  const response = await apiRequest<PrayerMessageDto[]>(`/api/v1/sessions/${sessionId}/messages`, {
    query: { limit: 100, ...(afterId ? { afterId } : {}) },
    headers: authHeaders(accessToken || null),
  })
  return response.data
}

export const sendPrayerSessionMessage = async (
  accessToken: string,
  sessionId: string,
  payload: { text: string } | { names: string[] },
  clientMessageId: string,
) => {
  const response = await apiRequest<PrayerMessageDto>(`/api/v1/sessions/${sessionId}/messages`, {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: { ...payload, clientMessageId },
  })
  return response.data
}

export const moderatePrayerSessionMessage = async (
  accessToken: string,
  sessionId: string,
  messageId: string,
  status: 'hidden' | 'deleted',
  reason: string,
) => {
  const response = await apiRequest<PrayerMessageDto>(
    `/api/v1/moderation/sessions/${sessionId}/messages/${messageId}`,
    {
      method: 'PATCH',
      headers: authHeaders(accessToken),
      body: { status, reason },
    },
  )
  return response.data
}

export const updatePrayerChatSettings = async (
  accessToken: string,
  sessionId: string,
  settings: { enabled: boolean, slowModeSeconds: number },
) => {
  const response = await apiRequest<{ enabled: boolean, slowModeSeconds: number }>(
    `/api/v1/moderation/sessions/${sessionId}/chat-settings`,
    {
      method: 'PATCH',
      headers: authHeaders(accessToken),
      body: settings,
    },
  )
  return response.data
}

export const banPrayerSessionMember = async (
  accessToken: string,
  sessionId: string,
  userId: string,
  reason: string,
) => {
  const response = await apiRequest<PrayerSessionMemberDto>(
    `/api/v1/moderation/sessions/${sessionId}/members/${userId}/ban`,
    {
      method: 'PUT',
      headers: authHeaders(accessToken),
      body: { reason },
    },
  )
  return response.data
}
