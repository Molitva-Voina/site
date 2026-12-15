import { apiRequest, authHeaders } from './client'
import { ApiError } from './types'
import type {
  CommunityCommentDto,
  CommunityDto,
  CommunityMemberDto,
  CommunityPostDto,
  CommunityScheduleDto,
  WeeklySchedulePayload,
  MiracleDto,
  PrayerRequestDto,
  PrayerRequestTopicAdminDto,
  PrayerRequestTopicDto,
} from './types'

const retryNetworkOnce = async (request: () => Promise<void>) => {
  try {
    await request()
  }
  catch (error) {
    if (!(error instanceof ApiError) || error.code !== 'NETWORK_ERROR') throw error
    try {
      await request()
    }
    catch (retryError) {
      // The first DELETE may have reached Community even when its response was
      // lost. In that case the idempotent retry correctly observes 404.
      if (retryError instanceof ApiError && retryError.status === 404) return
      throw retryError
    }
  }
}

export interface CreateCommunityPayload {
  name: string
  description?: string
  groupType: 'PUBLIC' | 'INVITE_ONLY'
  allowComments: boolean
  timezone?: string
  website?: string
}

const withCommunityCover = async (community: CommunityDto, accessToken?: string | null, signal?: AbortSignal): Promise<CommunityDto> => {
  if (community.coverUrl || community.hasCover === false) return community
  try {
    const response = await apiRequest<{ url: string }>(`/v1/groups/${community.id}/cover`, {
      headers: authHeaders(accessToken || null), signal,
    })
    return { ...community, coverUrl: response.data.url }
  }
  catch {
    return { ...community, coverUrl: null }
  }
}

const withCommunityCovers = (communities: CommunityDto[], accessToken?: string | null, signal?: AbortSignal) =>
  Promise.all(communities.map(community => withCommunityCover(community, accessToken, signal)))

export const searchCommunities = async (
  mine: boolean, q: string, cursor: string | undefined, accessToken: string | null, signal: AbortSignal,
) => {
  const response = await apiRequest<CommunityDto[]>(mine ? '/v1/groups/my' : '/v1/groups', {
    query: { limit: 24, ...(q ? { q } : {}), ...(cursor ? { cursor } : {}) },
    headers: authHeaders(accessToken),
    signal,
  })
  signal.throwIfAborted()
  return {
    items: await withCommunityCovers(response.data, accessToken, signal),
    nextCursor: response.meta?.nextCursor,
    warning: response.meta?.founderSearchUnavailable ? 'Поиск по основателям временно недоступен. Проверили только названия и описания.' : '',
  }
}

const withPostAttachmentUrls = async (posts: CommunityPostDto[], accessToken?: string | null) =>
  Promise.all(posts.map(async (post) => {
    const attachments = await Promise.all((post.attachments || []).map(async (attachment) => {
      if (attachment.url) return attachment
      try {
        const response = await apiRequest<{ url: string }>(
          `/v1/posts/${post.id}/attachments/${attachment.id}/download-url`,
          { headers: authHeaders(accessToken || null) },
        )
        return { ...attachment, url: response.data.url }
      }
      catch {
        return { ...attachment, url: null }
      }
    }))
    return { ...post, attachments }
  }))

export const getCommunities = async (query: { limit?: number, q?: string } = {}, accessToken?: string | null) => {
  const response = await apiRequest<CommunityDto[]>('/v1/groups', {
    query,
    headers: authHeaders(accessToken || null),
  })
  return withCommunityCovers(response.data, accessToken)
}

export const getMyCommunities = async (accessToken: string, limit = 50) => {
  const response = await apiRequest<CommunityDto[]>('/v1/groups/my', {
    query: { limit },
    headers: authHeaders(accessToken),
  })
  return withCommunityCovers(response.data, accessToken)
}

// Selectors need all pages, but no per-community cover downloads.
const getCommunityChoices = async (path: '/v1/groups' | '/v1/groups/my', accessToken: string | null, signal?: AbortSignal) => {
  const communities: CommunityDto[] = []
  let cursor: string | undefined

  do {
    signal?.throwIfAborted()
    const response = await apiRequest<CommunityDto[]>(path, {
      query: { limit: 100, ...(cursor ? { cursor } : {}) },
      headers: authHeaders(accessToken),
      signal,
    })
    communities.push(...response.data)
    cursor = response.meta?.nextCursor || undefined
  } while (cursor)

  return communities
}

