import { apiRequest, authHeaders, requestJson } from './client'
import type {
  CmsAssetDto,
  CmsAssetPublicUrlDto,
  CmsPageDto,
  LandingEditorDto,
  LandingContentDocument,
  LandingPageRevisionDto,
  PublishedCmsPageDto,
} from './types'

export const landingCmsDomain = 'molitvavoina.ru'
export const landingCmsSlug = 'landing'

const currentLandingDomain = (requestedDomain?: string) => {
  if (requestedDomain) {
    const normalized = requestedDomain.toLowerCase()
    return ['localhost', '127.0.0.1'].includes(normalized) ? landingCmsDomain : normalized
  }
  if (!import.meta.client) return landingCmsDomain
  const hostname = window.location.hostname.toLowerCase()
  return ['localhost', '127.0.0.1'].includes(hostname) ? landingCmsDomain : hostname
}

export const getPublishedLandingPage = async (requestedDomain?: string) => {
  const response = await apiRequest<PublishedCmsPageDto>('/api/v1/pages/resolve', {
    query: { domain: currentLandingDomain(requestedDomain), slug: landingCmsSlug },
  })
  return response.data
}

export interface PublicContactChannelDto {
  id: string
  channelType: 'EMAIL' | 'PHONE' | 'WHATSAPP' | 'TELEGRAM'
  label: string | null
  value: string
  isPrimary: boolean
  sortOrder: number
}

export const getPublicContactChannels = async () => {
  const response = await apiRequest<PublicContactChannelDto[]>('/api/v1/contact-channels')
  return response.data
}

export const ensureAdminLandingPage = async (accessToken: string) => {
  const response = await apiRequest<CmsPageDto>('/api/v1/admin/pages/landing/ensure', {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: { domain: currentLandingDomain() },
  })
  return response.data
}

export const getLandingEditor = async (accessToken: string, pageId: string) => {
  const response = await apiRequest<LandingEditorDto>(`/api/v1/admin/pages/${pageId}/editor`, {
    headers: authHeaders(accessToken),
  })
  return response.data
}

export const createLandingDraft = async (accessToken: string, pageId: string) => {
  const response = await apiRequest<LandingPageRevisionDto>(`/api/v1/admin/pages/${pageId}/revisions`, {
    method: 'POST',
    headers: authHeaders(accessToken),
  })
  return response.data
}

export const saveLandingDraft = async (
  accessToken: string,
  revision: LandingPageRevisionDto,
  document: LandingContentDocument,
) => {
  const response = await apiRequest<LandingPageRevisionDto>(`/api/v1/admin/page-revisions/${revision.id}`, {
    method: 'PATCH',
    headers: authHeaders(accessToken),
    body: {
      document,
      seo: revision.seo,
      expectedVersion: revision.version,
    },
  })
  return response.data
}

export const submitLandingRevision = async (accessToken: string, revisionId: string) => {
  const response = await apiRequest<LandingPageRevisionDto>(`/api/v1/admin/page-revisions/${revisionId}/submit`, {
    method: 'POST',
    headers: authHeaders(accessToken),
  })
  return response.data
}

export const publishLandingRevision = async (accessToken: string, revisionId: string) => {
  const response = await apiRequest<LandingPageRevisionDto>(`/api/v1/admin/page-revisions/${revisionId}/publish`, {
    method: 'POST',
    headers: authHeaders(accessToken),
  })
  return response.data
}

export const getCmsAssetPublicUrl = async (assetId: string) => {
  const response = await apiRequest<CmsAssetPublicUrlDto>(`/api/v1/assets/${assetId}/public-url`)
  return response.data
}

export const uploadLandingImage = async (accessToken: string, file: File) => {
  const body = new FormData()
  body.append('file', file, file.name)
  return await requestJson<CmsAssetDto>('/__landing-image-upload', {
    baseURL: '',
    timeout: 80_000,
    method: 'POST',
    headers: authHeaders(accessToken),
    body,
  })
}
