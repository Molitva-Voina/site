import { apiRequest, authHeaders } from './client'
import type {
  CmsAssetDto,
  CmsAssetPublicUrlDto,
  CmsPageDto,
  CmsPageTypeDto,
  CmsSeoDomainDto,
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

const listPageTypes = async (accessToken: string) => {
  const response = await apiRequest<CmsPageTypeDto[]>('/api/v1/admin/page-types', {
    headers: authHeaders(accessToken),
  })
  return response.data
}

const createPageType = async (accessToken: string) => {
  const response = await apiRequest<CmsPageTypeDto>('/api/v1/admin/page-types', {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: { code: 'landing', name: 'Лендинг', isActive: true },
  })
  return response.data
}

const listDomains = async (accessToken: string) => {
  const response = await apiRequest<CmsSeoDomainDto[]>('/api/v1/admin/seo-domains', {
    headers: authHeaders(accessToken),
  })
  return response.data
}

const createDomain = async (accessToken: string, domainName = landingCmsDomain) => {
  const response = await apiRequest<CmsSeoDomainDto>('/api/v1/admin/seo-domains', {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: { domainName, robotsTxtAllow: true },
  })
  return response.data
}

const listPages = async (accessToken: string) => {
  const response = await apiRequest<CmsPageDto[]>('/api/v1/admin/pages', {
    headers: authHeaders(accessToken),
    query: { limit: 100, sort: 'updatedAt', order: 'desc' },
  })
  return response.data
}

export const getAdminLandingPage = async (accessToken: string) => {
  const pages = await listPages(accessToken)
  const domain = currentLandingDomain()
  return pages.find(page => page.slug === landingCmsSlug && page.domain?.domainName === domain)
    ?? pages.find(page => page.slug === landingCmsSlug && page.domain?.domainName === landingCmsDomain)
    ?? null
}

export const getPublishedLandingPage = async (requestedDomain?: string) => {
  const response = await apiRequest<PublishedCmsPageDto>('/api/v1/pages/resolve', {
    query: { domain: currentLandingDomain(requestedDomain), slug: landingCmsSlug },
  })
  return response.data
}

const ensurePageType = async (accessToken: string) => {
  const types = await listPageTypes(accessToken)
  return types.find(type => type.code === 'landing') ?? await createPageType(accessToken)
}

const ensureDomain = async (accessToken: string) => {
  const domains = await listDomains(accessToken)
  const requested = currentLandingDomain()
  return domains.find(domain => domain.domainName.toLowerCase() === requested)
    ?? domains.find(domain => domain.domainName.toLowerCase() === landingCmsDomain)
    ?? await createDomain(accessToken, requested)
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

const createLandingPage = async (accessToken: string) => {
  const [pageType, domain] = await Promise.all([
    ensurePageType(accessToken),
    ensureDomain(accessToken),
  ])
  const response = await apiRequest<CmsPageDto>('/api/v1/admin/pages', {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: {
      domainId: domain.id,
      pageTypeId: pageType.id,
      slug: landingCmsSlug,
      name: 'Главный лендинг',
      title: 'Молитва Воина — соборная молитва онлайн',
      description: 'Управляемый контент главной страницы',
      body: JSON.stringify({ schemaVersion: 1, entries: {}, rolePoints: [] }),
    },
  })
  return response.data
}

export const ensureAdminLandingPage = async (accessToken: string) => {
  return await getAdminLandingPage(accessToken) ?? await createLandingPage(accessToken)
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
  return await $fetch<CmsAssetDto>('/__landing-image-upload', {
    method: 'POST',
    headers: authHeaders(accessToken),
    body,
  })
}
