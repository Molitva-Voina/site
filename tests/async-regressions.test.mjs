import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { computed, nextTick, reactive, readonly, ref, shallowRef, watch } from 'vue'

// Run the actual client and Vue setup with controllable Nuxt and transport dependencies.
function load(file, globals, modules = {}, expose = '', server = false) {
  let source = readFileSync(new URL('../' + file, import.meta.url), 'utf8')
  if (file.endsWith('.vue')) source = source.split(/<script setup lang="ts"(?: generic="[^"]*")?>/)[1].split('</script>')[0]
  source = source.replaceAll('import.meta.client', String(!server)).replaceAll('import.meta.server', String(server)).replaceAll('import.meta.dev', 'false')
  const { outputText } = ts.transpileModule(source + (expose ? '\nexport { ' + expose + ' }' : ''), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const exports = {}
  const bindings = { ref, readonly, computed, reactive, nextTick, ...globals }
  const resolve = name => {
    assert.ok(name in modules, 'Unexpected import ' + name)
    return modules[name]
  }
  new Function('exports', 'require', ...Object.keys(bindings), outputText)(exports, resolve, ...Object.values(bindings))
  return exports
}

test('Nuxt proxy forwards three client routes with their queries and leaves unrelated paths alone', async () => {
  const calls = []
  const { default: handler } = load('server/middleware/api-proxy.ts', {
    defineEventHandler: fn => fn,
    getRequestURL: path => new URL(path, 'http://site.test'),
    useRuntimeConfig: () => ({ apiBase: 'http://api.test/', proxyOrigin: 'http://site.test' }),
    proxyRequest: (_, url) => calls.push(url),
  })
  const routes = ['/v1/group-invitations/accept', '/api/v1/contact-channels', '/api/v1/dioceses?limit=1']
  for (const route of [...routes, '/v1/group-invitations/other', '/api/v1/dioceses-extra']) await handler(route)
  assert.deepEqual(calls, routes.map(route => 'http://api.test' + route))
})

const conversation = id => ({ id, members: [] })
const item = (id, body) => ({ id, body })
function messenger(overrides = {}) {
  let unmount
  const read = []
  const instance = load('pages/messenger.vue', {
    useAuth: () => ({ accessToken: ref('token'), user: ref({ id: '1' }) }),
    useRoute: () => ({}), useRouter: () => ({ replace: async () => {} }),
    useSeoMeta: () => {}, onMounted: () => {}, onBeforeUnmount: fn => { unmount = fn },
    document: { hidden: false },
  }, {
    '~/shared/api/messenger': {
      getDirectConversation: async (_, id) => conversation(id),
      markDirectConversationRead: async (_, id) => read.push(id),
      ...overrides,
      listDirectMessages: async (...args) => {
        const result = await (overrides.listDirectMessages?.(...args) ?? [item('1', args[1])])
        return Array.isArray(result) ? { items: result, nextCursor: null } : result
      },
    },
  }, 'selected, messages, message, errorMessage, selectConversation, poll, submit, olderMessages')
  return { ...instance, read, unmount, open: id => instance.selectConversation(conversation(id), false) }
}

test('late polling responses cannot cross A → B or A → B → A', async () => {
  for (const reopen of [false, true]) {
    const gate = Promise.withResolvers()
    const chat = messenger({ listDirectMessages: async (_, id, after) => after ? gate.promise : [item('1', id)] })
    await chat.open('A')
    const pending = chat.poll()
    await chat.open('B')
    if (reopen) await chat.open('A')
    gate.resolve([item('2', 'old response')])
    await pending
    assert.deepEqual(chat.messages.value.map(row => row.body), [reopen ? 'A' : 'B'])
    assert.deepEqual(chat.read, reopen ? ['A', 'B', 'A'] : ['A', 'B'])
  }
})

test('late send, delayed selection and unmount keep the active conversation isolated', async () => {
  const outgoing = Promise.withResolvers()
  const opening = Promise.withResolvers()
  const chat = messenger({
    sendDirectMessage: async () => outgoing.promise,
    getDirectConversation: async (_, id) => id === 'C' ? opening.promise : conversation(id),
  })
  await chat.open('A')
  chat.message.value = 'first'
  const submit = chat.submit()
  const open = chat.open('C')
  await chat.open('B')
  chat.message.value = 'second'
  outgoing.resolve(item('2', 'first'))
  await submit
  assert.equal(chat.message.value, 'second')
  assert.deepEqual(chat.messages.value.map(row => row.body), ['B'])
  chat.unmount()
  opening.resolve(conversation('C'))
  await open
  assert.equal(chat.selected.value.id, 'B')
  assert.deepEqual(chat.read, ['A', 'B'])
})

test('messages preserve the full precision of decimal IDs', async () => {
  const chat = messenger({ listDirectMessages: async () => [item('9007199254740993', 'later'), item('9007199254740992', 'first')] })
  await chat.open('A')
  assert.equal(chat.messages.value[0].body, 'first')
})

test('concurrent 401s share one refresh and a failed profile cannot await its own recovery', { timeout: 3000 }, async () => {
  let prompts = 0
  let refreshes = 0
  let failure = 401
  let failurePath = '/api/v1/me'
  const types = load('shared/api/types.ts', {})
  const fetch = async (path, { headers }) => {
    if (path === '/api/v1/auth/login') return { data: { accessToken: 'login-token' } }
    if (path === '/api/v1/auth/refresh') {
      refreshes++
      await new Promise(resolve => setImmediate(resolve))
      return { data: { accessToken: 'fresh' } }
    }
    if (headers.get('authorization') === 'Bearer old') throw { status: 401 }
    if (path === failurePath && failure) throw { status: failure }
    return { data: { id: '1', emailVerified: true } }
  }
  const client = load('shared/api/client.ts', { useRuntimeConfig: () => ({ public: {} }) }, { './types': types, ofetch: { $fetch: fetch } })
  const auth = load('shared/api/auth.ts', { navigator: { locks: { request: (_, callback) => callback() } } }, { './client': client })
  const { useAuth } = load('composables/useAuth.ts', {
    useState: (_, init) => ref(init()), useAuthRequired: () => ({ requireAuth() { prompts++ } }), useRateLimitNotice: () => ({}),
    sessionStorage: { setItem() {}, removeItem() {} },
  }, { '~/shared/api/auth': auth, '~/shared/api/client': client, '~/shared/api/types': types })
  const state = useAuth()
  const request = () => client.apiRequest('/api/v1/test', { headers: client.authHeaders('old') })
  const result = await Promise.allSettled(Array.from({ length: 10 }, request))
  assert.ok(result.every(x => x.reason?.status === 401))
  assert.equal(refreshes, 1)
  assert.equal(prompts, 1)
  assert.equal(state.accessToken.value, null)
  failure = 0
  assert.equal((await request()).data.id, '1')
  assert.equal(refreshes, 2)
  assert.equal(prompts, 1)
  failure = 503
  await assert.rejects(request(), { status: 503 })
  assert.equal(state.accessToken.value, 'fresh')
  failure = 401
  failurePath = '/api/v1/auth/registration-status'
  const attempts = await Promise.allSettled(Array.from({ length: 10 }, request))
  assert.ok(attempts.every(x => x.reason?.status === 401))
  assert.equal(refreshes, 4)
  assert.equal(prompts, 2)
  assert.equal(state.accessToken.value, null)
  failure = 0
  await state.login('user@example.test', 'test')
  assert.equal(state.accessToken.value, 'login-token')
  assert.equal(state.user.value.id, '1')
  assert.equal(refreshes, 4)
})

test('approval client passes the next page cursor and preserves the response metadata', async () => {
  const { listPrayerApprovals } = load('shared/api/workspace.ts', {}, { './client': {
    authHeaders: () => ({}),
    apiRequest: async (_, { query }) => ({ data: [query.cursor], meta: { nextCursor: 'third' } }),
  } })
  assert.deepEqual(await listPrayerApprovals('token', 'pending', 'global', 'second'), { items: ['second'], nextCursor: 'third' })
})

test('approval pagination survives a decision and discards late results after a filter change', async () => {
  const route = reactive({ query: { type: '1', scope: 'community' } })
  const late = Promise.withResolvers()
  const row = id => ({ session: { id } })
  const calls = []
  const page = load('pages/prayer-approvals.vue', {
    useAuth: () => ({ accessToken: ref('token') }),
    useProductAccess: () => ({ canReviewPrayerSessions: ref(true), isAdministrator: ref(false) }),
    useRoute: () => route, useRouter: () => ({}), watch: () => {}, useSeoMeta: () => {},
  }, {
    '~/shared/api/workspace': {
      decidePrayerApproval: async () => {},
      listPrayerApprovals: async (_, status, scope, cursor) => {
        calls.push([status, scope, cursor])
        if (scope === 'global') return { items: [row('4')], nextCursor: null }
        if (cursor === 'third') return late.promise
        return cursor ? { items: [row('2')], nextCursor: 'third' } : { items: [row('1')], nextCursor: 'second' }
      },
    },
  }, 'approvals, nextCursor, load, decide')
  await page.load()
  await page.decide(row('1'), true)
  assert.equal(page.approvals.value.length, 0)
  await page.load(true)
  assert.equal(page.approvals.value[0].session.id, '2')
  const old = page.load(true)
  route.query.scope = 'global'
  await page.load()
  late.resolve({ items: [row('3')], nextCursor: 'obsolete' })
  await old
  assert.deepEqual(page.approvals.value.map(item => item.session.id), ['4'])
  assert.equal(page.nextCursor.value, null)
  assert.deepEqual(calls, [
    ['pending', 'community', undefined], ['pending', 'community', 'second'],
    ['pending', 'community', 'third'], ['pending', 'global', undefined],
  ])
})

test('a failed send on an old opening cannot overwrite a new draft or show a stale error', async () => {
  const request = Promise.withResolvers()
  const chat = messenger({ sendDirectMessage: async () => request.promise })
  await chat.open('A')
  chat.message.value = 'first'
  const pending = chat.submit()
  await chat.open('B')
  chat.message.value = 'second'
  await chat.open('A')
  chat.message.value = 'new draft'
  request.reject(Error('old failure'))
  await pending
  assert.equal(chat.message.value, 'new draft')
  assert.equal(chat.errorMessage.value, '')
  await chat.open('B')
  assert.equal(chat.message.value, 'second')
})

test('server requests do not share throttling or session handlers, login errors stay local', async () => {
  const types = load('shared/api/types.ts', {})
  let prompts = 0
  let status = 429
  const fetch = async () => {
    if (status) throw { status, data: { error: { code: 'PUBLIC_READ_RATE_LIMIT_EXCEEDED' } } }
    return { data: 1 }
  }
  for (const server of [true, false]) {
    const client = load('shared/api/client.ts', { useRuntimeConfig: () => ({ public: {} }) },
      { './types': types, ofetch: { $fetch: fetch } }, '', server)
    client.configureAuthRequired(() => prompts++)
    status = 429
    await assert.rejects(client.apiRequest('/api/v1/sessions'), { status: 429 })
    status = 0
    assert.equal((await client.apiRequest(server ? '/api/v1/sessions' : '/api/v1/pages')).data, 1)
    status = 401
    await assert.rejects(client.apiRequest(server ? '/api/v1/me' : '/api/v1/auth/login'), { status: 401 })
    assert.equal(prompts, 0)
  }
})

test('guest and blocked storage both complete bootstrap', async () => {
  for (const blocked of [true, false]) {
    const state = load('composables/useAuth.ts', {
      useState: (_, init) => ref(init()), useAuthRequired: () => ({}), useRateLimitNotice: () => ({}),
      sessionStorage: { getItem() { if (blocked) throw Error(); return '1' }, removeItem() { throw Error() } },
    }, {
      '~/shared/api/auth': { refreshRequest: async () => ({ accessToken: 'refreshed' }),
        currentUserRequest: async () => ({ id: '1' }), registrationStatusRequest: async () => ({}) },
      '~/shared/api/client': { configureAuthRecovery() {}, configureAuthRequired() {}, configureRateLimitNotice() {} },
      '~/shared/api/types': load('shared/api/types.ts', {}),
    }).useAuth()
    await state.bootstrap()
    assert.equal(state.bootstrapPending.value, false)
    assert.equal(state.bootstrapped.value, true)
    assert.equal(state.accessToken.value, blocked ? 'refreshed' : null)
  }
})

test('tabs serialize refresh while calls from one tab share a rotation', async () => {
  let tail = Promise.resolve()
  const navigator = { locks: { request: (_, callback) => (tail = tail.then(callback)) } }
  let cookie = 0
  const apiRequest = async () => {
    const sent = cookie
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(cookie, sent)
    return { data: { accessToken: String(++cookie) } }
  }
  const tab = () => load('shared/api/auth.ts', { navigator }, { './client': { apiRequest } })
  const a = tab()
  await Promise.all([a.refreshRequest(), tab().refreshRequest(), a.refreshRequest()])
  assert.equal(cookie, 2)
})

test('unmount closes a late connection with the original credentials and stops negotiation', { timeout: 3000 }, async () => {
  for (const token of ['user', null]) {
    for (const earlyClose of [false, true]) {
      const props = { sessionId: 'original', accessToken: token }
      const gate = Promise.withResolvers()
      const creating = Promise.withResolvers()
      const closed = []
      const timers = new Set()
      let unmount
      const create = () => { creating.resolve(); return gate.promise }
      const close = async (...args) => closed.push(args)
      const player = load('components/app/PrayerBroadcastPlayer.vue', {
        defineProps: () => props, defineEmits: () => () => {}, onMounted() {}, watch() {}, defineExpose() {},
        MediaStream: class {}, onBeforeUnmount: f => { unmount = f },
        setInterval: f => { timers.add(f); return f }, clearInterval: f => timers.delete(f),
        WebSocket: class { constructor() { queueMicrotask(() => this.onclose?.()) } close() {} },
      }, { '~/shared/api/prayer': {
        joinPrayerSession: async () => {}, issueGuestPrayerAccess: async () => ({ guestToken: 'guest' }),
        createPrayerConnection: create, createGuestPrayerConnection: create,
        closePrayerConnection: close, closeGuestPrayerConnection: close,
        getGuestPrayerMediaAccess: async () => ({}), getPrayerMediaAccess: async () => ({}),
      } }, 'connect')
      const pending = player.connect()
      await creating.promise
      if (!earlyClose) {
        unmount()
        props.sessionId = 'new'
        props.accessToken = null
      }
      gate.resolve({ connectionId: 'late', heartbeatIntervalSeconds: 5 })
      await pending
      assert.equal(timers.size, 0)
      assert.deepEqual(closed, [token ? [token, 'original', 'late'] : ['original', 'late', 'guest']])
    }
  }
})

test('history and forward polling use different positions', async () => {
  const chat = messenger({ listDirectMessages: async (_, id, after, signal, cursor) =>
    after ? { items: [item('3', after)] } : cursor ? { items: [item('1', cursor)] } : { items: [item('2', id)], nextCursor: 'prev' } })
  await chat.open('A')
  await chat.olderMessages()
  await chat.poll()
  assert.deepEqual(chat.messages.value.map(x => x.body), ['prev', 'A', '2'])
})

test('catalog summary distinguishes replay, rejected rows and progress', async () => {
  const example = JSON.parse(readFileSync(new URL('./catalog-example.json', import.meta.url), 'utf8'))
  const data = { ...example.summary, processed: 3, replay: true,
    report: example.actions.map((action, index) => ({ index, action })) }
  const api = load('shared/api/content-admin.ts', {}, { './client': {
    authHeaders: () => ({}), apiRequest: async () => ({ data }),
  } })
  const result = await api.importAdminPrayers('token', { planVersion: 1, groups: [], rootCategoryId: '7', prayers: example.items })
  assert.match(api.importSummary(result), /Ранее выполненный импорт.*Создано молитв 1, обновлено 0, пропущено 1, отклонено 1/)
  assert.equal(result.report.find(row => row.action === 'rejected').index + 1, 3)
  assert.match(api.importSummary({ ...result, replay: false, partial: true, processed: 2 }), /Сохранено строк 2 из 3/)
})

test('live audience includes guests and members outside the first page without double counting', () => {
  const { liveParticipantCount } = load('shared/api/prayer.ts', {}, { './client': {} })
  assert.equal(liveParticipantCount({ onlineCount: 158, guestOnlineCount: 8 }, 100), 158)
  assert.equal(liveParticipantCount({ onlineCount: 0, guestOnlineCount: 0 }, 3), 0)
  assert.equal(liveParticipantCount({ guestOnlineCount: 8 }, 3), 11)
})

test('unavailable browser coordination does not send an unprotected rotation or latch a failure', async () => {
  let sends = 0
  const navigator = {}
  const auth = load('shared/api/auth.ts', { navigator, indexedDB: undefined }, {
    './client': { apiRequest: async () => { sends++; return { data: { accessToken: 'ok' } } } },
  })
  await assert.rejects(auth.refreshRequest(), /между вкладками/)
  assert.equal(sends, 0)
  navigator.locks = { request: (_, callback) => callback() }
  assert.equal((await auth.refreshRequest()).accessToken, 'ok')
})

test('access denial or heartbeat expiry stops media and never schedules a reconnect', async () => {
  for (const token of ['user', null]) {
    for (const reason of [403, 409, 'ttl']) {
      const timers = new Set()
      const access = Promise.withResolvers()
      const opening = Promise.withResolvers()
      const beat = Promise.withResolvers()
      let ticks = 0
      let sockets = 0
      let pulse, expiry
      const create = async () => ({ connectionId: 'id', heartbeatIntervalSeconds: 5, presenceTtlSeconds: 30 })
      const media = () => { opening.resolve(); return access.promise }
      const ping = () => { ticks++; return beat.promise }
      const player = load('components/app/PrayerBroadcastPlayer.vue', {
        defineProps: () => ({ sessionId: 's', accessToken: token }), defineEmits: () => () => {},
        onMounted() {}, watch() {}, defineExpose() {}, onBeforeUnmount() {}, MediaStream: class {},
        setInterval: f => { pulse = f; timers.add(f); return f }, clearInterval: f => timers.delete(f),
        setTimeout: f => { expiry = f; timers.add(f); return f }, clearTimeout: f => timers.delete(f),
        WebSocket: class { constructor() { sockets++ } },
      }, { '~/shared/api/prayer': {
        joinPrayerSession: async () => {}, issueGuestPrayerAccess: async () => ({ guestToken: 'guest' }),
        createPrayerConnection: create, createGuestPrayerConnection: create,
        heartbeatPrayerConnection: ping, heartbeatGuestPrayerConnection: ping,
        getGuestPrayerMediaAccess: media, getPrayerMediaAccess: media,
      } }, 'connect, status')
      const pending = player.connect()
      await opening.promise
      pulse()
      pulse()
      assert.equal(ticks, 1)
      if (reason === 'ttl') expiry()
      beat.reject({ status: reason })
      await new Promise(resolve => setImmediate(resolve))
      access.resolve({})
      await pending
      assert.equal(player.status.value, 'error')
      assert.equal(sockets, 0)
      assert.equal(timers.size, 0)
    }
  }
})

test('changing import file discards late parses, row choices and errors, and submit runs once', async () => {
  const submitted = []
  const parsed = Promise.withResolvers()
  const response = Promise.withResolvers()
  const { usePrayerImport } = load('composables/usePrayerImport.ts', {
    useAuth: () => ({ accessToken: ref('token') }), onBeforeUnmount() {},
  }, {
    '~/shared/api/content-admin': {
      importAdminPrayers: (...args) => { submitted.push(args); return response.promise },
      importSummary: () => 'saved',
    },
    '~/shared/docx/prayer-import': { parsePrayerCatalogDocx: () => parsed.promise },
    '~/shared/import/json-content': { parsePrayerCatalogJson: JSON.parse },
  })
  const loaded = []
  const wizard = usePrayerImport(ref({ id: 'group' }), async id => { loaded.push(id) }, () => {})
  const choose = file => {
    const target = { files: [file], value: file.name }
    const job = wizard.chooseImportFile({ target })
    assert.equal(target.value, '')
    return job
  }
  const first = choose({ name: 'first.docx', arrayBuffer: async () => new ArrayBuffer(4) })
  await nextTick()
  const json = { name: 'second.json', text: async () => JSON.stringify({
    prayers: [], categories: [{ name: 'Second', categories: [], prayers: [{ name: 'New', body: 'Text', bodyHtml: '' }] }],
  }) }
  await choose(json)
  wizard.importCategoryDestinations.value[0] = 'other'
  wizard.importRejections.value = [{ index: 1, action: 'rejected' }]
  await choose(json)
  parsed.reject(new Error('old parse'))
  await first
  assert.deepEqual(wizard.importCategoryDestinations.value, { 0: 'group' })
  assert.deepEqual(wizard.importRejections.value, [])
  assert.equal(wizard.importError.value, '')
  const job = wizard.importPrayers()
  await wizard.importPrayers()
  assert.equal(submitted.length, 1)
  assert.equal(submitted[0][1].groups[0].name, 'Second')
  wizard.closeImport()
  assert.equal(submitted[0][2].aborted, true)
  await choose(json)
  response.resolve({ report: [{ index: 1, action: 'rejected' }] })
  await job
  assert.equal(wizard.importItemCount.value, 1)
  assert.deepEqual(loaded, [])
  assert.deepEqual(wizard.importRejections.value, [])
  await wizard.importPrayers()
  await wizard.importPrayers()
  assert.equal(submitted.length, 2)
  assert.deepEqual(loaded, ['group'])
})

test('library retries only failed files and discards uploads from an abandoned book', async () => {
  const late = Promise.withResolvers()
  const calls = []
  const { useLibraryUpload } = load('composables/useLibraryUpload.ts', { shallowRef, onBeforeUnmount() {} }, {
    '~/shared/api/library': { uploadLibraryAsset: async (_, file, kind, signal) => {
      calls.push({ kind, signal })
      if (calls.length === 2) throw new Error('cover failed')
      if (file.name === 'old') return late.promise
      return { id: file.name }
    } },
  })
  const editor = useLibraryUpload()
  const cards = []
  const save = () => editor.saveWithFiles('token', { documentAssetId: '', coverAssetId: null }, async files => { cards.push(files) })
  editor.documentFile.value = { name: 'book' }
  editor.coverFile.value = { name: 'cover' }
  await assert.rejects(save(), /cover failed/)
  assert.equal(editor.documentFile.value.name, 'book')
  assert.equal(editor.coverFile.value.name, 'cover')
  assert.equal(editor.saving.value, false)
  assert.deepEqual(cards, [])
  await save()
  assert.deepEqual(calls.map(c => c.kind), ['BOOK_DOCUMENT', 'BOOK_COVER', 'BOOK_COVER'])
  editor.resetFiles()
  editor.documentFile.value = { name: 'old' }
  const stale = save()
  editor.resetFiles()
  assert.equal(calls.at(-1).signal.aborted, true)
  editor.documentFile.value = { name: 'new' }
  await save()
  late.resolve({ id: 'late' })
  assert.equal(await stale, false)
  assert.deepEqual(cards, [
    { documentAssetId: 'book', coverAssetId: 'cover' },
    { documentAssetId: 'new', coverAssetId: null },
  ])
})

test('landing save and publish keep subsequent changes to the same entry in another editor instance', async () => {
  const states = new Map()
  const useState = (name, initial) => {
    if (!states.has(name)) states.set(name, ref(initial()))
    return states.get(name)
  }
  const draft = { id: '1', status: 'DRAFT', checksum: 'draft' }
  const request = Promise.withResolvers()
  const publish = Promise.withResolvers()
  const { useLandingEditor } = load('composables/useLandingEditor.ts', {
    useRoute: () => ({ query: { edit: '1' } }), useRequestURL: () => ({}), useState,
    useAuth: () => ({ accessToken: ref('token') }), useProductAccess: () => ({ canManageLanding: ref(true) }),
  }, {
    '~/shared/api/cms': {
      ensureAdminLandingPage: async () => ({ id: 'page' }),
      getLandingEditor: async () => ({ draftRevision: draft }),
      saveLandingDraft: async (_, rev, document) => { await request.promise; return { ...rev, document } },
      submitLandingRevision: async () => ({ id: '1', status: 'IN_REVIEW' }),
      publishLandingRevision: () => publish.promise,
    },
    '~/shared/api/types': {}, '~/shared/landing/editor-content.mjs': {},
  })
  const toolbar = useLandingEditor()
  const inline = useLandingEditor()
  await toolbar.bootstrap()
  const edit = value => {
    inline.setEntries({ title: { kind: 'text', value } })
    inline.markChanged('title')
  }
  edit('first')
  const saving = toolbar.save()
  edit('second')
  await assert.rejects(inline.save(), /Дождитесь/)
  request.resolve()
  await saving
  assert.equal(toolbar.entries.value.title.value, 'second')
  assert.equal(toolbar.pendingChanges.value, 1)
  const publishing = toolbar.publish()
  edit('third')
  publish.resolve({ ...draft, status: 'PUBLISHED', checksum: 'published', document: { schemaVersion: 1, entries: {} } })
  assert.equal((await publishing).unchanged, false)
  assert.equal(toolbar.entries.value.title.value, 'third')
  assert.equal(inline.hasDraftChanges.value, true)
  assert.equal(inline.pendingChanges.value, 1)
  await inline.save()
  assert.equal(toolbar.entries.value.title.value, 'third')
  assert.equal(toolbar.pendingChanges.value, 0)
})

test('switching groups dismisses local dialogs and the next schedule uses the new group', () => {
  const props = reactive({ community: { id: '1' }, canPost: true })
  const schedule = load('shared/community-schedule.ts', {})
  const setup = { shallowRef, watch, defineProps: () => props, defineEmits: () => () => {}, onBeforeUnmount() {} }
  const view = load('components/app/CommunityView.vue', {
    ...setup, withDefaults: value => value, useAuthRequired: () => ({}),
  }, { '~/shared/api/community': {}, '~/shared/community-schedule': schedule }, 'editor, openPostEditor')
  view.openPostEditor()
  assert.equal(view.editor.value.kind, 'post')
  props.community = { id: '2', allowComments: false }
  assert.equal(view.editor.value, null)
  for (const kind of ['settings', 'schedule']) {
    view.editor.value = { kind }
    props.community.id += '1'
    assert.equal(view.editor.value, null)
  }
  props.community.scheduleWindows = [{ id: 'new', weekday: 3, startMinute: 600, endMinute: 660 }]
  const dialog = load('components/app/CommunityScheduleDialog.vue', {
    ...setup, onMounted: callback => callback(),
  }, { '~/shared/community-schedule': schedule }, 'scheduleForm')
  assert.equal(dialog.scheduleForm.windows[0].key, 'new')
  assert.equal(dialog.scheduleForm.windows[0].start, '10:00')
})

test('bulk move stops after unmount even if a pending update resolves successfully', async () => {
  const started = Promise.withResolvers()
  const pending = Promise.withResolvers()
  const moved = []
  let unmount
  const { usePrayerBulkMove } = load('composables/usePrayerBulkMove.ts', {
    useAuth: () => ({ accessToken: ref('token') }), onBeforeUnmount: fn => { unmount = fn },
  }, {
    '~/shared/api/content-admin': {
      listAdminPrayers: async () => ({ items: [] }),
      updateAdminPrayer: async (_, id, data, signal) => {
        moved.push([id, data.categoryId])
        started.resolve(signal)
        await pending.promise
      },
    },
  })
  const selectedPrayerIds = ref(['one', 'two'])
  const action = usePrayerBulkMove({
    selectedCategoryId: ref('source'), selectedPrayerIds,
    selectedPrayers: ref(selectedPrayerIds.value.map(id => ({ id, name: id, bodyHtml: 'body' }))),
    bulkPending: ref(false), actionPendingId: ref(''), loadCategories: assert.fail, showMessage: assert.fail,
  })
  action.bulkMoveDestinationId.value = 'destination'
  const job = action.moveSelectedPrayers()
  const signal = await started.promise
  unmount()
  pending.resolve()
  await job
  assert.equal(signal.aborted, true)
  assert.deepEqual(moved, [['one', 'destination']])
  assert.deepEqual(selectedPrayerIds.value, ['one', 'two'])
})

test('opening, navigating and dismissing a prayer list never commit an option', async () => {
  const options = [{ value: 'a', label: 'Первая' }, { value: 'b', label: 'Вторая' }]
  const props = reactive({ options, modelValue: '', disabled: false })
  const updates = []
  const picker = load('components/app/AppSelect.vue', {
    watch, useId: () => 'picker', defineExpose() {}, defineProps: () => props,
    defineEmits: () => (event, value) => { if (event === 'update:modelValue') updates.push([event, value]) },
  }, {}, 'open, show, close, choose, onKeydown')
  const press = (key, repeat = false) => picker.onKeydown({ key, repeat, preventDefault() {}, stopPropagation() {} })

  picker.show()
  await nextTick()
  assert.equal(picker.open.value, true)
  picker.close()
  props.modelValue = 'a'
  picker.show()
  press('ArrowDown')
  press('Escape')
  assert.equal(picker.open.value, false)
  picker.choose(1)
  assert.deepEqual(updates, [])

  press('Enter')
  press('Enter', true)
  press('ArrowDown')
  assert.deepEqual(updates, [])
  press('Enter')
  assert.deepEqual(updates, [['update:modelValue', 'b']])
  picker.show()
  picker.choose(0)
  assert.deepEqual(updates.at(-1), ['update:modelValue', 'a'])
  assert.equal(picker.open.value, false)
})

test('browsing another schedule category keeps the existing prayer until explicit selection', async () => {
  const original = { id: 'existing', name: 'Сохранённая' }
  const prayer = ref(original)
  const slow = Promise.withResolvers()
  const page = id => [{ id, name: id }]
  let firstSignal
  const picker = load('components/app/SchedulePrayerPicker.vue', {
    defineModel: () => prayer, onBeforeUnmount() {},
  }, {
    '~/shared/prayer-categories': load('shared/prayer-categories.ts', {}),
    '~/shared/api/prayer-catalog': {
      getPrayerCategories: async () => ['slow', 'fast'].map(slug => ({ slug, prayersCount: 1 })),
      getPrayersByCategory: async (slug, signal) => {
        if (slug !== 'slow') return page('new')
        firstSignal = signal
        return slow.promise
      },
    },
  }, 'open, choosing, loadCategory, select, choices')
  await picker.open()
  const first = picker.loadCategory('slow')
  await picker.loadCategory('fast')
  assert.equal(firstSignal.aborted, true)
  slow.resolve(page('stale'))
  await first
  assert.deepEqual(picker.choices.value.map(item => item.id), ['new'])
  picker.select('stale')
  assert.deepEqual(prayer.value, original)
  assert.equal(picker.choosing.value, true)
  picker.select('new')
  assert.equal(prayer.value.id, 'new')
  assert.equal(picker.choosing.value, false)
})

const { prayerCategoryOptions } = load('shared/prayer-categories.ts', {})
const catalogCategory = (id, parentId, prayersCount, sortOrder = 0) => ({
  id, parentId, prayersCount, sortOrder, slug: 'slug-' + id, name: 'Раздел ' + id,
})

test('category choices use the same flat value and label pairs as prayer choices', () => {
  const options = prayerCategoryOptions([
    catalogCategory('a', 'parent', 2, 20),
    catalogCategory('b', 'parent', 1, 10),
    catalogCategory('empty', 'parent', 0),
    catalogCategory('parent', 'root', 4),
    catalogCategory('root', null, 0),
    catalogCategory('standalone', null, 5, 10),
  ])
  assert.deepEqual(options, ['parent', 'b', 'a', 'standalone'].map(id => ({
    value: 'slug-' + id, label: 'Раздел ' + id,
  })))
})

test('a nested category can be selected in one click and reopened without changing it', () => {
  const options = prayerCategoryOptions([
    catalogCategory('child', 'group', 3),
    catalogCategory('group', null, 0),
    catalogCategory('sibling', null, 2, 1),
  ])
  const props = reactive({ options, modelValue: '' })
  const updates = []
  const picker = load('components/app/AppSelect.vue', {
    watch, useId: () => 'category', defineExpose() {}, defineProps: () => props,
    defineEmits: () => (event, slug) => { if (event === 'update:modelValue') { props.modelValue = slug; updates.push(slug) } },
  }, {}, 'open, show, choose, close, selected, active')
  picker.show()
  assert.equal(picker.selected.value, -1)
  assert.deepEqual(updates, [])
  picker.choose(0)
  assert.equal(picker.open.value, false)
  assert.deepEqual(updates, ['slug-child'])
  picker.show()
  assert.equal(picker.active.value, 0)
  picker.close()
  assert.deepEqual(updates, ['slug-child'])
})

test('the shared select skips disabled rows and distinguishes a numeric zero from an empty choice', async () => {
  const props = reactive({
    modelValue: '', disabled: false,
    options: [
      { value: '', label: 'Без группы' },
      { value: 1, label: 'Заголовок', disabled: true },
      { value: 0, label: 'Выключен' },
    ],
  })
  const updates = []
  const picker = load('components/app/AppSelect.vue', {
    watch, useId: () => 'levels', defineExpose() {}, defineProps: () => props,
    defineEmits: () => (event, value) => {
      updates.push([event, value])
      if (event === 'update:modelValue') props.modelValue = value
    },
  }, {}, 'open, show, choose, onKeydown, active, selected')
  const press = key => picker.onKeydown({ key, preventDefault() {}, stopPropagation() {} })
  picker.show()
  assert.equal(picker.selected.value, 0)
  picker.choose(1)
  assert.deepEqual(updates, [])
  press('ArrowDown')
  assert.equal(picker.active.value, 2)
  press('ArrowUp')
  assert.equal(picker.active.value, 0)
  press('В')
  press('ы')
  assert.equal(picker.active.value, 2)
  assert.deepEqual(updates, [])
  press('Enter')
  assert.deepEqual(updates, [['update:modelValue', 0], ['change', 0]])
  assert.equal(picker.selected.value, 2)
  picker.show()
  picker.choose(2)
  assert.equal(updates.filter(([event]) => event === 'change').length, 1)
  picker.show()
  props.disabled = true
  picker.choose(0)
  await nextTick()
  assert.equal(picker.open.value, false)
  assert.equal(props.modelValue, 0)
  props.disabled = false
  picker.show()
  picker.choose(0)
  assert.equal(props.modelValue, '')
})

test('all pages of a prayer category are available in order, and cancelled loads stop between pages', async () => {
  const pages = []
  const { getPrayersByCategory } = load('shared/api/prayer-catalog.ts', {}, {
    './client': {
      apiRequest: async (path, { query }) => {
        assert.equal(path, '/api/v1/prayer-categories/akafisty/prayers')
        assert.equal(query.limit, 100)
        pages.push(query.page)
        const prayers = Array.from({ length: query.page === 1 ? 100 : 61 },
          (_, i) => ({ id: (query.page - 1) * 100 + i + 1 }))
        return { data: { prayers }, meta: { totalPages: 2 } }
      },
    },
  })
  const items = await getPrayersByCategory('akafisty')
  assert.deepEqual(items.map(item => item.id), Array.from({ length: 161 }, (_, i) => i + 1))
  assert.deepEqual(pages, [1, 2])
  const controller = new AbortController()
  const pending = getPrayersByCategory('akafisty', controller.signal)
  controller.abort()
  await assert.rejects(pending, { name: 'AbortError' })
  assert.deepEqual(pages, [1, 2, 1])
})

test('a late scroll event does not close a newly opened menu unless its trigger moved', async () => {
  const handlers = new Map()
  const listen = {
    addEventListener: (name, fn) => handlers.set(name, fn),
    removeEventListener: name => handlers.delete(name),
  }
  const picker = load('components/app/AppSelect.vue', {
    watch, useId: () => 'scroll', defineExpose() {}, defineEmits: () => () => {},
    defineProps: () => ({ modelValue: 'last', options: [{ value: 'last', label: 'Последняя' }] }),
    window: { ...listen, innerHeight: 720, innerWidth: 390 }, document: listen,
  }, {}, 'trigger, menu, open, show')
  let top = 560
  picker.trigger.value = {
    focus() {},
    getBoundingClientRect: () => ({ top, bottom: top + 40, left: 245, width: 120 }),
  }
  picker.menu.value = {
    style: {}, clientHeight: 280, scrollTop: 0,
    children: [{ offsetTop: 800, offsetHeight: 44 }],
  }
  picker.show()
  await nextTick()
  assert.equal(picker.menu.value.style.top, 'auto')
  assert.equal(picker.menu.value.scrollTop, 564)
  handlers.get('scroll')({ target: {} })
  assert.equal(picker.open.value, true)
  top -= 50
  handlers.get('scroll')({ target: {} })
  assert.equal(picker.open.value, false)
  await nextTick()
  assert.equal(handlers.size, 0)
})

test('restoring editor focus before applying a menu command preserves the selected text', () => {
  const range = text => ({ text, cloneRange: () => range(text) })
  let current = range('Выделенный фрагмент')
  const selection = {
    rangeCount: 1, getRangeAt: () => current, removeAllRanges() {}, addRange: r => { current = r },
  }
  const commands = []
  const editor = load('components/app/RichTextEditor.vue', {
    watch, onMounted() {}, defineProps: () => ({}), defineEmits: () => () => {},
    window: { getSelection: () => selection },
    document: { execCommand: (cmd, _, value) => commands.push([cmd, value, current.text]) },
  }, {}, 'editor, captureSelection, command')
  editor.editor.value = {
    contains: () => true,
    focus() { current = range(''); editor.captureSelection() },
  }
  editor.captureSelection()
  editor.command('fontName', 'Georgia')
  assert.deepEqual(commands.at(-1), ['fontName', 'Georgia', 'Выделенный фрагмент'])
})
