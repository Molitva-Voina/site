import { apiRequest, authHeaders } from './client'
import type { PersonalPrayerDto, PersonalPrayerKind, PrayerCatalogItemDto, PrayerCategoryDto } from './types'

export const getPrayerCategories = async () => {
  const response = await apiRequest<PrayerCategoryDto[]>('/api/v1/prayer-categories')
  return response.data
}

export const getPrayerCategoryPage = (slug: string, page = 1) =>
  apiRequest<{ category: PrayerCategoryDto, prayers: PrayerCatalogItemDto[] }>(
    `/api/v1/prayer-categories/${encodeURIComponent(slug)}/prayers`,
    { query: { limit: 100, page } },
  )

export const getPrayersByCategory = async (slug: string) => {
  const response = await getPrayerCategoryPage(slug)
  return response.data.prayers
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
