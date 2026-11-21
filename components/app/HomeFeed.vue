<script setup lang="ts">
import {
  deleteCommunityPost,
  getFeedPosts,
  getMyCommunities,
  hideCommunityPost,
  setCommunityPostCommentsHidden,
} from '~/shared/api/community'
import { getPrayerSessions } from '~/shared/api/prayer'
import type { CommunityDto, CommunityPostDto, PrayerSessionDto } from '~/shared/api/types'

const { accessToken, user, awaitingModeration } = useAuth()
const feedMode = ref<'all' | 'mine'>('all')
const posts = ref<CommunityPostDto[]>([])
const communities = ref<CommunityDto[]>([])
const sessions = ref<PrayerSessionDto[]>([])
const nextCursor = ref<string | null>(null)
const pending = ref(true)
const loadingMore = ref(false)
const errorMessage = ref('')
const postActionPendingId = ref('')
const deletePostDialog = ref<HTMLDialogElement | null>(null)
const postToDelete = ref<CommunityPostDto | null>(null)
const shareMessage = ref('')
let shareMessageTimer: ReturnType<typeof setTimeout> | undefined

const memberCommunityIds = computed(() => new Set(communities.value.map(community => community.id)))
const visiblePosts = computed(() => feedMode.value === 'all'
  ? posts.value
  : posts.value.filter(post => post.group?.id && memberCommunityIds.value.has(post.group.id)))
const ownedCommunity = computed(() => communities.value.find(community => community.membership?.role === 'OWNER'))
const ownedCommunityIds = computed(() => new Set(
  communities.value
    .filter(community => community.membership?.status === 'ACTIVE' && community.membership.role === 'OWNER')
    .map(community => community.id),
))
const liveSessions = computed(() => sessions.value.filter(session => session.status === 'live').slice(0, 3))
const upcomingSessions = computed(() => sessions.value.filter(session => session.status === 'scheduled').slice(0, 3))
const hasPermission = (permission: string) => Boolean(
  user.value?.permissions.includes('*') || user.value?.permissions.includes(permission),
)
const isPostAuthor = (post: CommunityPostDto) => String(post.author?.id || post.author?.userId || '') === user.value?.id
const ownsPostCommunity = (post: CommunityPostDto) => Boolean(post.group?.id && ownedCommunityIds.value.has(post.group.id))
const canHardDeletePost = () => hasPermission('community.content.delete_any')
const canRemovePost = () => canHardDeletePost() || hasPermission('community.content.moderate')
const canModeratePostComments = (post: CommunityPostDto) => ownsPostCommunity(post)
  || hasPermission('community.content.moderate')
const canDeleteAnyComments = (post: CommunityPostDto) => ownsPostCommunity(post)
  || hasPermission('community.content.delete_any')

const loadHome = async () => {
  if (!accessToken.value || awaitingModeration.value) {
    posts.value = []
    communities.value = []
    sessions.value = []
    errorMessage.value = ''
    pending.value = false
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

const openDeletePostConfirm = (post: CommunityPostDto) => {
  if (!canRemovePost()) return
  postToDelete.value = post
  deletePostDialog.value?.showModal()
}

const closeDeletePostConfirm = () => {
  if (postActionPendingId.value) return
  deletePostDialog.value?.close()
  postToDelete.value = null
}

const confirmDeletePost = async () => {
  const post = postToDelete.value
  if (!post || !accessToken.value || !canRemovePost() || postActionPendingId.value) return
  postActionPendingId.value = post.id
  errorMessage.value = ''
  try {
    if (canHardDeletePost()) await deleteCommunityPost(accessToken.value, post.id)
    else await hideCommunityPost(accessToken.value, post.id)
    posts.value = posts.value.filter(item => item.id !== post.id)
    deletePostDialog.value?.close()
    postToDelete.value = null
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось удалить публикацию'
  }
  finally {
    postActionPendingId.value = ''
  }
}

const togglePostComments = async (post: CommunityPostDto, hidden: boolean) => {
  if (!accessToken.value || !canModeratePostComments(post) || postActionPendingId.value) return
  postActionPendingId.value = post.id
  errorMessage.value = ''
  try {
    await setCommunityPostCommentsHidden(accessToken.value, post.id, hidden)
    const feed = await getFeedPosts(accessToken.value)
    posts.value = feed.items
    nextCursor.value = feed.nextCursor
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось изменить видимость комментариев'
  }
  finally {
    postActionPendingId.value = ''
  }
}

const announceShare = (message: string) => {
  shareMessage.value = message
  if (shareMessageTimer) clearTimeout(shareMessageTimer)
  shareMessageTimer = setTimeout(() => { shareMessage.value = '' }, 3500)
}

const formatDate = (value: string) => new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Moscow',
}).format(new Date(value))

