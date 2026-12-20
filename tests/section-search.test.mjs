import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { computed, nextTick, ref, shallowRef, watch } from 'vue'

function load(file, globals, modules = {}) {
  const source = readFileSync(new URL('../' + file, import.meta.url), 'utf8').replaceAll('import.meta.client', 'true')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const exports = {}
  const bindings = { ref, computed, ...globals }
  const resolve = name => {
    assert.ok(name in modules, 'Unexpected import ' + name)
    return modules[name]
  }
  new Function('exports', 'require', ...Object.keys(bindings), outputText)(exports, resolve, ...Object.values(bindings))
  return exports
}

function sectionSearch(request, options) {
  let timer
  let dispose
  const { useSectionSearch } = load('composables/useSectionSearch.ts', {
    watch, shallowRef,
    setTimeout: fn => (timer = fn),
    clearTimeout: handle => { if (timer === handle) timer = undefined },
    onScopeDispose: fn => { dispose = fn },
  })
  return {
    ...useSectionSearch(request, options),
    dispose: () => dispose(),
    async flush() {
      await nextTick()
      timer?.()
      await nextTick()
    },
  }
}

test('section search ignores a late second page, resets the cursor and debounces typing', async () => {
  const calls = []
  const delayed = Promise.withResolvers()
  const scope = ref('all')
  const state = sectionSearch(async request => {
    calls.push(request)
    if (request.cursor) return delayed.promise
    return { items: [{ id: request.q || scope.value }], nextCursor: 'more' }
  }, { filters: [scope] })
  await nextTick()
  const previous = state.loadMore()
  assert.equal(calls[1].cursor, 'more')
  assert.equal(calls[1].page, 2)
  state.search.value = 'х'
  await nextTick()
  assert.equal(calls[1].signal.aborted, true)
  assert.equal(state.loadingMore.value, false)
  state.search.value = '  храм  '
  await state.flush()
  assert.equal(calls.length, 3)
  assert.equal(calls[2].q, 'храм')
  assert.equal(calls[2].cursor, undefined)
  assert.equal(calls[2].page, 1)
  delayed.resolve({ items: [{ id: 'old' }], warning: 'old' })
  await previous
  assert.deepEqual(state.items.value, [{ id: 'храм' }])
  assert.equal(state.warning.value, '')
  scope.value = 'mine'
  await state.flush()
  assert.equal(calls[3].page, 1)
  assert.equal(calls[3].q, 'храм')
  state.dispose()
  assert.equal(calls[3].signal.aborted, true)
})

test('section search respects minimum length, signed-out scope, retry and deduplication', async () => {
  const enabled = ref(false)
  const calls = []
  const state = sectionSearch(async ({ page }) => {
    calls.push(page)
    if (calls.length === 1) throw new Error('Временно недоступно')
    if (page === 1) return { items: [{ id: '1' }], totalPages: 2, total: 2 }
    return { items: [{ id: '1' }, { id: '2' }], totalPages: 2, total: 2 }
  }, { enabled, minLength: 2 })
  state.search.value = 'текст'
  await state.flush()
  assert.equal(state.pending.value, false)
  enabled.value = true
  state.search.value = 'т'
  await state.flush()
  assert.deepEqual(calls, [])
  state.search.value = 'текст'
  await state.flush()
  assert.equal(state.error.value, 'Временно недоступно')
  await state.refresh()
  assert.equal(state.error.value, '')
  assert.equal(state.hasMore.value, true)
  await state.loadMore()
  assert.deepEqual(calls, [1, 1, 2])
  assert.deepEqual(state.items.value, [{ id: '1' }, { id: '2' }])
  assert.equal(state.total.value, 2)
  assert.equal(state.hasMore.value, false)
  enabled.value = false
  await state.flush()
  assert.equal(state.page.value, 1)
  assert.deepEqual(state.items.value, [])
  state.dispose()
})

test('broadcast choices fetch all compact prayer pages and search fetches only the requested page', async () => {
  const calls = []
  const { getPrayerChoices, searchPrayers } = load('shared/api/prayer-catalog.ts', {}, {
    './client': {
      apiRequest: async (url, { query, signal }) => {
        calls.push({ url, query })
        assert.ok(signal instanceof AbortSignal)
        return { data: [{ id: String(query.page) }], meta: { totalPages: 2, total: 101 } }
      },
    },
  })
  const { signal } = new AbortController()
  assert.deepEqual(await getPrayerChoices(signal), [{ id: '1' }, { id: '2' }])
  assert.equal((await searchPrayers('слово', 2, signal)).total, 101)
  assert.deepEqual(calls, [
    { url: '/api/v1/prayers/options', query: { page: 1, limit: 100 } },
    { url: '/api/v1/prayers/options', query: { page: 2, limit: 100 } },
    { url: '/api/v1/prayers/search', query: { q: 'слово', page: 2, limit: 20 } },
  ])
})

