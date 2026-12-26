<script setup lang="ts">
import { getCommunities } from '~/shared/api/community'
import { listLibraryBooks } from '~/shared/api/library'
import { getPrayerSessions } from '~/shared/api/prayer'
import type { CommunityDto, LibraryBookDto, PrayerSessionDto } from '~/shared/api/types'

const route = useRoute()
const router = useRouter()
const query = ref(typeof route.query.q === 'string' ? route.query.q : '')
const communities = ref<CommunityDto[]>([])
const books = ref<LibraryBookDto[]>([])
const sessions = ref<PrayerSessionDto[]>([])
const pending = ref(false)
const errorMessage = ref('')

const total = computed(() => communities.value.length + books.value.length + sessions.value.length)

const search = async () => {
  const value = query.value.trim()
  if (!value) {
    communities.value = []
    books.value = []
    sessions.value = []
    return
  }
  pending.value = true
  errorMessage.value = ''
  try {
    const [communityItems, library, prayerSessions] = await Promise.all([
      getCommunities({ q: value, limit: 20 }),
      listLibraryBooks(value, 1, 20),
      getPrayerSessions({ q: value, limit: 20, status: 'live,scheduled' }),
    ])
    communities.value = communityItems
    books.value = library.items
    sessions.value = prayerSessions
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось выполнить поиск'
  }
  finally {
    pending.value = false
  }
}

const submit = async () => {
  const value = query.value.trim()
  await router.replace({ query: value ? { q: value } : {} })
  await search()
}

watch(() => route.query.q, (value) => {
  query.value = typeof value === 'string' ? value : ''
  void search()
}, { immediate: true })

useSeoMeta({ title: 'Поиск — Молитва воина Христова', robots: 'noindex,follow' })
</script>

<template>
  <AppShell title="Поиск" active="more">
    <section class="product-page" aria-labelledby="search-title">
      <header class="product-page__hero">
        <div><p>по всему сайту</p><h2 id="search-title">Поиск</h2><span>Сообщества, книги и предстоящие или действующие эфиры.</span></div>
        <form class="library-search" role="search" @submit.prevent="submit">
          <label class="product-search"><span aria-hidden="true">⌕</span><input v-model="query" type="search" required placeholder="Что найти?"></label>
          <AppButton type="submit" :disabled="pending || !query.trim()">Найти</AppButton>
        </form>
      </header>

      <p v-if="errorMessage" class="product-message product-message--error" role="alert">{{ errorMessage }}</p>
      <div v-if="pending" class="product-state"><span class="product-spinner" /> Ищем…</div>
      <div v-else-if="route.query.q && !total" class="product-empty-state"><span aria-hidden="true">⌕</span><h2>Ничего не найдено</h2><p>Попробуйте изменить запрос.</p></div>
      <div v-else-if="total" class="search-results">
        <section v-if="communities.length"><h2>Сообщества</h2><div class="search-results__grid"><NuxtLink v-for="item in communities" :key="item.id" :to="`/communities/${item.id}`"><strong>{{ item.name }}</strong><span>{{ item.description || 'Описание пока не добавлено' }}</span></NuxtLink></div></section>
        <section v-if="books.length"><h2>Библиотека</h2><div class="search-results__grid"><NuxtLink v-for="item in books" :key="item.id" :to="`/library/${item.id}`"><strong>{{ item.name }}</strong><span>{{ item.description || 'Описание пока не добавлено' }}</span></NuxtLink></div></section>
        <section v-if="sessions.length"><h2>Эфиры</h2><div class="search-results__grid"><NuxtLink v-for="item in sessions" :key="item.id" :to="`/sessions/${item.id}`"><strong>{{ item.name }}</strong><span>{{ item.status === 'live' ? 'Сейчас в эфире' : 'Запланировано' }}</span></NuxtLink></div></section>
      </div>
    </section>
  </AppShell>
</template>

<style scoped>
.library-search { min-width: 0; max-width: 100%; display: flex; align-items: center; gap: .75rem; }
.library-search .product-search { width: min(440px, 55vw); }
.search-results { display: grid; gap: 2rem; }
.search-results section { display: grid; gap: 1rem; }
.search-results__grid { min-width: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr)); gap: 1rem; }
.search-results__grid a { min-width: 0; display: grid; gap: .5rem; padding: 1.1rem; border: 1px solid var(--border-default); border-radius: 1rem; background: var(--bg-raised); }
.search-results__grid strong, .search-results__grid span { overflow-wrap: anywhere; }
.search-results__grid span { color: var(--text-secondary); }
@media (max-width: 720px) { .library-search { width: 100%; align-items: stretch; flex-direction: column; } .library-search .product-search { width: 100%; } }
</style>
