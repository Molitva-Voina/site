<script setup lang="ts">
import {
  createCommunityPostComment,
  deleteCommunityPostComment,
  getCommunityPostComments,
  hideCommunityPostComment,
  setCommunityPostLike,
} from '~/shared/api/community'
import type { CommunityCommentDto, CommunityPostDto } from '~/shared/api/types'

const props = withDefaults(defineProps<{
  post: CommunityPostDto
  accessToken?: string | null
  currentUserId?: string
  canComment?: boolean
  canDeleteAnyComments?: boolean
  canModerateComments?: boolean
  expanded?: boolean
}>(), {
  accessToken: null,
  currentUserId: '',
  canComment: false,
  canDeleteAnyComments: false,
  canModerateComments: false,
  expanded: false,
})

const commentsOpen = ref(props.expanded)
const comments = ref<CommunityCommentDto[]>([])
const commentsLoaded = ref(false)
const commentsPending = ref(false)
const nextCursor = ref<string | null>(null)
const actionPendingId = ref('')
const likePending = ref(false)
const commentBody = ref('')
const commentWebsite = ref('')
const errorMessage = ref('')
const liked = ref(Boolean(props.post.likedByMe))
const likeCount = ref(props.post.likeCount || 0)
const commentCount = ref(props.post.commentCount || 0)
const { requireAuth } = useAuthRequired()

const formatDate = (value: string) => new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  timeZone: 'Europe/Moscow',
}).format(new Date(value))

const isOwnComment = (comment: CommunityCommentDto) => String(comment.author.id) === props.currentUserId
const canDeleteComment = (comment: CommunityCommentDto) => isOwnComment(comment) || props.canDeleteAnyComments
const canHideComment = (comment: CommunityCommentDto) => !canDeleteComment(comment) && props.canModerateComments

const loadComments = async (append = false) => {
  if (props.post.commentsHidden || commentsPending.value) return
  commentsPending.value = true
  errorMessage.value = ''
  try {
    const result = await getCommunityPostComments(props.post.id, props.accessToken, {
      ...(append && nextCursor.value ? { cursor: nextCursor.value } : {}),
    })
    comments.value = append ? [...comments.value, ...result.items] : result.items
    nextCursor.value = result.nextCursor
    commentsLoaded.value = true
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось загрузить комментарии'
  }
  finally {
    commentsPending.value = false
  }
}

const toggleComments = async () => {
  commentsOpen.value = !commentsOpen.value
  if (commentsOpen.value && !commentsLoaded.value) await loadComments()
}

const toggleLike = async () => {
  if (!props.accessToken || likePending.value) return
  likePending.value = true
  errorMessage.value = ''
  try {
    const result = await setCommunityPostLike(props.accessToken, props.post.id, !liked.value)
    liked.value = result.liked
    likeCount.value = result.likeCount
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось изменить отметку'
  }
  finally {
    likePending.value = false
  }
}

const submitComment = async () => {
  const body = commentBody.value.trim()
  if (!props.accessToken || !props.canComment || !props.post.commentsAllowed || !body || commentsPending.value) return
  commentsPending.value = true
  errorMessage.value = ''
  try {
    await createCommunityPostComment(props.accessToken, props.post.id, body, commentWebsite.value)
    commentBody.value = ''
    commentCount.value += 1
    commentsLoaded.value = false
    nextCursor.value = null
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось отправить комментарий'
  }
  finally {
    commentsPending.value = false
  }
  await loadComments()
}

const moderateComment = async (comment: CommunityCommentDto) => {
  if (!props.accessToken || actionPendingId.value) return
  const remove = canDeleteComment(comment)
  if (!remove && !canHideComment(comment)) return
  actionPendingId.value = comment.id
  errorMessage.value = ''
  try {
    if (remove) await deleteCommunityPostComment(props.accessToken, comment.id)
    else await hideCommunityPostComment(props.accessToken, comment.id)
    comments.value = comments.value.filter(item => item.id !== comment.id)
    commentCount.value = Math.max(0, commentCount.value - 1)
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось обработать комментарий'
  }
  finally {
    actionPendingId.value = ''
  }
}

watch(() => props.post.commentsHidden, (hidden) => {
  if (hidden) commentsOpen.value = false
})

if (props.expanded) void loadComments()
</script>

