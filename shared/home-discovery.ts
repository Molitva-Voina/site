export type HomeMode = 'popular' | 'guide' | 'situation'
export type HomeKind = 'sessions' | 'groups' | 'prayers' | 'books' | 'miracles'
export interface HomeTag { id: number, name: string }
export interface HomeCard {
  id: string
  name: string
  tagIds?: number[]
  category?: { id: string, name: string, slug: string } | null
  description?: string | null
  memberCount?: number
  newMembers?: number
  recentPosts?: number
  membership?: { status: string } | null
  reads?: number
  readerCount?: number
  cover?: { id: string } | null
  document?: { id: string } | null
  uses?: number
}

export interface HomeSession {
  tagIds?: number[]
  id: string
  name: string
  status: string
  visibility: string
  approval?: { status: string } | null
  prayerTextId?: string | null
  prayer?: { name: string | null, categoryName?: string | null }
  plannedAt?: string | null
  plannedEndAt?: string | null
  onlineCount?: number
  guestOnlineCount?: number
  interestCount?: number
  interested?: boolean
}

export const modes = [
  { id: 'popular', label: 'Популярное', icon: 'popular' },
  { id: 'guide', label: 'Подбор', icon: 'tune' },
  { id: 'situation', label: 'По ситуации', icon: 'heart' },
] as const

export const defaultHomeMode: HomeMode = 'situation'

export function showingPopular(mode: HomeMode, topic: string, search: string) {
  return mode === 'popular' || (mode === 'situation' && !topic && !search.trim())
}

// Only explicit links to a known layout override the default.
export function linkedHomeMode(value: unknown): HomeMode | undefined {
  return modes.find(item => item.id === value)?.id
}

export const kinds = [
  { id: 'sessions', label: 'Трансляцию', icon: 'live', heading: 'Трансляции', link: '/broadcasts' },
  { id: 'groups', label: 'Сообщество', icon: 'group', heading: 'Сообщества', link: '/communities' },
  { id: 'prayers', label: 'Молитву', icon: 'prayer', heading: 'Молитвослов', link: '/prayer-book' },
  { id: 'miracles', label: 'Чудо', icon: 'miracle', heading: 'Чудеса', link: '/miracles' },
  { id: 'books', label: 'Книгу', icon: 'book', heading: 'Библиотека', link: '/library' },
] as const

export const situations = [
  { tag: 'О здравии', title: 'О здравии близких', icon: 'health', tint: 'sage' },
  { tag: 'О воинах', title: 'О воинах', icon: 'shield', tint: 'sky' },
  { tag: 'О семье', title: 'О семье и детях', icon: 'family', tint: 'rose' },
  { tag: 'Об упокоении', title: 'Об упокоении', icon: 'candle', tint: 'sand' },
  { tag: 'В трудную минуту', title: 'В трудную минуту', icon: 'hands', tint: 'lilac' },
  { tag: 'Благодарение', title: 'Поблагодарить Бога', icon: 'sun', tint: 'gold' },
]

// Match the existing catalogue by name until editors have assigned tags.
// Stems are specific to each topic, with word boundaries to avoid matches inside unrelated words.
const topics: Record<string, string[]> = {
  'О здравии': ['здрави', 'здоров', 'болящ', 'болезн', 'исцелен', 'выздоров', 'недуг', 'забол', 'болеет', 'врач', 'больн'],
  'О воинах': ['воин', 'военн', 'защитник', 'солдат', 'сражени', 'отечеств', 'брань', 'ратник', 'фронт', 'воюющ'],
  'О семье': ['семь', 'семе', 'супруг', 'брак', 'мужа', 'жены', 'родител', 'родных', 'близк'],
  'О детях': ['дет', 'ребен', 'чад', 'младен', 'сын', 'дочер', 'отрок'],
  'Об упокоении': ['упоко', 'усопш', 'умерш', 'поминов', 'преставл', 'покойн', 'панихид', 'поминал'],
  'Благодарение': ['благодар', 'поблагодар', 'слава богу'],
  'В трудную минуту': ['скорб', 'унын', 'печал', 'отчаян', 'страх', 'тревог', 'испытан', 'трудн', 'стражд', 'беда', 'бедах', 'напаст', 'утешен', 'помощ', 'нужд'],
  'О мире': ['мир ', 'мира ', 'мире ', 'вражд', 'примир', 'мирн', 'междоусоб'],
  'О путешествующих': ['путешеств', 'дорог', 'путь ', 'пути ', 'странств'],
  'Помощь в учёбе': ['учеб', 'учен', 'учащ', 'экзамен', 'наук', 'учени'],
  'Священное Писание': ['евангел', 'завет', 'библия', 'псалтир', 'писани'],
  'Жития святых': ['жити', 'жизнеописан', 'святых'],
}

