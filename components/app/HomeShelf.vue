<script setup lang="ts">
import { joinCommunity } from '~/shared/api/community'
import { kinds, plural, type HomeCard } from '~/shared/home-discovery'

const props = defineProps<{
  section: 'groups' | 'prayers' | 'books' | 'miracles'
  items: HomeCard[]
  title: string
  pending: boolean
  failed: boolean
  popular: boolean
  exactId: string
}>()
const emit = defineEmits<{ retry: [], choose: [item: HomeCard], joined: [id: string] }>()
const { accessToken } = useAuth()
const { requireAuth } = useAuthRequired()
const current = computed(() => kinds.find(k => k.id === props.section)!)
const rail = ref<HTMLDivElement>()
const atStart = ref(true)
const atEnd = ref(true)
const joining = ref('')
const error = ref('')
const limit = ref(9)
const cards = computed(() => props.items.slice(0, props.popular ? 9 : limit.value))
function checkScroll() {
  const box = rail.value
  atStart.value = !box || box.scrollLeft < 3
  atEnd.value = !box || box.scrollLeft + box.clientWidth >= box.scrollWidth - 3
}
function move(step: number) {
  const box = rail.value
  if (!box) return
  const delta = box.children[0]?.getBoundingClientRect().width || box.clientWidth
  box.scrollBy({ left: (delta + 14) * step, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
}
let observer: ResizeObserver | undefined
onMounted(() => {
  observer = new ResizeObserver(checkScroll)
  if (rail.value) observer.observe(rail.value)
  checkScroll()
})
onBeforeUnmount(() => observer?.disconnect())
watch(rail, (box, old) => {
  if (old) observer?.unobserve(old)
  if (box) observer?.observe(box)
  checkScroll()
})
watch(() => props.items, () => {
  limit.value = 9
  if (rail.value) rail.value.scrollLeft = 0
  nextTick(checkScroll)
})
function href(item: HomeCard) {
  if (props.section === 'miracles') return '/miracles?story=' + item.id
  return props.section === 'prayers' ? '/prayer-book?prayer=' + item.id : current.value.link + '/' + item.id
}
function metric(item: HomeCard) {
  if (props.section === 'miracles') return item.reads ? plural(item.reads, 'просмотр', 'просмотра', 'просмотров') : ''
  if (props.section === 'groups') return plural(item.memberCount ?? 0, 'участник', 'участника', 'участников')
  if (props.section === 'prayers') return item.uses ? plural(item.uses, 'совместная молитва', 'совместные молитвы', 'совместных молитв') : ''
  return item.readerCount ? plural(item.readerCount, 'читатель', 'читателя', 'читателей') : ''
}
async function join(item: HomeCard) {
  if (!accessToken.value) {
    requireAuth({ reason: 'Войдите, чтобы подписаться на сообщество.', action: 'community-join' })
    return
  }
  if (joining.value) return
  error.value = ''
  joining.value = item.id
  try {
    await joinCommunity(accessToken.value, item.id)
    emit('joined', item.id)
  }
  catch { error.value = 'Не удалось подписаться. Попробуйте ещё раз.' }
  finally { joining.value = '' }
}
async function more() {
  const n = limit.value
  limit.value += 9
  await nextTick()
  checkScroll()
  rail.value?.children[n]?.scrollIntoView({ block: 'nearest', inline: 'start' })
}
</script>

<template>
  <section class="home-section" :aria-label="title">
    <div class="home-row-head">
      <h3>{{ title }}</h3>
      <div class="home-row-controls">
        <NuxtLink :to="current.link" :aria-label="'Все материалы раздела «' + current.heading + '»'">Все <HomeIcon name="right"/></NuxtLink>
        <template v-if="!atStart || !atEnd">
          <button type="button" :disabled="atStart" :aria-label="title + ' назад'" @click="move(-1)"><HomeIcon name="left"/></button>
          <button type="button" :disabled="atEnd" :aria-label="title + ' дальше'" @click="move(1)"><HomeIcon name="right"/></button>
        </template>
      </div>
    </div>
    <div v-if="pending" class="home-placeholder" role="status">Загружаем…</div>
    <div v-else-if="failed" class="home-warning" role="alert">Раздел временно недоступен. <button type="button" @click="emit('retry')">Повторить</button></div>
    <div v-else-if="!items.length" class="home-placeholder">{{ popular ? 'Раздел пока пуст.' : 'По этой теме пока ничего нет.' }}</div>
    <div v-else ref="rail" class="home-track" @scroll.passive="checkScroll">
      <article v-for="item in cards" :key="item.id" class="home-card" :class="'home-card--' + section">
        <NuxtLink :to="href(item)" class="home-card-main">
          <span v-if="section === 'books'" class="home-cover">
            <HomeIcon name="book"/>
            <img v-if="item.cover?.id" loading="lazy" alt="" :src="'/api/v1/library/books/' + item.id + '/cover'" @error="($event.target as HTMLImageElement).hidden = true">
          </span>
          <span v-else class="home-emblem" :data-tint="section === 'groups' ? 'sky' : 'sand'"><HomeIcon :name="current.icon"/></span>
          <span class="home-card-copy">
            <small v-if="item.category">{{ item.category.name }}</small>
            <strong>{{ item.name }}</strong>
            <CatalogTagLabels v-if="section === 'miracles'" :ids="item.tagIds" />
            <span v-if="metric(item)">{{ metric(item) }}</span>
          </span>
        </NuxtLink>
        <footer>
          <template v-if="section === 'groups'">
            <span v-if="item.membership?.status === 'ACTIVE'" class="home-success"><HomeIcon name="check"/>Вы подписаны</span>
            <button v-else type="button" :disabled="Boolean(joining)" @click="join(item)">
              <HomeIcon name="plus"/>{{ joining === item.id ? 'Подписываем…' : 'Подписаться' }}
            </button>
          </template>
          <NuxtLink v-else :to="href(item)">{{ section === 'books' ? 'Открыть книгу' : section === 'miracles' ? 'Читать историю' : 'Читать молитву' }}<HomeIcon name="arrow"/></NuxtLink>
          <button v-if="section === 'prayers'" type="button" :aria-pressed="exactId === item.id" @click="emit('choose', item)"><HomeIcon name="live"/>Вместе</button>
        </footer>
      </article>
      <button v-if="!popular && items.length > cards.length" type="button" class="home-more-cards" @click="more">Показать ещё <HomeIcon name="arrow"/></button>
    </div>
    <p v-if="error" role="alert" class="home-warning">{{ error }}</p>
  </section>
</template>