<template>
  <section class="post-engagement" :aria-label="`Реакции и комментарии к публикации ${props.post.title}`">
    <div class="post-engagement__bar">
      <button
        v-if="props.accessToken"
        class="post-engagement__action"
        :class="{ active: liked }"
        type="button"
        :disabled="likePending"
        :aria-pressed="liked"
        @click="toggleLike"
      >
        <span aria-hidden="true">{{ liked ? '♥' : '♡' }}</span> {{ likeCount }}
        <span class="post-engagement__label">{{ liked ? 'Нравится' : 'Отметить' }}</span>
      </button>
      <button v-else class="post-engagement__action" type="button" @click="requireAuth({ reason: 'Войдите или зарегистрируйтесь, чтобы поставить отметку публикации.', action: 'post-like' })">
        <span aria-hidden="true">♡</span> {{ likeCount }} <span class="post-engagement__label">Нравится</span>
      </button>
      <button
        class="post-engagement__action"
        type="button"
        :disabled="props.post.commentsHidden"
        :aria-expanded="commentsOpen"
        @click="toggleComments"
      >
        <span aria-hidden="true">◌</span> {{ commentCount }}
        <span class="post-engagement__label">Комментарии</span>
      </button>
    </div>

    <p v-if="props.post.commentsHidden" class="post-engagement__notice">Комментарии скрыты модератором.</p>
    <div v-else-if="commentsOpen" class="post-comments">
      <form v-if="props.canComment && props.accessToken && props.post.commentsAllowed" class="post-comment-form" @submit.prevent="submitComment">
        <label class="form-honeypot" aria-hidden="true">Сайт<input v-model="commentWebsite" name="website_url" tabindex="-1" autocomplete="off"></label>
        <label :for="`comment-${props.post.id}`">Ваш комментарий</label>
        <textarea
          :id="`comment-${props.post.id}`"
          v-model="commentBody"
          rows="3"
          maxlength="5000"
          placeholder="Напишите по теме публикации…"
          :disabled="commentsPending"
        />
        <AppButton type="submit" :disabled="commentsPending || !commentBody.trim()">
          {{ commentsPending ? 'Отправляем…' : 'Отправить' }}
        </AppButton>
      </form>
      <p v-else-if="!props.post.commentsAllowed" class="post-engagement__notice">В этом сообществе новые комментарии отключены.</p>
      <p v-else-if="!props.accessToken" class="post-engagement__notice">
        <button type="button" class="post-engagement__auth-link" @click="requireAuth({ reason: 'Войдите или зарегистрируйтесь, чтобы оставить комментарий.', action: 'post-comment' })">Войдите</button>, чтобы оставить комментарий.
      </p>
      <p v-else class="post-engagement__notice">Подпишитесь на сообщество, чтобы комментировать.</p>

      <p v-if="errorMessage" class="product-message product-message--error" role="alert">{{ errorMessage }}</p>
      <div v-if="commentsPending && !commentsLoaded" class="post-comments__state"><span class="product-spinner" /> Загружаем…</div>
      <div v-else-if="comments.length" class="post-comments__list">
        <article v-for="comment in comments" :key="comment.id" class="post-comment">
          <span class="post-comment__avatar" aria-hidden="true">
            <img v-if="comment.author.avatarUrl" :src="comment.author.avatarUrl" alt="">
            <b v-else>{{ comment.author.displayName.slice(0, 1).toUpperCase() }}</b>
          </span>
          <div>
            <header>
              <strong>{{ comment.author.displayName }}</strong>
              <time :datetime="comment.createdAt">{{ formatDate(comment.createdAt) }}</time>
            </header>
            <p>{{ comment.body }}</p>
          </div>
          <button
            v-if="canDeleteComment(comment) || canHideComment(comment)"
            class="post-comment__moderate"
            type="button"
            :disabled="actionPendingId === comment.id"
            @click="moderateComment(comment)"
          >
            {{ canDeleteComment(comment) ? 'Удалить' : 'Скрыть' }}
          </button>
        </article>
        <button
          v-if="nextCursor"
          class="post-comments__more"
          type="button"
          :disabled="commentsPending"
          @click="loadComments(true)"
        >
          {{ commentsPending ? 'Загружаем…' : 'Показать ещё комментарии' }}
        </button>
      </div>
      <p v-else-if="commentsLoaded" class="post-comments__state">Комментариев пока нет.</p>
    </div>
    <p v-if="errorMessage && !commentsOpen" class="product-message product-message--error" role="alert">{{ errorMessage }}</p>
  </section>
</template>

<style scoped>
.post-engagement__auth-link { min-height: 44px; padding: 0 4px; border: 0; background: transparent; color: var(--accent); font: inherit; font-weight: 700; text-decoration: underline; cursor: pointer; }
</style>
