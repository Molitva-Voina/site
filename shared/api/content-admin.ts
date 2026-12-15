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
  bodyHtml: string | null
  sortOrder: number
  status: ContentStatus
  updatedAt: string
  category: AdminPrayerCategoryDto
}

export interface AdminLibraryAssetDto {
  id: string
  kind: 'BOOK_COVER' | 'BOOK_DOCUMENT'
  originalFilename: string
  mimeType: string
  sizeBytes: number
}

export interface AdminLibraryBookDto {
  id: string
  name: string
  description: string | null
  categoryId: string | null
  category: AdminLibraryCategoryDto | null
  coverAssetId: string | null
  documentAssetId: string | null
  status: ContentStatus
  publishedAt: string | null
  updatedAt: string
  cover: AdminLibraryAssetDto | null
  document: AdminLibraryAssetDto | null
}

export interface AdminLibraryCategoryDto {
  id: string
  name: string
  slug: string
  sortOrder: number
  isActive: boolean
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

const listAll = async <T>(accessToken: string, path: string, params: Record<string, string | number | undefined> = {}, signal?: AbortSignal) => {
  const items: T[] = []
  let page = 1
  let totalPages = 1
  do {
    const response = await apiRequest<T[]>(`${path}${queryString({ ...params, page, limit: 100 })}`, {
      headers: authHeaders(accessToken),
      signal,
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

export const listAdminPrayers = (accessToken: string, categoryId: string, signal?: AbortSignal) =>
  listAll<AdminPrayerTextDto>(accessToken, '/api/v1/admin/prayers', {
    categoryId,
    sort: 'sortOrder',
    order: 'asc',
  }, signal)

export const getAdminPrayer = async (accessToken: string, prayerId: string) => {
  const response = await apiRequest<AdminPrayerTextDto>(`/api/v1/admin/prayers/${prayerId}`, {
    headers: authHeaders(accessToken),
  })
  return response.data
}

export const createAdminPrayer = async (
  accessToken: string,
  payload: { categoryId: string, name: string, body: string, bodyHtml: string, sortOrder: number },
) => {
  const response = await apiRequest<AdminPrayerTextDto>('/api/v1/admin/prayers', {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: payload,
  })
  return response.data
}

export interface PrayerImportResult {
  importRunId: string
  created: number
  updated: number
  skipped: number
  rejected: number
  total: number
  replay: boolean
  categoriesCreated?: number
  partial?: boolean
  processed?: number
  bindings?: Record<string, string>
  report: Array<{ index: number, action: string, reason?: string }>
}

export const importSummary = (result: PrayerImportResult) => [
  result.replay ? 'Ранее выполненный импорт.' : result.partial ? `Сохранено строк ${result.processed} из ${result.total}. Повторите импорт этого файла для продолжения.` : 'Импорт завершён.',
  `Создано молитв ${result.created}, обновлено ${result.updated}, пропущено ${result.skipped}, отклонено ${result.rejected}.`,
  `Создано категорий ${result.categoriesCreated ?? 0}.`,
].join(' ')

type ImportRow = { name: string, body: string, bodyHtml: string, sortOrder: number }
export const importAdminPrayers = async (
  accessToken: string,
  payload: { categoryId: string, sourceFilename?: string, items: ImportRow[] } | {
    planVersion: 1
    sourceFilename: string
    rootCategoryId: string | null
    prayers: ImportRow[]
    groups: Array<{ key: string, parentKey?: string, parentId?: string | null, name: string, description: string, sortOrder: number, prayers: ImportRow[] }>
  },
  signal?: AbortSignal,
) => {
  const response = await apiRequest<PrayerImportResult>('/api/v1/admin/prayers/import', {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: payload,
    signal,
    timeout: 120_000,
  })
  return response.data
}

export const transitionAdminPrayersBulk = async (
  accessToken: string,
  payload: { ids: string[], action: 'submit' | 'publish' | 'archive' | 'restore' },
) => {
  const response = await apiRequest<{ updated: number }>('/api/v1/admin/prayers/workflow', {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: payload,
  })
  return response.data
}

export const updateAdminPrayer = async (
  accessToken: string,
  prayerId: string,
  payload: { categoryId: string, name: string, body: string, bodyHtml: string, sortOrder: number, expectedUpdatedAt: string },
  signal?: AbortSignal,
) => {
  const response = await apiRequest<AdminPrayerTextDto>(`/api/v1/admin/prayers/${prayerId}`, {
    method: 'PATCH',
    signal,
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

export const listAdminLibraryBooks = (accessToken: string, query?: string) =>
  listAll<AdminLibraryBookDto>(accessToken, '/api/v1/admin/library/books', {
    q: query,
    sort: 'updatedAt',
    order: 'desc',
  })

export const listAdminLibraryCategories = async (accessToken: string) => {
  const response = await apiRequest<AdminLibraryCategoryDto[]>('/api/v1/admin/library/categories', {
    headers: authHeaders(accessToken),
  })
  return response.data
}

export const createAdminLibraryCategory = async (
  accessToken: string,
  payload: { name: string, slug: string, sortOrder?: number },
) => {
  const response = await apiRequest<AdminLibraryCategoryDto>('/api/v1/admin/library/categories', {
    method: 'POST', headers: authHeaders(accessToken), body: payload,
  })
  return response.data
}

export const createAdminLibraryBook = async (
  accessToken: string,
  payload: { name: string, description?: string, categoryId?: string | null, coverAssetId?: string | null, documentAssetId: string },
) => {
  const response = await apiRequest<AdminLibraryBookDto>('/api/v1/admin/library/books', {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: payload,
  })
  return response.data
}

export const updateAdminLibraryBook = async (
  accessToken: string,
  bookId: string,
  payload: {
    name: string
    description?: string | null
    categoryId?: string | null
    coverAssetId?: string | null
    documentAssetId?: string | null
    expectedUpdatedAt: string
  },
) => {
  const response = await apiRequest<AdminLibraryBookDto>(`/api/v1/admin/library/books/${bookId}`, {
    method: 'PATCH',
    headers: authHeaders(accessToken),
    body: payload,
  })
  return response.data
}

export const deleteAdminLibraryBook = async (accessToken: string, bookId: string) => {
  await apiRequest(`/api/v1/admin/library/books/${bookId}`, {
    method: 'DELETE',
    headers: authHeaders(accessToken),
  })
}

export const transitionAdminContent = async (
  accessToken: string,
  resource: 'prayer-categories' | 'prayers' | 'library/books',
  id: string,
  action: ContentWorkflowAction,
  comment?: string,
) => {
  const response = await apiRequest<AdminPrayerCategoryDto | AdminPrayerTextDto | AdminLibraryBookDto>(
    `/api/v1/admin/${resource}/${id}/workflow`,
    {
      method: 'POST',
      headers: authHeaders(accessToken),
      body: { action, ...(comment ? { comment } : {}) },
    },
  )
  return response.data
}
