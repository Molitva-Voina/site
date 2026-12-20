<script setup lang="ts">
import { modes, kinds, situations, normalize, makeFilter, type HomeMode, type HomeKind } from '~/shared/home-discovery'
import '~/assets/css/home.css'

const { tags, failed: tagsFailed, reload: reloadTags } = useCatalogTags()
const { user, authenticated } = useAuth()
const props = defineProps<{ linkedMode?: HomeMode }>()
const route = useRoute()
const router = useRouter()
const mode = ref<HomeMode>(props.linkedMode ?? 'situation')
watch(() => props.linkedMode, value => {
  if (value) mode.value = value
})
const topic = ref('')
const inlinePopular = ref(false)
const text = ref('')
const showTags = ref(false)
const guideKind = ref<HomeKind | ''>('')
const guideTopic = ref('')
const results = ref<HTMLElement>()
const input = ref<HTMLInputElement>()
const storageKey = computed(() => 'molitva.home.mode.' + user.value?.id)
const guideKinds = kinds.map(k => ({ value: k.id, label: k.label }))
const guideTopics = computed(() => [
  { value: '*', label: 'Все темы' },
  ...tags.value.map(t => ({ value: t.name, label: t.name })),
])
const selectedTopic = computed(() => mode.value === 'situation' ? topic.value
  : mode.value === 'guide' && guideTopic.value !== '*' ? guideTopic.value : '')
const query = computed(() => mode.value === 'situation' ? text.value.trim() : '')
const popular = computed(() => mode.value === 'popular' || (mode.value === 'situation' && inlinePopular.value))
const kind = computed(() => mode.value === 'guide' ? guideKind.value : '')
const showing = computed(() => popular.value || Boolean(selectedTopic.value)
  || normalize(query.value).length >= 2 || (kind.value && guideTopic.value === '*'))
const filter = computed(() => makeFilter(tags.value, selectedTopic.value, query.value, mode.value === 'situation'))
const otherTags = computed(() => tags.value.filter(tag => !situations.some(s => s.tag === tag.name)))
const availableTags = computed(() => tags.value.filter(tag => normalize(tag.name).includes(normalize(query.value))))
const title = computed(() => {
  if (mode.value === 'popular') return 'Популярное'
  if (mode.value === 'guide') return 'Что будем искать сегодня?'
  return 'О чём вы хотите помолиться сегодня?'
})

onMounted(() => {
  if (props.linkedMode) return
  try {
    const saved = localStorage.getItem(storageKey.value)
    const match = modes.find(item => item.id === saved)
    if (match) mode.value = match.id
  }
  catch { /* A private browser can disable local storage. */ }
})
function selectMode(id: HomeMode) {
  mode.value = id
  if (id === 'situation') inlinePopular.value = false
  if (props.linkedMode) {
    if (props.linkedMode !== id) void router.replace({ query: { ...route.query, home: id } })
    return
  }
  try { localStorage.setItem(storageKey.value, id) }
  catch { /* Keep selection in memory for this page. */ }
}

function reveal() {
  nextTick(() => {
    const el = results.value
    if (!el || !showing.value) return
    if (el.getBoundingClientRect().top > window.innerHeight * .56) {
      el.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
    }
  })
}
function clearSituation() {
  inlinePopular.value = false
  topic.value = ''
  text.value = ''
}
function chooseTopic(value: string) {
  const toggled = topic.value === value
  clearSituation()
  if (!toggled) {
    topic.value = value
    reveal()
  }
}
function browsePopular() {
  const toggled = inlinePopular.value
  clearSituation()
  inlinePopular.value = !toggled
  if (!toggled) reveal()
}
function submitSearch() {
  if (normalize(query.value).length < 2) { input.value?.focus(); return }
  input.value?.blur()
  reveal()
}
function setKind(value: string) {
  guideKind.value = value as HomeKind
  guideTopic.value = ''
}
function resetGuide() {
  guideKind.value = ''
  guideTopic.value = ''
}
</script>

