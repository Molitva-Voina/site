import { apiRequest, authHeaders } from './client'
import type { ApiMeta } from './types'

export type ContentStatus = 'DRAFT' | 'IN_REVIEW' | 'REJECTED' | 'PUBLISHED' | 'ARCHIVED'
export type ContentWorkflowAction = 'submit' | 'reject' | 'publish' | 'archive' | 'restore'

export interface AdminPrayerCategoryDto {
  id: string
  parentId: string | null
  name: string
  slug: string
  description: string | null
  sortOrder: number
  status: ContentStatus
  updatedAt: string
  _count?: { prayerTexts: number, children: number }
}

export interface AdminPrayerTextDto {
  id: string
  categoryId: string
  name: string
  body: string
  sortOrder: number
  status: ContentStatus
  updatedAt: string
  category: AdminPrayerCategoryDto
}

interface AdminPage<T> {
  items: T[]
  meta: ApiMeta
}

const queryString = (params: Record<string, string | number | undefined>) => {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') query.set(key, String(value))
  }
  const suffix = query.toString()
  return suffix ? `?${suffix}` : ''
}

const listAll = async <T>(accessToken: string, path: string, params: Record<string, string | number | undefined> = {}) => {
  const items: T[] = []
  let page = 1
  let totalPages = 1
  do {
    const response = await apiRequest<T[]>(`${path}${queryString({ ...params, page, limit: 100 })}`, {
      headers: authHeaders(accessToken),
    })
    items.push(...response.data)
    totalPages = Number(response.meta?.totalPages || 1)
    page += 1
  } while (page <= totalPages)
  return { items, meta: { page: 1, totalPages, total: items.length } } satisfies AdminPage<T>
}

export const listAdminPrayerCategories = (accessToken: string) =>
  listAll<AdminPrayerCategoryDto>(accessToken, '/api/v1/admin/prayer-categories', { sort: 'sortOrder', order: 'asc' })

export const createAdminPrayerCategory = async (
  accessToken: string,
  payload: { parentId: string | null, name: string, slug: string, description?: string, sortOrder: number },
) => {
  const response = await apiRequest<AdminPrayerCategoryDto>('/api/v1/admin/prayer-categories', {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: payload,
  })
  return response.data
}

export const updateAdminPrayerCategory = async (
  accessToken: string,
  categoryId: string,
  payload: { parentId: string | null, name: string, slug: string, description?: string | null, sortOrder: number, expectedUpdatedAt: string },
) => {
  const response = await apiRequest<AdminPrayerCategoryDto>(`/api/v1/admin/prayer-categories/${categoryId}`, {
    method: 'PATCH',
    headers: authHeaders(accessToken),
    body: payload,
  })
  return response.data
}

export const deleteAdminPrayerCategory = async (accessToken: string, categoryId: string) => {
  await apiRequest(`/api/v1/admin/prayer-categories/${categoryId}`, {
    method: 'DELETE',
    headers: authHeaders(accessToken),
  })
}

export const listAdminPrayers = (accessToken: string, categoryId: string) =>
  listAll<AdminPrayerTextDto>(accessToken, '/api/v1/admin/prayers', {
    categoryId,
    sort: 'sortOrder',
    order: 'asc',
  })

export const createAdminPrayer = async (
  accessToken: string,
  payload: { categoryId: string, name: string, body: string, sortOrder: number },
) => {
  const response = await apiRequest<AdminPrayerTextDto>('/api/v1/admin/prayers', {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: payload,
  })
  return response.data
}

export const updateAdminPrayer = async (
  accessToken: string,
  prayerId: string,
  payload: { categoryId: string, name: string, body: string, sortOrder: number, expectedUpdatedAt: string },
) => {
  const response = await apiRequest<AdminPrayerTextDto>(`/api/v1/admin/prayers/${prayerId}`, {
    method: 'PATCH',
    headers: authHeaders(accessToken),
    body: payload,
  })
  return response.data
}

export const deleteAdminPrayer = async (accessToken: string, prayerId: string) => {
  await apiRequest(`/api/v1/admin/prayers/${prayerId}`, {
    method: 'DELETE',
    headers: authHeaders(accessToken),
  })
}

export const transitionAdminContent = async (
  accessToken: string,
  resource: 'prayer-categories' | 'prayers',
  id: string,
  action: ContentWorkflowAction,
  comment?: string,
) => {
  const response = await apiRequest<AdminPrayerCategoryDto | AdminPrayerTextDto>(
    `/api/v1/admin/${resource}/${id}/workflow`,
    {
      method: 'POST',
      headers: authHeaders(accessToken),
      body: { action, ...(comment ? { comment } : {}) },
    },
  )
  return response.data
}
