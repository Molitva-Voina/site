import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { computed, ref } from 'vue'
import ts from 'typescript'

const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('the members feed has its own navigation and guest access state', () => {
  const home = source('pages/index.vue')
  assert.doesNotMatch(home, /<HomeFeed/)
  assert.match(home, /<LandingPage/)
  const feed = source('pages/feed.vue')
  assert.match(feed, /<HomeFeed v-if="authenticated"/)
  assert.match(feed, /<AuthRequiredState/)
  assert.match(feed, /v-else-if="bootstrapError"/)
  assert.match(feed, /@click="bootstrap"/)
  assert.match(source('components/app/AppShell.vue'), /label: 'Лента', to: '\/feed'/)
})

test('the common picker omits already selected options and limits edits to five distinct tags', () => {
  const ids = ref([1, 2, 3])
  const tags = ref([1, 2, 3, 4, 5, 6].map(id => ({ id, name: String(id) })))
  const setup = source('components/app/CatalogTagPicker.vue').split('<script setup lang="ts">')[1].split('</script>')[0]
  const { outputText } = ts.transpileModule(setup, { compilerOptions: { target: ts.ScriptTarget.ES2022 } })
  const { add, options } = new Function('defineProps', 'defineModel', 'useCatalogTags', 'computed',
    outputText + '\nreturn { add, options }')(() => ({}), () => ids, () => ({ tags }), computed)
  assert.deepEqual(options.value.map(item => item.value), [0, 4, 5, 6])
  for (const id of [3, 0, 4, 5, 6]) add(id)
  assert.deepEqual(ids.value, [1, 2, 3, 4, 5])
  ids.value = ids.value.slice(1)
  add(6)
  assert.deepEqual(ids.value, [2, 3, 4, 5, 6])
})
