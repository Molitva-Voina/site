import { apiRequest, authHeaders } from './client'

export interface MediaUploadResult {
  url: string
  assetId?: string
  attachmentId?: string
  contentRevision?: number
}

type MediaTarget = 'community-cover' | 'post-image' | 'prayer-cover'

const uploadImage = async (
  accessToken: string,
  target: MediaTarget,
  resourceId: string,
  file: File,
  expectedRevision?: number,
) => {
  const form = new FormData()
  form.set('target', target)
  form.set('resourceId', resourceId)
  if (expectedRevision != null) form.set('expectedRevision', String(expectedRevision))
  form.set('file', file, file.name)

  const response = await apiRequest<MediaUploadResult>('/__media-upload', {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: form,
    timeout: 60_000,
  })
  return response.data
}

export const uploadCommunityCover = (accessToken: string, communityId: string, file: File) =>
  uploadImage(accessToken, 'community-cover', communityId, file)

export const uploadCommunityPostImage = (accessToken: string, postId: string, file: File) =>
  uploadImage(accessToken, 'post-image', postId, file)

export const uploadPrayerCover = (
  accessToken: string,
  sessionId: string,
  expectedRevision: number,
  file: File,
) => uploadImage(accessToken, 'prayer-cover', sessionId, file, expectedRevision)