export function normalize(value: string) {
  return value.toLocaleLowerCase('ru').replace(/ё/g, 'е').replace(/[^а-яa-z0-9]+/g, ' ').trim()
}

function hasStem(text: string, names: string[]) {
  return names.some(name => (topics[name] ?? []).some(stem => (' ' + text + ' ').includes(' ' + stem)))
}

export interface HomeFilter {
  text: string
  topics: string[]
  ids: number[]
}

export function makeFilter(tags: HomeTag[], topic: string, phrase: string, family = false): HomeFilter {
  const text = normalize(phrase)
  const names = topic ? [topic] : [...new Set([...Object.keys(topics), ...tags.map(t => t.name)])]
    .filter(name => text && (normalize(name) === text || hasStem(text, [name])))
  if (family && topic === 'О семье') names.push('О детях')
  return { text, topics: names, ids: tags.filter(t => names.includes(t.name)).map(t => t.id) }
}

export function relevance(card: HomeCard, filter: HomeFilter) {
  const { text, topics, ids } = filter
  if (!text && !topics.length) return 1
  const name = normalize(card.name)
  const category = normalize(card.category?.name ?? '')
  if (text && text === name) return 120
  if (text && name.includes(text)) return 100
  if (card.tagIds?.some(id => ids.includes(id))) return 90
  const words = text.split(' ').filter(w => w.length > 2)
  if (words.length && words.every(w => name.includes(w))) return 75
  if (topics.some(t => name.includes(normalize(t)))) return 70
  if (hasStem(name, topics)) return 60 - Math.min(8, name.length / 20)
  if ((text && category.includes(text)) || hasStem(category, topics)) return 40
  const description = normalize(card.description ?? '')
  if ((text && description.includes(text)) || (card.memberCount != null && hasStem(description, topics))) return 20
  return 0
}

export function selectCards(cards: HomeCard[], filter: HomeFilter) {
  return cards.map(card => ({ card, score: relevance(card, filter) }))
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .map(item => item.card)
}

export function rankGroups(groups: HomeCard[]) {
  const activity = (g: HomeCard) => (g.newMembers || 0) + (g.recentPosts || 0)
  return [...groups].sort((a, b) => Number(a.membership?.status === 'ACTIVE') - Number(b.membership?.status === 'ACTIVE')
    || activity(b) - activity(a) || (b.memberCount || 0) - (a.memberCount || 0))
}

export function online(session: HomeSession) {
  return session.onlineCount ?? session.guestOnlineCount ?? 0
}

export function findBroadcasts(sessions: HomeSession[], now: number, filter: HomeFilter, prayers: HomeCard[], exactId = '') {
  const matchingIds = new Set(prayers.map(item => item.id))
  const exact = exactId || (filter.text && prayers.find(p => normalize(p.name) === filter.text)?.id)
  const visible = sessions.filter(session => {
    if (session.visibility !== 'public' || (session.approval && !['approved', 'waived'].includes(session.approval.status))) return false
    if (session.status !== 'live' && (session.status !== 'scheduled' || !session.plannedAt || !(Date.parse(session.plannedAt) > now))) return false
    if (exact) return session.prayerTextId === exact
    return (session.prayerTextId && matchingIds.has(session.prayerTextId))
      || relevance({ id: session.id, tagIds: session.tagIds, name: [session.name, session.prayer?.name, session.prayer?.categoryName].join(' ') }, filter) > 0
  })
  const live = visible.filter(s => s.status === 'live').sort((a, b) => online(b) - online(a))
  const next = visible.filter(s => s.status === 'scheduled').sort((a, b) => Date.parse(a.plannedAt!) - Date.parse(b.plannedAt!))
  return { live, next }
}

export function plural(count: number, one: string, few: string, many: string) {
  const form = new Intl.PluralRules('ru').select(count)
  return count + ' ' + (form === 'one' ? one : form === 'few' ? few : many)
}

export function when(value: string, now: number) {
  const time = new Date(value)
  const today = new Date(now)
  const tomorrow = new Date(now)
  tomorrow.setDate(today.getDate() + 1)
  const day = time.toDateString() === today.toDateString() ? 'Сегодня'
    : time.toDateString() === tomorrow.toDateString() ? 'Завтра'
      : time.toLocaleDateString('ru', { day: 'numeric', month: 'long', ...(time.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}) })
  return day + ' в ' + time.toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' })
}
