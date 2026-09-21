import { apiRequest } from './client'
import type { PrayerCatalogItemDto, PrayerCategoryDto } from './types'

export const getPrayerCategories = async () => {
  const response = await apiRequest<PrayerCategoryDto[]>('/api/v1/prayer-categories')
  return response.data
}

export const getPrayersByCategory = async (slug: string) => {
  const response = await apiRequest<{
    category: PrayerCategoryDto
    prayers: PrayerCatalogItemDto[]
  }>(`/api/v1/prayer-categories/${encodeURIComponent(slug)}/prayers`, {
    query: { limit: 100 },
  })
  return response.data.prayers
}
