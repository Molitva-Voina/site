import type { Ref, WatchSource } from 'vue'

interface SearchPage<T> {
  items: T[]
  nextCursor?: string | null
  totalPages?: number
  total?: number
  warning?: string
}

interface SearchRequest {
  q: string
  page: number
  cursor?: string
  signal: AbortSignal
}

// Filters and authentication changes invalidate both the request and its pagination.
export function useSectionSearch<T extends { id: string }>(
  fetchPage: (request: SearchRequest) => Promise<SearchPage<T>>,
  options: { filters?: WatchSource[], enabled?: Ref<boolean>, minLength?: number, allowEmpty?: () => boolean } = {},
) {
  const search = ref('')
  const term = computed(() => search.value.trim())
  const items = shallowRef<T[]>([])
  const page = ref(1)
  const total = ref(0)
  const totalPages = ref(1)
  const nextCursor = ref<string | null>(null)
  const hasMore = computed(() => Boolean(nextCursor.value) || page.value < totalPages.value)
  const canLoad = () => options.enabled?.value !== false && (
    term.value.length >= (options.minLength ?? 0) || (!term.value && options.allowEmpty?.() === true)
  )
  const pending = ref(canLoad())
  const loadingMore = ref(false)
  const error = ref('')
  const warning = ref('')
  let controller: AbortController | undefined
  let timer: ReturnType<typeof setTimeout> | undefined

  const cancel = () => {
    clearTimeout(timer)
    controller?.abort()
  }

  const load = async (target: number, append = false) => {
    cancel()
    controller = new AbortController()
    const { signal } = controller
    error.value = ''
    pending.value = !append
    loadingMore.value = append
    try {
      const result = await fetchPage({
        q: term.value, page: target, cursor: append ? nextCursor.value ?? undefined : undefined, signal,
      })
      if (signal.aborted) return
      if (result.warning) warning.value = result.warning
      const combined = append ? [...items.value, ...result.items] : result.items
      items.value = [...new Map(combined.map(item => [item.id, item])).values()]
      nextCursor.value = result.nextCursor ?? null
      page.value = target
      total.value = result.total ?? items.value.length
      totalPages.value = result.totalPages ?? 1
    }
    catch (value) {
      if (!signal.aborted) error.value = value instanceof Error ? value.message : 'Не удалось загрузить результаты'
    }
    finally {
      if (!signal.aborted) {
        pending.value = false
        loadingMore.value = false
      }
    }
  }

  const reset = (delay: boolean) => {
    cancel()
    items.value = []
    error.value = ''
    warning.value = ''
    nextCursor.value = null
    total.value = 0
    page.value = totalPages.value = 1
    loadingMore.value = false
    pending.value = canLoad()
    if (!pending.value) return
    if (delay) timer = setTimeout(() => void load(1), 300)
    else return load(1)
  }

  if (import.meta.client) {
    watch([term, ...(options.filters ?? []), ...(options.enabled ? [options.enabled] : [])], ([q], previous) => {
      reset(Boolean(q && previous?.length && previous[0] !== q))
    }, { immediate: true })
    onScopeDispose(cancel)
  }

  const loadMore = () => {
    if (hasMore.value && !pending.value && !loadingMore.value) return load(page.value + 1, true)
  }
  return {
    search, term, items, page, total, totalPages, hasMore, pending, loadingMore, error, warning,
    loadMore, refresh: () => reset(false), goToPage: (target: number) => load(target),
  }
}
