<script setup lang="ts">
import {
  deleteCommunityPost,
  getCommunity,
  getCommunityPost,
  hideCommunityPost,
  setCommunityPostCommentsHidden,
  updateCommunityPost,
} from '~/shared/api/community'

const route = useRoute()
const { accessToken, user } = useAuth()
const id = computed(() => String(route.params.id))
const actionPending = ref(false)
const actionError = ref('')
const shareMessage = ref('')
const editDialog = ref<HTMLDialogElement | null>(null)
const deleteDialog = ref<HTMLDialogElement | null>(null)
const editForm = reactive({ title: '', body: '' })
const editDeepLinkHandled = ref(false)
let shareTimer: ReturnType<typeof setTimeout> | undefined

const request = await useAsyncData(
  () => `post-${id.value}-${accessToken.value ? 'member' : 'public'}`,
  async () => {
    const post = await getCommunityPost(id.value, accessToken.value)
    const community = post.group?.id ? await getCommunity(post.group.id, accessToken.value) : null
    return { post, community }
  },
  { watch: [id, accessToken] },
)

const post = computed(() => request.data.value?.post)
const community = computed(() => request.data.value?.community)
const isOwner = computed(() => community.value?.membership?.status === 'ACTIVE'
  && community.value.membership.role === 'OWNER')
const isMember = computed(() => community.value?.membership?.status === 'ACTIVE')
const hasPermission = (permission: string) => Boolean(
  user.value?.permissions.includes('*') || user.value?.permissions.includes(permission),
)
const isAuthor = computed(() => String(post.value?.author?.id || post.value?.author?.userId || '') === user.value?.id)
const canHardDeletePost = computed(() => hasPermission('community.content.delete_any'))
const canRemovePost = computed(() => canHardDeletePost.value || hasPermission('community.content.moderate'))
const canEditPost = computed(() => isAuthor.value)
const canDeleteAnyComments = computed(() => isOwner.value || hasPermission('community.content.delete_any'))
const canModerateComments = computed(() => isOwner.value || hasPermission('community.content.moderate'))

const formatDate = (value: string) => new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
  timeZone: 'Europe/Moscow',
}).format(new Date(value))

const announceShare = (message: string) => {
  shareMessage.value = message
  if (shareTimer) clearTimeout(shareTimer)
  shareTimer = setTimeout(() => { shareMessage.value = '' }, 3500)
}

const openDelete = () => {
  if (!post.value || !canRemovePost.value || actionPending.value) return
  deleteDialog.value?.showModal()
}

const closeDelete = () => {
  if (!actionPending.value) deleteDialog.value?.close()
}

const deletePost = async () => {
  if (!post.value || !accessToken.value || !canRemovePost.value || actionPending.value) return
  actionPending.value = true
  actionError.value = ''
  try {
    const groupId = post.value.group?.id
    if (canHardDeletePost.value) await deleteCommunityPost(accessToken.value, post.value.id)
    else await hideCommunityPost(accessToken.value, post.value.id)
    await navigateTo(groupId ? `/communities/${groupId}` : '/')
  }
  catch (error) {
    actionError.value = error instanceof Error ? error.message : 'Не удалось удалить публикацию'
  }
  finally {
    actionPending.value = false
  }
}

const openEdit = () => {
  if (!post.value || !canEditPost.value) return
  editForm.title = post.value.title
  editForm.body = post.value.body
  editDialog.value?.showModal()
}

const closeEdit = () => {
  if (!actionPending.value) editDialog.value?.close()
}

const saveEdit = async () => {
  if (!post.value || !accessToken.value || !canEditPost.value || actionPending.value) return
  const title = editForm.title.trim()
  const body = editForm.body.trim()
  if (!title || !body) return
  actionPending.value = true
  actionError.value = ''
  try {
    await updateCommunityPost(accessToken.value, post.value.id, { title, body })
    await request.refresh()
    editDialog.value?.close()
  }
  catch (error) {
    actionError.value = error instanceof Error ? error.message : 'Не удалось сохранить публикацию'
  }
  finally {
    actionPending.value = false
  }
}

watch([post, canEditPost], ([currentPost, editable]) => {
  if (!editDeepLinkHandled.value && route.query.edit === '1' && currentPost && editable) {
    editDeepLinkHandled.value = true
    nextTick(openEdit)
  }
}, { immediate: true })

const toggleComments = async (hidden: boolean) => {
  if (!post.value || !accessToken.value || !canModerateComments.value || actionPending.value) return
  actionPending.value = true
  actionError.value = ''
  try {
    await setCommunityPostCommentsHidden(accessToken.value, post.value.id, hidden)
    await request.refresh()
  }
  catch (error) {
    actionError.value = error instanceof Error ? error.message : 'Не удалось изменить видимость комментариев'
  }
  finally {
    actionPending.value = false
  }
}

const canonicalUrl = computed(() => `https://molitvavoina.ru/posts/${id.value}`)
const description = computed(() => post.value?.body.slice(0, 180) || 'Публикация сообщества «Молитва воина Христова»')
const image = computed(() => post.value?.attachments?.some(attachment => attachment.url)
  ? `${canonicalUrl.value}/og-image`
  : undefined)

