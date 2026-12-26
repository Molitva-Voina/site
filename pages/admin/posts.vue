<script setup lang="ts">
import {
  listModeratedCommunityPosts,
  restoreCommunityPost,
  type ModeratedCommunityPostDto,
} from '~/shared/api/community'

const { accessToken } = useAuth()
const { canModerateContent } = useProductAccess()
const posts = ref<ModeratedCommunityPostDto[]>([])
const pending = ref(false)
const busyId = ref('')
const errorMessage = ref('')
const notice = ref('')

const load = async () => {
  if (!accessToken.value || !canModerateContent.value) return
  pending.value = true
  errorMessage.value = ''
  try {
    posts.value = await listModeratedCommunityPosts(accessToken.value)
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось загрузить скрытые публикации'
  }
  finally {
    pending.value = false
  }
}

const restore = async (post: ModeratedCommunityPostDto) => {
  if (!accessToken.value || busyId.value) return
  busyId.value = post.id
  errorMessage.value = ''
  notice.value = ''
  try {
    await restoreCommunityPost(accessToken.value, post.id)
    posts.value = posts.value.filter(item => item.id !== post.id)
    notice.value = `Публикация «${post.title}» восстановлена.`
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось восстановить публикацию'
  }
  finally {
    busyId.value = ''
  }
}

watch([accessToken, canModerateContent], load, { immediate: true })
useSeoMeta({ title: 'Скрытые публикации — Молитва воина Христова' })
</script>

<template>
  <AppShell title="Модерация" active="moderation">
    <ModerationWorkspace
      active-section="posts"
      title="Скрытые публикации"
      description="Контент, снятый модераторами с публичной ленты. Ошибочно скрытую публикацию можно вернуть."
    >
      <p v-if="errorMessage" class="product-message product-message--error" role="alert">{{ errorMessage }}</p>
      <p v-if="notice" class="product-message product-message--success" role="status">{{ notice }}</p>
      <div v-if="pending" class="product-state"><span class="product-spinner" /> Загружаем публикации…</div>
      <div v-else-if="posts.length" class="moderated-posts">
        <article v-for="post in posts" :key="post.id">
          <div>
            <small>{{ post.group.name }} · #{{ post.id }}</small>
            <h3>{{ post.title }}</h3>
            <p>{{ post.body }}</p>
            <em v-if="post.statusReason">Причина: {{ post.statusReason }}</em>
          </div>
          <AppButton variant="secondary" :disabled="Boolean(busyId)" @click="restore(post)">
            {{ busyId === post.id ? 'Восстанавливаем…' : 'Восстановить' }}
          </AppButton>
        </article>
      </div>
      <div v-else class="product-empty-state"><span aria-hidden="true">✓</span><h2>Скрытых публикаций нет</h2></div>
    </ModerationWorkspace>
  </AppShell>
</template>

<style scoped>
.moderated-posts { display: grid; gap: 12px; }
.moderated-posts article { min-width: 0; display: flex; align-items: center; justify-content: space-between; gap: 18px; padding: 18px; border: 1px solid var(--border-default); border-radius: 4px; background: var(--bg-surface); }
.moderated-posts article > div { min-width: 0; }
.moderated-posts h3 { margin: 5px 0; overflow-wrap: anywhere; }
.moderated-posts p { display: -webkit-box; margin: 0 0 6px; overflow: hidden; color: var(--text-secondary); overflow-wrap: anywhere; -webkit-box-orient: vertical; -webkit-line-clamp: 3; }
.moderated-posts small, .moderated-posts em { color: var(--text-secondary); font-size: 12px; }
@media (max-width: 640px) { .moderated-posts article { align-items: stretch; flex-direction: column; } }
</style>
