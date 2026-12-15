import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { computed, nextTick, reactive, ref, watch } from 'vue'

// Run the actual client and Vue setup with controllable Nuxt and transport dependencies.
function load(file, globals, modules = {}, expose = '', server = false) {
  let source = readFileSync(new URL('../' + file, import.meta.url), 'utf8')
  if (file.endsWith('.vue')) source = source.split('<script setup lang="ts">')[1].split('</script>')[0]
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
  const picker = load('components/app/PrayerCatalogSelect.vue', {
    watch, useId: () => 'picker', defineExpose() {}, defineProps: () => props,
    defineEmits: () => (event, value) => updates.push([event, value]),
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
  const page = id => ({ data: { prayers: [{ id, name: id }] } })
  const picker = load('components/app/SchedulePrayerPicker.vue', {
    defineModel: () => prayer,
  }, {
    '~/shared/prayer-categories': load('shared/prayer-categories.ts', {}),
    '~/shared/api/prayer-catalog': {
      getPrayerCategories: async () => ['slow', 'fast'].map(slug => ({ slug, prayersCount: 1 })),
      getPrayerCategoryPage: async slug => slug === 'slow' ? slow.promise : page('new'),
    },
  }, 'open, choosing, loadCategory, select, choices')
  await picker.open()
  const first = picker.loadCategory('slow')
  await picker.loadCategory('fast')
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
  const picker = load('components/app/PrayerCatalogSelect.vue', {
    watch, useId: () => 'category', defineExpose() {}, defineProps: () => props,
    defineEmits: () => (_, slug) => { props.modelValue = slug; updates.push(slug) },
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
