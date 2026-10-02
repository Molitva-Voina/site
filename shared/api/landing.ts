import { apiRequest } from './client'
import type { CommunityDto, LegalDocumentDto, LibraryBookDto, MiracleDto, PrayerSessionDto } from './types'

export const getLandingCommunities = async () => {
  const response = await apiRequest<CommunityDto[]>('/v1/groups', {
    query: { limit: 3 },
  })
  return response.data
}

export const getLandingSessions = async () => {
  const response = await apiRequest<PrayerSessionDto[]>('/api/v1/sessions', {
    query: { limit: 12, status: 'live,scheduled' },
  })
  const coverResults = await Promise.allSettled(response.data.map(async (session) => {
    if (!session.coverAssetId) return null
    const asset = await apiRequest<{ url: string, expiresAt: string }>(`/api/v1/assets/${session.coverAssetId}/url`)
    return asset.data.url
  }))
  return response.data.map((session, index) => ({
    ...session,
    coverUrl: coverResults[index]?.status === 'fulfilled' ? coverResults[index].value : null,
  }))
}

export const getLandingBooks = async () => {
  const response = await apiRequest<LibraryBookDto[]>('/api/v1/library/books', {
    query: { limit: 4, sort: 'publishedAt', order: 'desc' },
  })
  return response.data
}

export const getLandingMiracles = async () => {
  const response = await apiRequest<MiracleDto[]>('/v1/miracles', {
    query: { limit: 12 },
  })
  return response.data
}

export const getLegalDocument = async (code: 'terms' | 'privacy') => {
  const response = await apiRequest<LegalDocumentDto>(`/api/v1/legal-documents/${code}`)
  return response.data
}