const sessionDate = (session: PrayerSessionDto) => {
  if (session.status === 'live') return 'Сейчас в эфире'
  if (!session.plannedAt) return 'Время уточняется'
  return new Intl.DateTimeFormat('ru-RU', {
    weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
    timeZone: 'Europe/Moscow',
  }).format(new Date(session.plannedAt))
}

watch([accessToken, awaitingModeration], loadHome, { immediate: true })
onBeforeUnmount(() => {
  if (shareMessageTimer) clearTimeout(shareMessageTimer)
})
</script>

<template>
  <AppShell title="Новости сообществ" breadcrumb="Последние новости" active="home">
    <section v-if="awaitingModeration" class="legacy-card legacy-empty">Ваш аккаунт ожидает проверки администратором.</section>
    <section v-else class="legacy-dashboard-feed">
      <p v-if="errorMessage" class="legacy-alert legacy-alert--error" role="alert">{{ errorMessage }}</p>
      <p v-if="shareMessage" class="legacy-alert" role="status">{{ shareMessage }}</p>
      <div v-if="pending" class="legacy-loading">Загрузка…</div>
      <div v-else-if="visiblePosts.length" class="legacy-dashboard-feed__list">
        <article v-for="post in visiblePosts" :id="`post-${post.id}`" :key="post.id" class="legacy-news-card">
          <header>
            <NuxtLink :to="`/communities/${post.group?.id}`" class="legacy-news-card__group">
              <span class="legacy-news-card__group-logo">{{ post.group?.name.slice(0, 1).toUpperCase() }}</span>
              <strong>{{ post.group?.name }}</strong>
            </NuxtLink>
            <div class="legacy-news-card__actions">
              <NuxtLink :to="`/communities/${post.group?.id}`" class="legacy-btn legacy-btn--primary">Перейти в сообщество</NuxtLink>
              <PostActionsMenu
                :title="post.title"
                :share-path="`/posts/${post.id}`"
                :comments-hidden="post.commentsHidden"
                :can-moderate-comments="canModeratePostComments(post)"
                :can-edit="isPostAuthor(post)"
                :can-delete="canRemovePost()"
                :remove-label="canHardDeletePost() ? 'Удалить публикацию' : 'Скрыть публикацию'"
                :busy="postActionPendingId === post.id"
                @edit="navigateTo(`/posts/${post.id}?edit=1`)"
                @delete="openDeletePostConfirm(post)"
                @toggle-comments="togglePostComments(post, $event)"
                @shared="announceShare"
              />
            </div>
          </header>
          <div class="legacy-news-card__body">
            <h2>{{ post.title }}</h2>
            <p class="legacy-news-card__meta">▣ {{ formatDate(post.createdAt) }}
              <template v-if="post.author?.displayName"> &nbsp; ○
                <NuxtLink v-if="!isPostAuthor(post)" :to="`/messenger?id=${post.author?.id || post.author?.userId}`">{{ post.author.displayName }}</NuxtLink>
                <span v-else>{{ post.author.displayName }}</span>
              </template>
            </p>
            <p class="legacy-news-card__text">{{ post.body }}</p>
            <div v-if="post.attachments?.length" class="legacy-news-card__media">
              <img v-for="attachment in post.attachments.filter(item => item.url)" :key="attachment.id" :src="attachment.url || ''" :alt="attachment.originalName" loading="lazy">
            </div>
          </div>
          <PostEngagement
            :post="post"
            :access-token="accessToken"
            :current-user-id="user?.id || ''"
            :can-comment="Boolean(post.group?.id && memberCommunityIds.has(post.group.id))"
            :can-delete-any-comments="canDeleteAnyComments(post)"
            :can-moderate-comments="canModeratePostComments(post)"
          />
        </article>
        <button v-if="nextCursor" type="button" class="legacy-btn legacy-btn--secondary legacy-load-more" :disabled="loadingMore" @click="loadMore">{{ loadingMore ? 'Загрузка…' : 'Показать ещё' }}</button>
      </div>
      <div v-else class="legacy-card legacy-empty">Новостей пока нет.</div>
    </section>

    <dialog ref="deletePostDialog" class="confirm-dialog" aria-labelledby="home-delete-post-title" @close="postToDelete = null">
      <form @submit.prevent="confirmDeletePost">
        <h2 id="home-delete-post-title">{{ canHardDeletePost() ? 'Удалить публикацию?' : 'Скрыть публикацию?' }}</h2>
        <p>«{{ postToDelete?.title }}»</p>
        <div>
          <AppButton variant="secondary" type="button" :disabled="Boolean(postActionPendingId)" @click="closeDeletePostConfirm">Отмена</AppButton>
          <AppButton variant="danger" type="submit" :disabled="Boolean(postActionPendingId)">{{ postActionPendingId ? 'Сохраняем…' : canHardDeletePost() ? 'Удалить' : 'Скрыть' }}</AppButton>
        </div>
      </form>
    </dialog>
  </AppShell>
</template>
