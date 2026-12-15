import { apiRequest, authHeaders } from './client'
import type { ApiMeta, CmsAssetDto, LibraryBookDto, LibraryCategoryDto } from './types'

export interface LibraryDocumentUrlDto {
  url: string
  expiresIn: number
  disposition: 'inline' | 'attachment'
  filename: string
  mimeType: string
}

export const listLibraryCategories = async () => {
  const response = await apiRequest<LibraryCategoryDto[]>('/api/v1/library/categories')
  return response.data
}

export const listLibraryBooks = async (query = '', page = 1, limit = 12, category = '') => {
  const response = await apiRequest<LibraryBookDto[]>('/api/v1/library/books', {
    query: {
      page,
      limit,
      sort: 'publishedAt',
      order: 'desc',
      ...(query.trim() ? { q: query.trim() } : {}),
      ...(category ? { category } : {}),
    },
  })
  return { items: response.data, meta: response.meta as ApiMeta | undefined }
}

export const getLibraryBook = async (bookId: string) => {
  const response = await apiRequest<LibraryBookDto>(`/api/v1/library/books/${encodeURIComponent(bookId)}`)
  return response.data
}

export const getLibraryDocumentUrl = async (bookId: string, disposition: 'inline' | 'attachment') => {
  const response = await apiRequest<LibraryDocumentUrlDto>(
    `/api/v1/library/books/${encodeURIComponent(bookId)}/document`,
    { query: { disposition } },
  )
  return response.data
}

export const uploadLibraryAsset = async (
  accessToken: string,
  file: File,
  kind: 'BOOK_DOCUMENT' | 'BOOK_COVER',
  signal?: AbortSignal,
) => {
  const body = new FormData()
  body.append('kind', kind)
  body.append('file', file, file.name)
  return await $fetch<CmsAssetDto>('/__library-upload', {
    method: 'POST',
    headers: authHeaders(accessToken),
    body,
    signal,
    timeout: 360_000,
  })
}

export const uploadLibraryAssetFromUrl = async (accessToken: string, url: string) => {
  return await $fetch<CmsAssetDto>('/__library-remote-upload', {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: { url },
    timeout: 360_000,
  })
}