useSeoMeta({
  title: () => post.value ? `${post.value.title} — Молитва воина Христова` : 'Публикация — Молитва воина Христова',
  description,
  ogTitle: () => post.value?.title || 'Публикация сообщества',
  ogDescription: description,
  ogType: 'article',
  ogUrl: canonicalUrl,
  ogImage: image,
  twitterCard: () => image.value ? 'summary_large_image' : 'summary',
})
useHead(() => ({ link: [{ rel: 'canonical', href: canonicalUrl.value }] }))

onBeforeUnmount(() => {
  if (shareTimer) clearTimeout(shareTimer)
})
</script>

<template>
  <AppShell title="Публикация" active="communities" :mobile-back-to="post?.group?.id ? `/communities/${post.group.id}` : '/'">
    <main v-if="post" class="post-page">
      <NuxtLink v-if="post.group" class="post-page__back" :to="`/communities/${post.group.id}`">← {{ post.group.name }}</NuxtLink>
      <article class="post-page__card">
        <header>
          <div class="post-page__author">
            <span aria-hidden="true">
              <img v-if="post.author?.avatarUrl" :src="post.author.avatarUrl" alt="">
              <b v-else>{{ post.author?.displayName.slice(0, 1).toUpperCase() }}</b>
            </span>
            <div>
              <strong>{{ post.author?.displayName || 'Пользователь' }}</strong>
              <time :datetime="post.createdAt">{{ formatDate(post.createdAt) }}</time>
            </div>
          </div>
          <PostActionsMenu
            :title="post.title"
            :share-path="`/posts/${post.id}`"
            :comments-hidden="post.commentsHidden"
            :can-moderate-comments="canModerateComments"
            :can-edit="canEditPost"
            :can-delete="canRemovePost"
            :remove-label="canHardDeletePost ? 'Удалить публикацию' : 'Скрыть публикацию'"
            :busy="actionPending"
            @edit="openEdit"
            @delete="openDelete"
            @toggle-comments="toggleComments"
            @shared="announceShare"
          />
        </header>
        <h1>{{ post.title }}</h1>
        <p class="post-page__body">{{ post.body }}</p>
        <div v-if="post.attachments?.some(attachment => attachment.url)" class="post-page__media">
          <img
            v-for="attachment in post.attachments.filter(item => item.url)"
            :key="attachment.id"
            :src="attachment.url || ''"
            :alt="attachment.originalName || post.title"
          >
        </div>
        <PostEngagement
          :post="post"
          :access-token="accessToken"
          :current-user-id="user?.id || ''"
          :can-comment="isMember"
          :can-delete-any-comments="canDeleteAnyComments"
          :can-moderate-comments="canModerateComments"
          expanded
        />
      </article>
      <p v-if="actionError" class="product-message product-message--error" role="alert">{{ actionError }}</p>
      <p v-if="shareMessage" class="post-share-feedback" role="status">{{ shareMessage }}</p>

      <dialog ref="editDialog" class="product-dialog" aria-labelledby="edit-post-title">
        <form class="product-form" @submit.prevent="saveEdit">
          <header>
            <div><p>публикация</p><h2 id="edit-post-title">Редактировать публикацию</h2></div>
            <button type="button" aria-label="Закрыть" :disabled="actionPending" @click="closeEdit">×</button>
          </header>
          <label><span>Заголовок</span><input v-model="editForm.title" required maxlength="200"></label>
          <label><span>Сообщение</span><textarea v-model="editForm.body" required maxlength="50000" rows="8" /></label>
          <small>Вложения сохранятся без изменений.</small>
          <p v-if="actionError" class="product-message product-message--error" role="alert">{{ actionError }}</p>
          <footer>
            <AppButton type="button" variant="secondary" :disabled="actionPending" @click="closeEdit">Отмена</AppButton>
            <AppButton type="submit" :disabled="actionPending || !editForm.title.trim() || !editForm.body.trim()">{{ actionPending ? 'Сохраняем…' : 'Сохранить' }}</AppButton>
          </footer>
        </form>
      </dialog>

      <dialog ref="deleteDialog" class="product-dialog" aria-labelledby="delete-post-title" @cancel.prevent="closeDelete">
        <form class="product-form" @submit.prevent="deletePost">
          <header>
            <div><p>публикация</p><h2 id="delete-post-title">{{ canHardDeletePost ? 'Удалить публикацию?' : 'Скрыть публикацию?' }}</h2></div>
            <button type="button" aria-label="Закрыть" :disabled="actionPending" @click="closeDelete">×</button>
          </header>
          <p>«{{ post.title }}» {{ canHardDeletePost ? 'будет удалена без возможности восстановления' : 'исчезнет из публичной ленты и останется доступна для восстановления администратором' }}.</p>
          <p v-if="actionError" class="product-message product-message--error" role="alert">{{ actionError }}</p>
          <footer>
            <AppButton type="button" variant="secondary" :disabled="actionPending" @click="closeDelete">Отмена</AppButton>
            <AppButton type="submit" variant="danger" :disabled="actionPending">{{ actionPending ? 'Сохраняем…' : canHardDeletePost ? 'Удалить' : 'Скрыть' }}</AppButton>
          </footer>
        </form>
      </dialog>
    </main>
    <div v-else-if="request.pending.value" class="product-state"><span class="product-spinner" /> Загружаем публикацию…</div>
    <div v-else class="product-state product-state--error">
      <strong>Публикация не найдена</strong>
      <span>{{ request.error.value?.message || 'Возможно, она была удалена или недоступна.' }}</span>
      <AppButton to="/communities" variant="secondary">К сообществам</AppButton>
    </div>
  </AppShell>
</template>
