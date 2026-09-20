<script setup lang="ts">
import { getFeedPosts, getMyCommunities } from '~/shared/api/community'
import { getPrayerSessions } from '~/shared/api/prayer'
import type { CommunityDto, CommunityPostDto, PrayerSessionDto } from '~/shared/api/types'

const { accessToken, user, awaitingModeration } = useAuth()
const feedMode = ref<'all' | 'mine'>('all')
const posts = ref<CommunityPostDto[]>([])
const communities = ref<CommunityDto[]>([])
const sessions = ref<PrayerSessionDto[]>([])
const nextCursor = ref<string | null>(null)
const pending = ref(false)
const loadingMore = ref(false)
const errorMessage = ref('')

const memberCommunityIds = computed(() => new Set(communities.value.map(community => community.id)))
const visiblePosts = computed(() => feedMode.value === 'all'
  ? posts.value
  : posts.value.filter(post => post.group?.id && memberCommunityIds.value.has(post.group.id)))
const ownedCommunity = computed(() => communities.value.find(community => community.membership?.role === 'OWNER'))
const liveSessions = computed(() => sessions.value.filter(session => session.status === 'live').slice(0, 3))
const upcomingSessions = computed(() => sessions.value.filter(session => session.status === 'scheduled').slice(0, 3))

const loadHome = async () => {
  if (!accessToken.value || awaitingModeration.value) {
    posts.value = []
    communities.value = []
    sessions.value = []
    errorMessage.value = ''
    return
  }
  pending.value = true
  errorMessage.value = ''
  try {
    const [feed, mine, prayerSessions] = await Promise.all([
      getFeedPosts(accessToken.value),
      getMyCommunities(accessToken.value, 50),
      getPrayerSessions({ limit: 12, status: 'live,scheduled' }, accessToken.value),
    ])
    posts.value = feed.items
    nextCursor.value = feed.nextCursor
    communities.value = mine
    sessions.value = prayerSessions
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось загрузить главную страницу'
  }
  finally {
    pending.value = false
  }
}

const loadMore = async () => {
  if (!accessToken.value || !nextCursor.value || loadingMore.value) return
  loadingMore.value = true
  try {
    const feed = await getFeedPosts(accessToken.value, { cursor: nextCursor.value })
    const known = new Set(posts.value.map(post => post.id))
    posts.value.push(...feed.items.filter(post => !known.has(post.id)))
    nextCursor.value = feed.nextCursor
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось загрузить следующие публикации'
  }
  finally {
    loadingMore.value = false
  }
}

const formatDate = (value: string) => new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
}).format(new Date(value))

const sessionDate = (session: PrayerSessionDto) => {
  if (session.status === 'live') return 'Сейчас в эфире'
  if (!session.plannedAt) return 'Время уточняется'
  return new Intl.DateTimeFormat('ru-RU', {
    weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  }).format(new Date(session.plannedAt))
}

watch([accessToken, awaitingModeration], loadHome, { immediate: true })
</script>