export const getAllMyCommunities = (accessToken: string, signal?: AbortSignal) =>
  getCommunityChoices('/v1/groups/my', accessToken, signal)

export const getAllPublicCommunities = (signal?: AbortSignal) =>
  getCommunityChoices('/v1/groups', null, signal)

export const getBroadcastCommunities = (accessToken: string | null, signal?: AbortSignal) =>
  getCommunityChoices('/v1/groups', accessToken, signal)

export const getCommunity = async (id: string, accessToken?: string | null) => {
  const response = await apiRequest<CommunityDto>(`/v1/groups/${id}`, {
    headers: authHeaders(accessToken || null),
  })
  return withCommunityCover(response.data, accessToken)
}

export const getCommunitySchedule = async (id: string, accessToken?: string | null) => {
  const response = await apiRequest<CommunityScheduleDto>(`/v1/groups/${id}/schedule`, {
    headers: authHeaders(accessToken || null),
  })
  return response.data
}

export const getPrayerRequestTopics = async () => {
  const response = await apiRequest<PrayerRequestTopicDto[]>('/v1/prayer-request-topics')
  return response.data
}

export const getManagedPrayerRequestTopics = async (accessToken: string) => {
  const response = await apiRequest<PrayerRequestTopicAdminDto[]>('/v1/admin/prayer-request-topics', {
    headers: authHeaders(accessToken),
  })
  return response.data
}

export const createPrayerRequestTopic = async (
  accessToken: string,
  payload: { name: string, description?: string | null },
) => {
  const response = await apiRequest<PrayerRequestTopicAdminDto>('/v1/admin/prayer-request-topics', {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: payload,
  })
  return response.data
}

export const updatePrayerRequestTopic = async (
  accessToken: string,
  topicId: string,
  payload: { name?: string, description?: string | null, isActive?: boolean },
) => {
  const response = await apiRequest<PrayerRequestTopicAdminDto>(`/v1/admin/prayer-request-topics/${topicId}`, {
    method: 'PATCH',
    headers: authHeaders(accessToken),
    body: payload,
  })
  return response.data
}

export const deletePrayerRequestTopic = async (accessToken: string, topicId: string) => {
  const response = await apiRequest<{ id: string, removedFromPool: boolean }>(
    `/v1/admin/prayer-request-topics/${topicId}`,
    { method: 'DELETE', headers: authHeaders(accessToken) },
  )
  return response.data
}

export const getCommunityPrayerRequests = async (groupId: string, accessToken?: string | null) => {
  const response = await apiRequest<PrayerRequestDto[]>(`/v1/groups/${groupId}/prayer-requests`, {
    query: { limit: 100 },
    headers: authHeaders(accessToken || null),
  })
  return response.data
}

export const getCommunityPrayerRequestBatch = async (
  groupId: string,
  query: { limit?: number, cursor?: string } = {},
  accessToken?: string | null,
) => {
  const response = await apiRequest<PrayerRequestDto[]>(`/v1/groups/${groupId}/prayer-requests`, {
    query: { limit: 10, ...query },
    headers: authHeaders(accessToken || null),
  })
  return {
    items: response.data,
    nextCursor: response.meta?.nextCursor || null,
  }
}

export const getMyPrayerRequests = async (accessToken: string) => {
  const response = await apiRequest<PrayerRequestDto[]>('/v1/prayer-requests/my', {
    query: { limit: 100 },
    headers: authHeaders(accessToken),
  })
  return response.data
}

export const createPrayerRequest = async (
  accessToken: string,
  groupId: string,
  payload: { topicId?: string, customText?: string },
) => {
  const response = await apiRequest<PrayerRequestDto>(`/v1/groups/${groupId}/prayer-requests`, {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: payload,
  })
  return response.data
}

export const getPrayerRequestModerationQueue = async (accessToken: string, groupId: string) => {
  const response = await apiRequest<PrayerRequestDto[]>(`/v1/groups/${groupId}/prayer-requests/moderation`, {
    query: { limit: 100 },
    headers: authHeaders(accessToken),
  })
  return response.data
}

