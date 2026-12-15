import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { computed, nextTick, reactive, ref, watch } from 'vue'

// Run the actual client and Vue setup with controllable Nuxt and transport dependencies.
function load(file, globals, modules = {}, expose = '', server = false) {
  let source = readFileSync(new URL('../' + file, import.meta.url), 'utf8')
  if (file.endsWith('.vue')) source = source.split(/<script setup lang="ts"(?: generic="[^"]*")?>/)[1].split('</script>')[0]
  source = source.replaceAll('import.meta.client', String(!server)).replaceAll('import.meta.server', String(server)).replaceAll('import.meta.dev', 'false')
  const { outputText } = ts.transpileModule(source + (expose ? '\nexport { ' + expose + ' }' : ''), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const exports = {}
  const bindings = { ref, computed, reactive, nextTick, ...globals }
  const resolve = name => {
    assert.ok(name in modules, 'Unexpected import ' + name)
    return modules[name]
  }
  new Function('exports', 'require', ...Object.keys(bindings), outputText)(exports, resolve, ...Object.values(bindings))
  return exports
}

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

test('community choices include every cursor page and stop loading when the request dialog closes', async () => {
  const calls = []
  const controller = new AbortController()
  const { getAllMyCommunities } = load('shared/api/community.ts', {}, {
    './types': {},
    './client': {
      authHeaders: token => ({ token }),
      apiRequest: async (path, { signal, query, headers }) => {
        assert.equal(path, '/v1/groups/my')
        assert.equal(query.limit, 100)
        assert.equal(headers.token, 'member')
        calls.push(query.cursor)
        const start = Number(query.cursor ?? 0)
        if (signal === controller.signal) controller.abort()
        return {
          data: Array.from({ length: Math.min(100, 251 - start) }, (_, index) => ({ id: start + index })),
          meta: { nextCursor: start < 200 ? String(start + 100) : null },
        }
      },
    },
  })
  const communities = await getAllMyCommunities('member')
  assert.deepEqual(communities.map(item => item.id), Array.from({ length: 251 }, (_, i) => i))
  assert.deepEqual(calls, [undefined, '100', '200'])
  await assert.rejects(getAllMyCommunities('member', controller.signal), { name: 'AbortError' })
  assert.equal(calls.length, 4)
})
