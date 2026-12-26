import { fetchHomeData, type HomeData, type HomeResource } from '~/shared/api/home'
import { rankGroups } from '~/shared/home-discovery'

export function useHomeDiscovery() {
  const { accessToken, user } = useAuth()
  const data = shallowReactive<HomeData>({ groups: [], sessions: [], books: [], prayers: [], counts: [], miracles: [] })
  const failed = reactive(new Set<HomeResource>())
  const pending = reactive(new Set<HomeResource>())
  const now = ref(Date.now())
  const requests = new Map<HomeResource, AbortController>()
  const keys: HomeResource[] = ['sessions', 'groups', 'books', 'prayers', 'counts', 'miracles']

  async function load<K extends HomeResource>(key: K, refresh = false) {
    const token = accessToken.value
    if (requests.has(key)) return
    const request = new AbortController()
    requests.set(key, request)
    if (!refresh) {
      pending.add(key)
      failed.delete(key)
    }
    try {
      const result = await fetchHomeData(key, token, request.signal)
      if (!request.signal.aborted) {
        data[key] = result
        failed.delete(key)
      }
    }
    catch {
      if (!request.signal.aborted) failed.add(key)
    }
    finally {
      if (requests.get(key) === request) {
        requests.delete(key)
        pending.delete(key)
      }
    }
  }

  function cancel() {
    for (const request of requests.values()) request.abort()
    requests.clear()
    pending.clear()
  }

  function start() {
    cancel()
    for (const key of keys) {
      data[key] = []
      void load(key)
    }
  }
  function retry() {
    for (const key of [...failed]) void load(key)
  }
  // QA fixtures remain accessible in the catalogues, but do not belong in recommendations.
  const editorial = (item: { name: string }) => !/^test_(qa|regression)_/i.test(item.name)
  const miracles = computed(() => data.miracles.filter(editorial).sort((a, b) => (b.reads ?? 0) - (a.reads ?? 0)))
  const groups = computed(() => rankGroups(data.groups.filter(editorial)))
  const books = computed(() => data.books.filter(b => b.document && editorial(b)).sort((a, b) => (b.readerCount ?? 0) - (a.readerCount ?? 0)))
  const prayers = computed(() => {
    const counts = new Map(data.counts.map(c => [c.prayerTextId, c.count]))
    return data.prayers.map(p => ({ ...p, uses: counts.get(p.id) || 0 })).sort((a, b) => b.uses - a.uses)
  })
  let timer: ReturnType<typeof setInterval>
  function tick() {
    now.value = Date.now()
    if (document.visibilityState === 'visible') void load('sessions', true)
  }
  onMounted(() => {
    start()
    timer = setInterval(tick, 60_000)
    document.addEventListener('visibilitychange', tick)
  })
  watch(() => user.value?.id, start)
  onBeforeUnmount(() => {
    clearInterval(timer)
    document.removeEventListener('visibilitychange', tick)
    cancel()
  })
  return { data, failed, pending, now, groups, books, prayers, miracles, retry }
}