export const getGlobalPrayerRequestModerationQueue = async (accessToken: string) => {
  const response = await apiRequest<PrayerRequestDto[]>('/v1/admin/prayer-requests/moderation', {
    query: { limit: 100 },
    headers: authHeaders(accessToken),
  })
  return response.data
}

export const reviewPrayerRequest = async (
  accessToken: string,
  groupId: string,
  requestId: string,
  approved: boolean,
  reason?: string,
) => {
  const response = await apiRequest<PrayerRequestDto>(
    `/v1/groups/${groupId}/prayer-requests/${requestId}/${approved ? 'approve' : 'reject'}`,
    {
      method: 'POST',
      headers: authHeaders(accessToken),
      body: reason ? { reason } : {},
    },
  )
  return response.data
}

export const closePrayerRequest = async (accessToken: string, groupId: string, requestId: string) => {
  const response = await apiRequest<PrayerRequestDto>(`/v1/groups/${groupId}/prayer-requests/${requestId}/close`, {
    method: 'POST',
    headers: authHeaders(accessToken),
  })
  return response.data
}

export const getMiracles = async (query: { limit?: number, cursor?: string, q?: string } = {}, signal?: AbortSignal) => {
  const response = await apiRequest<MiracleDto[]>('/v1/miracles', {
    signal,
    query: { limit: 20, ...query },
  })
  return {
    items: response.data,
    nextCursor: response.meta?.nextCursor || null,
  }
}

export const getMyMiracles = async (accessToken: string) => {
  const response = await apiRequest<MiracleDto[]>('/v1/miracles/my', {
    query: { limit: 100 },
    headers: authHeaders(accessToken),
  })
  return response.data
}

export const createMiracle = async (accessToken: string, payload: { title: string, body: string }) => {
  const response = await apiRequest<MiracleDto>('/v1/miracles', {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: payload,
  })
  return response.data
}

export const deleteMiracle = async (accessToken: string, miracleId: string) => {
  const response = await apiRequest<{ id: string, status: 'DELETED' }>(`/v1/miracles/${miracleId}`, {
    method: 'DELETE',
    headers: authHeaders(accessToken),
    body: { reason: 'Удалено автором через интерфейс' },
  })
  return response.data
}

export const getMiracleModerationQueue = async (accessToken: string) => {
  const response = await apiRequest<MiracleDto[]>('/v1/admin/miracles/moderation', {
    query: { limit: 100 },
    headers: authHeaders(accessToken),
  })
  return response.data
}

export const importMiracles = async (
  accessToken: string,
  payload: { sourceFilename?: string, items: Array<{ title: string, body: string }> },
) => {
  const response = await apiRequest<{ imported: number, skipped: number }>('/v1/admin/miracles/import', {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: payload,
  })
  return response.data
}

export const reviewMiracle = async (
  accessToken: string,
  miracleId: string,
  approved: boolean,
  reason?: string,
) => {
  const response = await apiRequest<MiracleDto>(
    `/v1/admin/miracles/${miracleId}/${approved ? 'approve' : 'reject'}`,
    {
      method: 'POST',
      headers: authHeaders(accessToken),
      body: reason ? { reason } : {},
    },
  )
  return response.data
}

export const replaceCommunitySchedule = async (
  accessToken: string,
  id: string,
  payload: WeeklySchedulePayload,
) => {
  const response = await apiRequest<CommunityScheduleDto>(`/v1/groups/${id}/schedule`, {
    method: 'PUT',
    headers: authHeaders(accessToken),
    body: payload,
  })
  return response.data
}

export const createCommunity = async (accessToken: string, payload: CreateCommunityPayload) => {
  const response = await apiRequest<CommunityDto>('/v1/groups', {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: payload,
  })
  return response.data
}

export const updateCommunity = async (
  accessToken: string,
  id: string,
  payload: { name: string, description: string | null },
) => {
  const response = await apiRequest<CommunityDto>(`/v1/groups/${id}`, {
    method: 'PATCH',
    headers: authHeaders(accessToken),
    body: payload,
  })
  return response.data
}

export const updateCommunitySettings = async (
  accessToken: string,
  id: string,
  payload: { allowComments: boolean, autoPrayerSchedule?: boolean },
) => {
  const response = await apiRequest<CommunityDto>(`/v1/groups/${id}/settings`, {
    method: 'PATCH',
    headers: authHeaders(accessToken),
    body: payload,
  })
  return response.data
}