test('community search skips missing covers and preserves partial results and the next cursor', async () => {
  const calls = []
  const { searchCommunities } = load('shared/api/community.ts', {}, {
    './types': {},
    './client': {
      authHeaders: token => ({ token }),
      apiRequest: async (path, { query, headers }) => {
        calls.push(path)
        if (path.endsWith('/cover')) return { data: { url: 'cover.jpg' } }
        assert.equal(headers.token, 'member')
        assert.deepEqual(query, { q: 'храм', cursor: 'before', limit: 24 })
        return {
          data: [{ id: '1', hasCover: false }, { id: '2', hasCover: true }],
          meta: { founderSearchUnavailable: true, nextCursor: 'after' },
        }
      },
    },
  })
  const result = await searchCommunities(true, 'храм', 'before', 'member', new AbortController().signal)
  assert.deepEqual(calls, ['/v1/groups/my', '/v1/groups/2/cover'])
  assert.equal(result.items[1].coverUrl, 'cover.jpg')
  assert.equal(result.nextCursor, 'after')
  assert.match(result.warning, /основателям/)
})

test('a tag alone searches the prayer book and the minimum length still applies to text', async () => {
  const calls = []
  const tag = ref(0)
  const state = sectionSearch(async ({ q, page }) => {
    calls.push([q, page, tag.value])
    return { items: [{ id: '1' }], totalPages: 2 }
  }, { filters: [tag], minLength: 2, allowEmpty: () => Boolean(tag.value) })
  await state.flush()
  assert.deepEqual(calls, [])
  tag.value = 8
  await state.flush()
  await state.loadMore()
  state.search.value = 'м'
  await state.flush()
  assert.deepEqual(state.items.value, [])
  state.search.value = 'мир'
  await state.flush()
  tag.value = 9
  await state.flush()
  assert.deepEqual(calls, [['', 1, 8], ['', 2, 8], ['мир', 1, 8], ['мир', 1, 9]])
  state.dispose()
})

test('the same request carries a tag together with text, category and pagination', async () => {
  const queries = []
  const modules = {
    './types': {},
    './client': {
      authHeaders: () => ({}),
      apiRequest: async (url, { query }) => { queries.push([url, query]); return { data: [] } },
    },
  }
  const { signal } = new AbortController()
  const { searchCommunities } = load('shared/api/community.ts', {}, modules)
  const { searchPrayers } = load('shared/api/prayer-catalog.ts', {}, modules)
  const { listLibraryBooks } = load('shared/api/library.ts', {}, modules)
  await searchCommunities(false, 'храм', 'more', null, signal, 3)
  await searchPrayers('', 2, signal, 3)
  await searchPrayers('отче', 1, signal, 3)
  await listLibraryBooks('мир', 2, 12, 'history', signal, 3)
  assert.deepEqual(queries, [
    ['/v1/groups', { q: 'храм', cursor: 'more', tagId: 3, limit: 24 }],
    ['/api/v1/prayers/search', { tagId: 3, page: 2, limit: 20 }],
    ['/api/v1/prayers/search', { q: 'отче', tagId: 3, page: 1, limit: 20 }],
    ['/api/v1/library/books', { q: 'мир', tagId: 3, category: 'history', page: 2, limit: 12, sort: 'publishedAt', order: 'desc' }],
  ])
})

test('broadcast requests retain the selected prayer and resolve its actual category', () => {
  const page = readFileSync(new URL('../pages/broadcasts.vue', import.meta.url), 'utf8')
  const code = page.slice(page.indexOf('const openPrayerRequest ='), page.indexOf('const updateFilters ='))
  const prayer = { id: '2', categoryId: '4', name: 'О семье' }
  const category = { id: '4', slug: 'family' }
  const filter = ref('2')
  const calls = []
  const request = new Function(
    'prayers', 'categories', 'catalogPrayerFilterId', 'openGeneralRequest', 'requestPrayerText',
    code + '\nreturn openPrayerRequest',
  )({ data: ref([prayer]) }, { data: ref([{ id: '1' }, category]) }, filter, () => calls.push('general'), (...args) => calls.push(args))
  request()
  filter.value = ''
  request()
  assert.deepEqual(calls, [[prayer, category], 'general'])
})