<template>
  <div class="discovery" :data-mode="mode">
    <div class="home-toolbar">
      <div class="home-switch" role="group" aria-label="Вариант главной">
        <button v-for="item in modes" :key="item.id" type="button" :aria-pressed="mode === item.id" @click="selectMode(item.id)">
          <HomeIcon :name="item.icon" />{{ item.label }}
        </button>
      </div>
      <NuxtLink v-if="authenticated" class="home-feed-link" to="/feed"><HomeIcon name="feed" />Лента</NuxtLink>
    </div>

    <section class="home-hero" :class="{ 'home-hero--compact': mode === 'popular' }">
      <HomeLandscape />
      <div class="home-hero-content">
        <h2>{{ title }}</h2>
        <template v-if="mode === 'situation'">
          <form class="home-searchbox" role="search" @submit.prevent="submitSearch">
            <HomeIcon name="search" />
            <input ref="input" v-model="text" type="text" aria-label="Поиск по теме или названию" maxlength="150"
              placeholder="Тема или молитва" @input="topic = ''; inlinePopular = false" @keydown.esc="clearSituation">
            <button v-if="text" type="button" class="home-clear" aria-label="Очистить поиск" @click="clearSituation(); input?.focus()"><HomeIcon name="close"/></button>
            <button class="home-action" type="submit" :disabled="normalize(text).length < 2">Найти</button>
          </form>
        </template>
        <p v-else-if="mode === 'popular'">Прямые эфиры и подборки за последние 30 дней</p>
        <p v-else>Выберите, что вам интересно, и уточните тему.</p>
      </div>
    </section>

    <section v-if="mode === 'situation'" class="home-topics" aria-label="Ситуации">
      <div class="home-topic-grid">
        <button v-for="item in situations" :key="item.tag" type="button" class="home-topic" :aria-pressed="topic === item.tag" @click="chooseTopic(item.tag)">
          <span class="home-emblem" :data-tint="item.tint"><HomeIcon :name="item.icon"/></span>
          <span>{{ item.title }}</span>
          <HomeIcon :name="topic === item.tag ? 'check' : 'right'" />
        </button>
      </div>
      <div class="home-topic-actions">
        <button class="home-browse" type="button" :aria-pressed="inlinePopular" @click="browsePopular">
          <HomeIcon name="popular"/>Посмотреть популярное<HomeIcon name="arrow"/>
        </button>
        <button type="button" class="home-more-topics" :aria-expanded="showTags" @click="showTags = !showTags">
          <HomeIcon name="grid"/>{{ showTags ? 'Свернуть темы' : 'Ещё темы' }}
        </button>
      </div>
      <div v-if="showTags || (query.length > 1 && availableTags.length)" class="home-tags">
        <button v-for="tag in (query.length > 1 ? availableTags : otherTags)" :key="tag.id" type="button"
          :aria-pressed="topic === tag.name" @click="chooseTopic(tag.name)">{{ tag.name }}</button>
      </div>
    </section>

    <section v-if="mode === 'guide'" class="home-guide" aria-label="Подбор по шагам">
      <div class="home-step">
        <span class="home-step-number"><HomeIcon v-if="guideKind" name="check"/><template v-else>1</template></span>
        <AppSelect :model-value="guideKind" label="Что хотите найти?" placeholder="Выберите раздел" :options="guideKinds" @change="setKind" />
      </div>
      <div class="home-step" :class="{ 'home-inactive': !guideKind }">
        <span class="home-step-number"><HomeIcon v-if="guideTopic" name="check"/><template v-else>2</template></span>
        <AppSelect v-model="guideTopic" :disabled="!guideKind" label="Какая тема вас интересует?" placeholder="Выберите тему"
          search-placeholder="Найти тему" :options="guideTopics" @change="reveal" />
      </div>
      <button v-if="guideKind" type="button" class="home-reset" @click="resetGuide">Начать заново</button>
    </section>
    <div v-if="tagsFailed && mode !== 'popular'" class="home-warning" role="alert">
      Не удалось загрузить список тегов. <button type="button" @click="reloadTags">Повторить</button>
    </div>
    <div ref="results" class="home-results">
      <div v-if="showing && mode === 'situation'" class="home-result-title">
        <h2>{{ popular ? 'Популярное' : selectedTopic || 'Поиск по запросу «' + query + '»' }}</h2>
        <button type="button" class="home-reset" @click="clearSituation">Сбросить <HomeIcon name="close" /></button>
      </div>
      <HomeResults :visible="Boolean(showing)" :filter="filter" :kind="kind" :popular="popular" />
    </div>
  </div>
</template>