export const deleteCommunity = async (accessToken: string, id: string) => {
  const response = await apiRequest<CommunityDto>(`/v1/groups/${id}`, {
    method: 'DELETE',
    headers: authHeaders(accessToken),
    body: { reason: 'Удалено владельцем через интерфейс' },
  })
  return response.data
}

export const moderateCommunity = async (
  accessToken: string,
  id: string,
  action: 'suspend' | 'archive' | 'unsuspend',
  reason: string,
) => {
  const response = await apiRequest<{ status: 'ok' }>(`/v1/admin/groups/${id}/${action}`, {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: { reason },
  })
  return response.data
}

export const joinCommunity = async (accessToken: string, id: string) => {
  const response = await apiRequest(`/v1/groups/${id}/join`, {
    method: 'POST',
    headers: authHeaders(accessToken),
  })
  return response.data
}

export const leaveCommunity = async (accessToken: string, id: string) => {
  await apiRequest(`/v1/groups/${id}/membership`, {
    method: 'DELETE',
    headers: authHeaders(accessToken),
  })
}

export const acceptCommunityInvitation = async (accessToken: string, token: string) => {
  const response = await apiRequest<{ groupId: string }>('/v1/group-invitations/accept', {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: { token },
  })
  return response.data
}

export const createCommunityInvitation = async (accessToken: string, groupId: string) => {
  const response = await apiRequest<{ id: string, token: string }>(`/v1/groups/${groupId}/invitations`, {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: {},
  })
  return response.data
}

export const getAllCommunityMembers = async (accessToken: string, id: string) => {
  const members: CommunityMemberDto[] = []
  let cursor: string | undefined

  do {
    const response = await apiRequest<CommunityMemberDto[]>(`/v1/groups/${id}/members`, {
      query: { limit: 100, ...(cursor ? { cursor } : {}) },
      headers: authHeaders(accessToken),
    })
    members.push(...response.data)
    cursor = response.meta?.nextCursor || undefined
  } while (cursor)

  return members
}

export const setCommunityMemberPublishing = async (
  accessToken: string,
  groupId: string,
  userId: string,
  canPublish: boolean,
) => {
  const response = await apiRequest<{ canPublish: boolean }>(
    `/v1/groups/${groupId}/members/${userId}/publishing`,
    {
      method: 'PATCH',
      headers: authHeaders(accessToken),
      body: { canPublish },
    },
  )
  return response.data
}

export const setCommunityMemberPrayerPermission = async (
  accessToken: string,
  groupId: string,
  userId: string,
  canCreatePrayer: boolean,
) => {
  const response = await apiRequest<{ canCreatePrayer: boolean }>(
    `/v1/groups/${groupId}/members/${userId}/prayer-permission`,
    {
      method: 'PATCH',
      headers: authHeaders(accessToken),
      body: { canCreatePrayer },
    },
  )
  return response.data
}

export const setCommunityMemberSettingsPermission = async (
  accessToken: string,
  groupId: string,
  userId: string,
  canManageSettings: boolean,
) => {
  const response = await apiRequest<{ canManageSettings: boolean }>(
    `/v1/groups/${groupId}/members/${userId}/settings-permission`,
    {
      method: 'PATCH',
      headers: authHeaders(accessToken),
      body: { canManageSettings },
    },
  )
  return response.data
}

export const setCommunityMemberSchedulePermission = async (
  accessToken: string,
  groupId: string,
  userId: string,
  canEditSchedule: boolean,
) => {
  const response = await apiRequest<{ canEditSchedule: boolean }>(
    `/v1/groups/${groupId}/members/${userId}/schedule-permission`,
    {
      method: 'PATCH',
      headers: authHeaders(accessToken),
      body: { canEditSchedule },
    },
  )
  return response.data
}

export const getCommunityPosts = async (id: string, accessToken?: string | null, limit = 30) => {
  const response = await apiRequest<CommunityPostDto[]>(`/v1/groups/${id}/posts`, {
    query: { limit },
    headers: authHeaders(accessToken || null),
  })
  return withPostAttachmentUrls(response.data, accessToken)
}

export const getCommunityPost = async (postId: string, accessToken?: string | null) => {
  const response = await apiRequest<CommunityPostDto>(`/v1/posts/${postId}`, {
    headers: authHeaders(accessToken || null),
  })
  return (await withPostAttachmentUrls([response.data], accessToken))[0]!
}

