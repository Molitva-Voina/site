import { getLandingBooks, getLandingCommunities, getLandingMiracles, getLandingSessions } from '~/shared/api/landing'

export interface Broadcast {
  id: string
  href: string
  title: string
  church: string
  viewers: number
  elapsed: string
  image: string
}

export interface ScheduleItem {
  id: string
  href: string
  time: string
  date: string
  title: string
  church: string
  participants: string
}

export interface CommunityCard {
  id: string
  title: string
  description: string
  members: string
  posts: string
}

export interface LibraryBook {
  id: string
  href: string
  category: string
  title: string
  image: string
}

export interface LandingMiracle {
  id: string
  title: string
  body: string
  author: string
  authorLabel: string
  publishedAt: string
  publishedLabel: string
}

const numberFormatter = new Intl.NumberFormat('ru-RU')
const dateFormatter = new Intl.DateTimeFormat('ru-RU', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'Europe/Moscow',
})
const timeFormatter = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow' })

const broadcastFallbackImages = ['/images/broadcast-1.png', '/images/broadcast-2.png', '/images/broadcast-3.png']
const bookFallbackImages = ['/images/book-1.png', '/images/book-2.png', '/images/book-3.png', '/images/book-4.png']

const textValue = (value: unknown) => typeof value === 'string' ? value.trim() : ''
const countValue = (value: unknown) => typeof value === 'number' && Number.isFinite(value)
  ? numberFormatter.format(Math.max(0, value))
  : '—'

const dateParts = (value: string | null) => {
  if (!value) return { time: '—', date: 'Дата не указана' }
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return { time: '—', date: 'Дата не указана' }
  return { time: timeFormatter.format(date), date: dateFormatter.format(date) }
}

const elapsedLabel = (startedAt: string | null) => {
  if (!startedAt) return 'в эфире'
  const minutes = Math.max(1, Math.floor((Date.now() - new Date(startedAt).getTime()) / 60_000))
  return `${minutes} мин`
}

export const useLandingData = () => {
  const config = useRuntimeConfig()
  const publicApiBase = String(config.public.apiBase || '').replace(/\/$/, '')

  const requestOptions = { default: () => [], server: false, lazy: true } as const
  const communitiesRequest = useAsyncData('landing-communities', getLandingCommunities, requestOptions)
  const sessionsRequest = useAsyncData('landing-sessions', getLandingSessions, requestOptions)
  const booksRequest = useAsyncData('landing-books', getLandingBooks, requestOptions)
  const miraclesRequest = useAsyncData('landing-miracles', getLandingMiracles, requestOptions)

  const serverBroadcasts = computed<Broadcast[]>(() => sessionsRequest.data.value
    .filter(session => session.status === 'live' && Boolean(textValue(session.name)))
    .slice(0, 3)
    .map((session, index) => ({
      id: session.id,
      href: `/sessions/${session.id}`,
      title: textValue(session.name),
      church: textValue(session.description),
      viewers: typeof session.guestOnlineCount === 'number' && Number.isFinite(session.guestOnlineCount) ? Math.max(0, session.guestOnlineCount) : 0,
      elapsed: elapsedLabel(session.startedAt),
      image: textValue(session.coverUrl) || broadcastFallbackImages[index % broadcastFallbackImages.length]!,
    })))

  const serverSchedule = computed<ScheduleItem[]>(() => sessionsRequest.data.value
    .filter(session => session.status === 'scheduled' && Boolean(textValue(session.name)))
    .slice(0, 4)
    .map((session) => {
      const planned = dateParts(session.plannedAt)
      return {
        id: session.id,
        href: `/sessions/${session.id}`,
        time: planned.time,
        date: planned.date,
        title: textValue(session.name),
        church: textValue(session.description),
        participants: countValue(session.interestCount),
      }
    }))

  const serverCommunities = computed<CommunityCard[]>(() => communitiesRequest.data.value
    .filter(community => Boolean(textValue(community.name)))
    .slice(0, 3)
    .map(community => ({
      id: community.id,
      title: textValue(community.name),
      description: textValue(community.description),
      members: countValue(community.memberCount),
      posts: countValue(community.postCount),
    })))

  const serverBooks = computed<LibraryBook[]>(() => booksRequest.data.value
    .filter(book => Boolean(textValue(book.name)))
    .slice(0, 4)
    .map((book, index) => ({
      id: book.id,
      href: `/library/${book.id}`,
      category: 'Библиотека',
      title: textValue(book.name),
      image: book.cover
        ? `${publicApiBase}/api/v1/library/books/${book.id}/cover`
        : bookFallbackImages[index % bookFallbackImages.length]!,
    })))

  const serverMiracles = computed<LandingMiracle[]>(() => miraclesRequest.data.value
    .filter(miracle => miracle.status === 'PUBLISHED' && Boolean(textValue(miracle.title)) && Boolean(textValue(miracle.body)))
    .sort((left, right) => {
      const leftDate = new Date(left.publishedAt || left.createdAt).getTime()
      const rightDate = new Date(right.publishedAt || right.createdAt).getTime()
      return rightDate - leftDate
    })
    .slice(0, 3)
    .map(miracle => ({
      id: miracle.id,
      title: textValue(miracle.title),
      body: textValue(miracle.body),
      author: textValue(miracle.author.displayName) || 'Пользователь платформы',
      authorLabel: miracle.trustedAuthor
        ? (miracle.authorAccountKind === 'CHURCH' ? 'Подтверждённый храм' : 'Священнослужитель')
        : 'Подтверждено модератором',
      publishedAt: miracle.publishedAt || miracle.createdAt,
      publishedLabel: dateFormatter.format(new Date(miracle.publishedAt || miracle.createdAt)),
    })))

  return {
    broadcasts: serverBroadcasts,
    schedule: serverSchedule,
    communities: serverCommunities,
    books: serverBooks,
    miracles: serverMiracles,
    sessionsPending: sessionsRequest.pending,
    sessionsError: sessionsRequest.error,
    refreshSessions: sessionsRequest.refresh,
    communitiesPending: communitiesRequest.pending,
    communitiesError: communitiesRequest.error,
    refreshCommunities: communitiesRequest.refresh,
    booksPending: booksRequest.pending,
    booksError: booksRequest.error,
    refreshBooks: booksRequest.refresh,
    miraclesPending: miraclesRequest.pending,
    miraclesError: miraclesRequest.error,
    refreshMiracles: miraclesRequest.refresh,
  }
}
