<script setup lang="ts">
import { findBroadcasts, selectCards, type HomeCard, type HomeFilter, type HomeKind } from '~/shared/home-discovery'
const props = defineProps<{
  embedded?: boolean
  visible: boolean
  filter: HomeFilter
  popular: boolean
  kind: HomeKind | ''
}>()
const { data, groups, books, prayers, miracles, pending, failed, now, retry } = useHomeDiscovery()
const top = ref<HTMLElement>()
const exactId = ref('')
const whileSearching = computed(() => Boolean(props.filter.topics.length || props.filter.text))
const matches = computed(() => ({
  miracles: selectCards(miracles.value, props.filter),
  prayers: selectCards(prayers.value, props.filter),
  books: selectCards(books.value, props.filter),
  groups: selectCards(groups.value, props.filter),
}))
const matchedPrayers = computed(() => matches.value.prayers)
const chosen = computed(() => exactId.value ? matchedPrayers.value.find(p => p.id === exactId.value)
  : whileSearching.value && !props.popular ? matchedPrayers.value[0] : undefined)
const broadcasts = computed(() => findBroadcasts(data.sessions, now.value, props.filter, matchedPrayers.value, exactId.value))
const order = computed(() => props.popular && !props.embedded
  ? (['groups', 'books', 'prayers', 'miracles'] as const)
  : (['prayers', 'books', 'miracles', 'groups'] as const))
const shelves = computed(() => order.value.filter(section => !props.kind || section === props.kind))
const headings = computed(() => props.popular ? {
  miracles: miracles.value.some(item => item.reads) ? 'Чудеса · чаще всего читают' : 'Чудеса',
  groups: 'Популярные сообщества',
  books: books.value.some(b => b.readerCount) ? 'Библиотека · чаще всего читают' : 'Библиотека',
  prayers: prayers.value.some(p => p.uses) ? 'Молитвослов · популярные молитвы' : 'Молитвослов',
} : { groups: 'Сообщества', books: 'Библиотека', prayers: 'Молитвослов', miracles: 'Чудеса' })
const showBroadcast = computed(() => !props.kind || props.kind === 'sessions' || Boolean(exactId.value))
const options = computed(() => [
  { value: '', label: 'Любая подходящая молитва' },
  ...matchedPrayers.value.map(p => ({ value: p.id, label: p.name, description: p.category?.name })),
])

// Only a user action selects an individual prayer. The optional selector never restricts broad results by default.
watch(() => [props.kind, props.filter.text, props.filter.topics.join(), props.popular], () => { exactId.value = '' })
function choose(item: HomeCard) {
  exactId.value = item.id
  nextTick(() => top.value?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }))
}
function joined(id: string) {
  data.groups = data.groups.map(g => g.id === id ? { ...g, memberCount: (g.memberCount ?? 0) + 1, membership: { status: 'ACTIVE' } } : g)
}
function interested(id: string, value: boolean) {
  data.sessions = data.sessions.map(s => s.id === id ? { ...s, interested: value } : s)
}
</script>

<template>
  <div v-if="visible" ref="top" class="home-blocks">
    <div v-if="kind === 'sessions' && matchedPrayers.length" class="home-exact">
      <AppSelect v-model="exactId" label="Конкретная молитва" search-placeholder="Поиск по названию" :options="options"/>
    </div>
    <HomeBroadcasts v-if="showBroadcast" :now="now" :guided="kind === 'sessions'" :broadcasts="broadcasts" :requesting="chosen"
      :exact="Boolean(exactId)" :popular="popular && !exactId"
      :pending="pending.has('sessions') || (whileSearching && pending.has('prayers'))"
      :failed="failed.has('sessions') || (whileSearching && failed.has('prayers'))"
      @retry="retry" @clear="exactId = ''" @interested="interested" />
    <template v-for="section in shelves" :key="section">
      <p v-if="section === 'prayers' && failed.has('counts') && popular" class="home-warning">Статистика временно недоступна. <button type="button" @click="retry">Повторить</button></p>
      <HomeShelf :section="section" :items="matches[section]" :title="headings[section]" :pending="pending.has(section)"
        :failed="failed.has(section)" :popular="popular" :exact-id="exactId" @choose="choose" @retry="retry" @joined="joined" />
    </template>
  </div>
</template>