export const getFeedPosts = async (
  accessToken?: string | null,
  query: { limit?: number, cursor?: string } = {},
) => {
  const response = await apiRequest<CommunityPostDto[]>('/v1/feed', {
    query: { limit: 20, ...query },
    headers: authHeaders(accessToken || null),
  })
  return {
    items: await withPostAttachmentUrls(response.data, accessToken),
    nextCursor: response.meta?.nextCursor || null,
  }
}

export const createCommunityPost = async (
  accessToken: string,
  id: string,
  payload: { title: string, body: string },
) => {
  const response = await apiRequest<CommunityPostDto>(`/v1/groups/${id}/posts`, {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: payload,
  })
  return response.data
}

export const deleteCommunityPost = async (accessToken: string, postId: string) => {
  await retryNetworkOnce(async () => {
    await apiRequest(`/v1/posts/${postId}`, {
      method: 'DELETE',
      headers: authHeaders(accessToken),
    })
  })
}

export const hideCommunityPost = async (accessToken: string, postId: string) => {
  await retryNetworkOnce(async () => {
    await apiRequest(`/v1/posts/${postId}/hide`, {
      method: 'POST',
      headers: authHeaders(accessToken),
      body: { reason: 'Скрыто модератором контента' },
    })
  })
}

export interface ModeratedCommunityPostDto {
  id: string
  title: string
  body: string
  status: 'HIDDEN' | 'DELETED'
  statusReason?: string | null
  statusChangedAt?: string | null
  group: { id: string, name: string }
}

export const listModeratedCommunityPosts = async (accessToken: string, status: 'HIDDEN' | 'DELETED' = 'HIDDEN') => {
  const response = await apiRequest<ModeratedCommunityPostDto[]>('/v1/admin/posts', {
    query: { status, limit: 100 },
    headers: authHeaders(accessToken),
  })
  return response.data
}

export const restoreCommunityPost = async (accessToken: string, postId: string) => {
  await apiRequest(`/v1/admin/posts/${postId}/restore`, {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: { reason: 'Публикация восстановлена модератором контента' },
  })
}

export const updateCommunityPost = async (
  accessToken: string,
  postId: string,
  payload: { title: string, body: string },
) => {
  const response = await apiRequest<CommunityPostDto>(`/v1/posts/${postId}`, {
    method: 'PATCH',
    headers: authHeaders(accessToken),
    body: payload,
  })
  return response.data
}

export const setCommunityPostCommentsHidden = async (
  accessToken: string,
  postId: string,
  hidden: boolean,
) => {
  await apiRequest(`/v1/posts/${postId}/comments-visibility`, {
    method: 'PATCH',
    headers: authHeaders(accessToken),
    body: { hidden },
  })
}

export const setCommunityPostLike = async (accessToken: string, postId: string, liked: boolean) => {
  const response = await apiRequest<{ liked: boolean, likeCount: number }>(`/v1/posts/${postId}/like`, {
    method: 'PUT',
    headers: authHeaders(accessToken),
    body: { liked },
  })
  return response.data
}

export const getCommunityPostComments = async (
  postId: string,
  accessToken?: string | null,
  query: { limit?: number, cursor?: string } = {},
) => {
  const response = await apiRequest<CommunityCommentDto[]>(`/v1/posts/${postId}/comments`, {
    query: { limit: 50, ...query },
    headers: authHeaders(accessToken || null),
  })
  return { items: response.data, nextCursor: response.meta?.nextCursor || null }
}

export const createCommunityPostComment = async (accessToken: string, postId: string, body: string, website = '') => {
  await apiRequest(`/v1/posts/${postId}/comments`, {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: { body, website },
  })
}

export const deleteCommunityPostComment = async (accessToken: string, commentId: string) => {
  await retryNetworkOnce(async () => {
    await apiRequest(`/v1/comments/${commentId}`, {
      method: 'DELETE',
      headers: authHeaders(accessToken),
    })
  })
}

export const hideCommunityPostComment = async (accessToken: string, commentId: string) => {
  await apiRequest(`/v1/admin/comments/${commentId}/hide`, {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: { reason: 'Скрыто модератором из интерфейса публикации' },
  })
}