<template>
  <AppShell title="Главная" active="home">
    <section v-if="awaitingModeration" class="product-empty-state account-moderation-state" aria-labelledby="account-moderation-title">
      <img src="/icons/logo-cross.svg" alt="" width="42" height="56">
      <p>проверка аккаунта</p>
      <h2 id="account-moderation-title">Ваш аккаунт на модерации</h2>
      <p>Администратор проверяет данные служителя. После подтверждения сообщества, трансляции и публикации станут доступны автоматически.</p>
      <AppButton to="/profile" variant="secondary">Открыть профиль</AppButton>
    </section>

    <div v-else class="home-feed-layout">
      <section class="home-feed" aria-labelledby="home-feed-title">
        <header class="home-feed__hero">
          <div class="home-feed__welcome">
            <span class="home-feed__avatar" aria-hidden="true">{{ user?.profile.displayName.slice(0, 1).toUpperCase() }}</span>
            <div><p>добро пожаловать</p><h2 id="home-feed-title">{{ user?.profile.displayName }}</h2></div>
          </div>
          <p>Новости ваших сообществ, молитвенные трансляции и важные публикации — в одном месте.</p>
          <AppButton v-if="ownedCommunity" :to="`/communities/${ownedCommunity.id}`">Создать публикацию</AppButton>
          <AppButton v-else to="/communities" variant="secondary">Найти сообщество</AppButton>
        </header>

        <div class="home-feed__toolbar">
          <div class="home-feed__tabs" role="tablist" aria-label="Фильтр ленты">
            <button type="button" role="tab" :aria-selected="feedMode === 'all'" :class="{ active: feedMode === 'all' }" @click="feedMode = 'all'">Все публикации</button>
            <button type="button" role="tab" :aria-selected="feedMode === 'mine'" :class="{ active: feedMode === 'mine' }" @click="feedMode = 'mine'">Мои сообщества</button>
          </div>
          <button class="home-feed__refresh" type="button" :disabled="pending" @click="loadHome">↻ <span>Обновить</span></button>
        </div>

        <p v-if="errorMessage" class="product-message product-message--error" role="alert">{{ errorMessage }}</p>
        <div v-if="pending" class="product-state"><span class="product-spinner" /> Загружаем публикации…</div>

        <div v-else-if="visiblePosts.length" class="home-posts">
          <article v-for="post in visiblePosts" :key="post.id" class="home-post">
            <header>
              <NuxtLink class="home-post__community" :to="`/communities/${post.group?.id}`">
                <span aria-hidden="true">{{ post.group?.name.slice(0, 1).toUpperCase() }}</span>
                <div><strong>{{ post.group?.name }}</strong><small>{{ formatDate(post.createdAt) }}</small></div>
              </NuxtLink>
              <button type="button" aria-label="Дополнительные действия">•••</button>
            </header>
            <div class="home-post__author">
              <span v-if="post.author?.avatarUrl"><img :src="post.author.avatarUrl" alt=""></span>
              <span v-else aria-hidden="true">{{ post.author?.displayName.slice(0, 1).toUpperCase() }}</span>
              <p>Автор: <strong>{{ post.author?.displayName || 'Пользователь' }}</strong></p>
            </div>
            <h3>{{ post.title }}</h3>
            <p class="home-post__body">{{ post.body }}</p>
            <div v-if="post.attachments?.length" class="home-post__media" :class="{ 'home-post__media--grid': post.attachments.length > 1 }">
              <img v-for="attachment in post.attachments.filter(item => item.url)" :key="attachment.id" :src="attachment.url || ''" :alt="attachment.originalName" loading="lazy">
            </div>
            <footer>
              <span>◌ {{ post.commentCount || 0 }} комментариев</span>
              <NuxtLink :to="`/communities/${post.group?.id}`">Открыть в сообществе →</NuxtLink>
            </footer>
          </article>
          <AppButton v-if="nextCursor" variant="secondary" :disabled="loadingMore" @click="loadMore">
            {{ loadingMore ? 'Загружаем…' : 'Показать ещё' }}
          </AppButton>
        </div>

        <div v-else class="product-empty-state home-feed__empty">
          <img src="/icons/logo-cross.svg" alt="" width="42" height="56">
          <p>лента пока тиха</p>
          <h2>{{ feedMode === 'mine' ? 'В ваших сообществах пока нет публикаций' : 'Публикаций пока нет' }}</h2>
          <p>{{ feedMode === 'mine' ? 'Присоединитесь к новым сообществам или создайте первую запись.' : 'Новые записи сообществ появятся здесь автоматически.' }}</p>
          <AppButton to="/communities">Перейти к сообществам</AppButton>
        </div>
      </section>

      <aside class="home-rail">
        <section class="home-rail__section">
          <header><div><p>ваш круг</p><h3>Сообщества</h3></div><NuxtLink to="/communities">Все</NuxtLink></header>
          <div v-if="communities.length" class="home-community-list">
            <NuxtLink v-for="community in communities.slice(0, 5)" :key="community.id" :to="`/communities/${community.id}`">
              <span><img v-if="community.avatarUrl" :src="community.avatarUrl" alt=""><b v-else>{{ community.name.slice(0, 1).toUpperCase() }}</b></span>
              <div><strong>{{ community.name }}</strong><small>{{ community.memberCount }} участников</small></div>
            </NuxtLink>
          </div>
          <p v-else class="home-rail__empty">Вы пока не состоите в сообществах.</p>
        </section>

        <section class="home-rail__section">
          <header><div><p>общая молитва</p><h3>{{ liveSessions.length ? 'Сейчас в эфире' : 'Ближайшие эфиры' }}</h3></div><NuxtLink to="/broadcasts">Все</NuxtLink></header>
          <div class="home-session-list">
            <NuxtLink v-for="session in (liveSessions.length ? liveSessions : upcomingSessions)" :key="session.id" :to="`/sessions/${session.id}`">
              <span :class="{ live: session.status === 'live' }" aria-hidden="true">{{ session.status === 'live' ? '●' : '◷' }}</span>
              <div><strong>{{ session.name }}</strong><small>{{ sessionDate(session) }}</small></div>
            </NuxtLink>
          </div>
          <p v-if="!liveSessions.length && !upcomingSessions.length" class="home-rail__empty">Предстоящих трансляций пока нет.</p>
        </section>
      </aside>
    </div>
  </AppShell>
</template>
