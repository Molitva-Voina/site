import { apiRequest, authHeaders } from './client'
import type { PersonalPrayerDto, PersonalPrayerKind, PrayerCatalogItemDto, PrayerCategoryDto } from './types'

export const getPrayerCategories = async () => {
  const response = await apiRequest<PrayerCategoryDto[]>('/api/v1/prayer-categories')
  return response.data
}

export const getPrayersByCategory = async (slug: string, signal?: AbortSignal) => {
  const prayers: PrayerCatalogItemDto[] = []
  const path = `/api/v1/prayer-categories/${encodeURIComponent(slug)}/prayers`
  for (let page = 1; ; page++) {
    signal?.throwIfAborted()
    const response = await apiRequest<{ category: PrayerCategoryDto, prayers: PrayerCatalogItemDto[] }>(
      path, { query: { limit: 100, page }, signal },
    )
    prayers.push(...response.data.prayers)
    if (!response.data.prayers.length || page >= (response.meta?.totalPages ?? 1)) return prayers
  }
}

export interface PrayerChoice { id: string, categoryId: string, name: string }

export const getPrayerChoices = async (signal?: AbortSignal) => {
  const items: PrayerChoice[] = []
  for (let page = 1; ; page++) {
    signal?.throwIfAborted()
    const result = await apiRequest<PrayerChoice[]>('/api/v1/prayers/options', {
      query: { page, limit: 100 }, signal,
    })
    items.push(...result.data)
    if (!result.data.length || page >= (result.meta?.totalPages ?? 1)) return items
  }
}

export type PrayerSearchResult = PrayerCatalogItemDto & { category: Pick<PrayerCategoryDto, 'id' | 'name' | 'slug'> }

export const searchPrayers = async (q: string, page: number, signal: AbortSignal, tagId?: number) => {
  const result = await apiRequest<PrayerSearchResult[]>('/api/v1/prayers/search', {
    query: { ...(q ? { q } : {}), ...(tagId ? { tagId } : {}), page, limit: 20 }, signal,
  })
  return { items: result.data, total: result.meta?.total, totalPages: result.meta?.totalPages }
}

export const getPrayerById = async (id: string) => {
  const response = await apiRequest<PrayerCatalogItemDto & { category?: PrayerCategoryDto }>(
    `/api/v1/prayers/${encodeURIComponent(id)}`,
  )
  return response.data
}

export interface PersonalPrayerInput {
  kind: PersonalPrayerKind
  name: string
  body: string
  bodyHtml?: string | null
  sortOrder?: number
}

export const getPersonalPrayers = async (accessToken: string) => {
  const response = await apiRequest<PersonalPrayerDto[]>('/api/v1/me/personal-prayers', {
    headers: authHeaders(accessToken),
  })
  return response.data
}

export const createPersonalPrayer = async (accessToken: string, input: PersonalPrayerInput) => {
  const response = await apiRequest<PersonalPrayerDto>('/api/v1/me/personal-prayers', {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: input,
  })
  return response.data
}

export const updatePersonalPrayer = async (accessToken: string, prayerId: string, input: PersonalPrayerInput) => {
  const response = await apiRequest<PersonalPrayerDto>(`/api/v1/me/personal-prayers/${encodeURIComponent(prayerId)}`, {
    method: 'PATCH',
    headers: authHeaders(accessToken),
    body: input,
  })
  return response.data
}

export const deletePersonalPrayer = async (accessToken: string, prayerId: string) => {
  await apiRequest(`/api/v1/me/personal-prayers/${encodeURIComponent(prayerId)}`, {
    method: 'DELETE',
    headers: authHeaders(accessToken),
  })
}
