import { apiRequest, authHeaders } from './client'

export const tagSections = {
  sessions: { label: 'Трансляции', endpoint: '/api/v1/sessions', link: '/sessions/' },
  groups: { label: 'Сообщества', endpoint: '/v1/groups', link: '/communities/' },
  miracles: { label: 'Чудеса', endpoint: '/v1/miracles/cards', link: '/miracles?story=' },
  mine: { label: 'Мои сообщества', endpoint: '/v1/groups/my', link: '/communities/' },
  prayers: { label: 'Молитвослов', endpoint: '/api/v1/prayers/search', link: '/prayer-book?prayer=' },
  books: { label: 'Библиотека', endpoint: '/api/v1/library/books', link: '/library/' },
}
export type TagSection = keyof typeof tagSections
export interface TaggedItem { id: string, name: string, tagIds?: number[], category?: { name: string } | null }
export async function listTaggedItems(section: TagSection, tagId: number, token: string | null, page: number, cursor: string | undefined, signal: AbortSignal) {
  const groups = section === 'groups' || section === 'mine'
  const cursorBased = groups || section === 'miracles' || section === 'sessions'
  const { data, meta } = await apiRequest<TaggedItem[]>(tagSections[section].endpoint, {
    query: { tagId, limit: 12, ...(cursorBased ? { cursor } : { page }) },
    headers: authHeaders(groups ? token : null),
    signal,
  })
  return { data, cursor: meta?.nextCursor || undefined, more: cursorBased ? Boolean(meta?.nextCursor) : page < (meta?.totalPages ?? 1) }
}
