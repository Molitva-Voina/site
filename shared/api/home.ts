import { apiRequest, authHeaders } from './client'
import type { HomeCard, HomeSession } from '../home-discovery'

export type HomeResource = 'groups' | 'books' | 'prayers' | 'sessions' | 'counts' | 'miracles'
export interface HomeData {
  miracles: HomeCard[]
  groups: HomeCard[]
  books: HomeCard[]
  prayers: HomeCard[]
  sessions: HomeSession[]
  counts: { prayerTextId: string, count: number }[]
}

const options = {
  miracles: { path: '/v1/miracles/cards', query: {} },
  groups: { path: '/v1/groups', query: { type: 'PUBLIC', activity: '30d' } },
  books: { path: '/api/v1/library/books', query: { readers: '30d', sort: 'publishedAt', order: 'desc' } },
  prayers: { path: '/api/v1/prayers/cards', query: {} },
  sessions: { path: '/api/v1/sessions', query: { status: 'live,scheduled', visibility: 'public' } },
} as const

export async function fetchHomeData<K extends HomeResource>(key: K, token: string | null, signal: AbortSignal): Promise<HomeData[K]> {
  if (key === 'counts') {
    const result = await apiRequest<HomeData['counts']>('/api/v1/sessions/popular-prayers', { headers: authHeaders(token), signal })
    return result.data as HomeData[K]
  }
  const { path, query } = options[key as keyof typeof options]
  const numbered = key === 'prayers' || key === 'books'
  const items = new Map<string, HomeCard | HomeSession>()
  const seen = new Set<string>()
  let cursor: string | undefined
  for (let page = 1; ; page++) {
    signal.throwIfAborted()
    const result = await apiRequest<(HomeCard | HomeSession)[]>(path, {
      signal, headers: authHeaders(token),
      query: { ...query, limit: 100, ...(numbered ? { page } : cursor ? { cursor } : {}) },
    })
    for (const item of result.data) items.set(item.id, item)
    if (numbered) {
      if (page >= (result.meta?.totalPages ?? 1)) break
    }
    else {
      cursor = result.meta?.nextCursor || undefined
      if (!cursor) break
      if (seen.has(cursor)) throw new Error('Повторная страница каталога')
      seen.add(cursor)
    }
    if (!result.data.length || page >= 100) throw new Error('Не удалось загрузить весь список')
  }
  return [...items.values()] as HomeData[K]
}
