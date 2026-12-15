<script setup lang="ts">
import type { CommunityPostDto } from '~/shared/api/types'

const props = defineProps<{
  post: CommunityPostDto | null
  postPending: boolean
  postSaveVersion: number
  actionError: string
}>()
const emit = defineEmits<{
  close: []
  publishPost: [payload: { title: string, body: string, image?: File }]
  updatePost: [payload: { postId: string, title: string, body: string }]
}>()
const postDialog = ref<HTMLDialogElement | null>(null)
const close = () => {
  if (!props.postPending) emit('close')
}
watch(() => props.postSaveVersion, () => emit('close'))
onBeforeUnmount(() => postDialog.value?.close())

const postForm = reactive({ title: props.post?.title ?? '', body: props.post?.body ?? '' })
const editingPostId = props.post?.id
const postImage = ref<File | null>(null)
const postImagePreview = ref('')
const publishPost = () => {
  const title = postForm.title.trim()
  const body = postForm.body.trim()
  if (props.postPending || !title || !body) return
  if (editingPostId) emit('updatePost', { postId: editingPostId, title, body })
  else emit('publishPost', { title, body, ...(postImage.value ? { image: postImage.value } : {}) })
}

const setPostImage = (event: Event) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  if (postImagePreview.value) URL.revokeObjectURL(postImagePreview.value)
  postImage.value = file
  postImagePreview.value = URL.createObjectURL(file)
  input.value = ''
}

const clearPostImage = () => {
  if (postImagePreview.value) URL.revokeObjectURL(postImagePreview.value)
  postImage.value = null
  postImagePreview.value = ''
}

onMounted(() => postDialog.value?.showModal())
onBeforeUnmount(clearPostImage)
</script>

<template>
  <dialog ref="postDialog" @cancel.prevent="close" class="product-dialog post-dialog" aria-labelledby="post-dialog-title">
    <form class="product-form community-post-form" @submit.prevent="publishPost">
      <header>
        <div><p>{{ editingPostId ? 'публикация' : 'новая запись' }}</p><h2 id="post-dialog-title">{{ editingPostId ? 'Редактировать публикацию' : 'Создать публикацию' }}</h2></div>
        <button type="button" aria-label="Закрыть" :disabled="props.postPending" @click="close">×</button>
      </header>
      <label for="community-post-title">
        <span>Заголовок</span>
        <input id="community-post-title" v-model="postForm.title" required maxlength="200" autofocus placeholder="Тема публикации">
      </label>
      <label for="community-post">
        <span>Сообщение</span>
        <textarea id="community-post" v-model="postForm.body" required maxlength="50000" rows="7" placeholder="Поделитесь новостью или молитвенным намерением…" />
      </label>
      <div v-if="!editingPostId && postImagePreview" class="community-composer__preview">
        <img :src="postImagePreview" alt="Предпросмотр фотографии публикации">
        <button type="button" aria-label="Убрать фотографию" @click="clearPostImage">×</button>
      </div>
      <label v-if="!editingPostId" class="image-picker">
        <input class="visually-hidden" type="file" accept="image/jpeg,image/png,image/webp" :disabled="props.postPending" @change="setPostImage">
        <span aria-hidden="true">＋</span>{{ postImage ? 'Заменить фотографию' : 'Добавить фотографию' }}
      </label>
      <small v-else>Вложения сохранятся без изменений.</small>
      <p v-if="props.actionError" class="product-message product-message--error" role="alert">{{ props.actionError }}</p>
      <footer>
        <AppButton variant="secondary" :disabled="props.postPending" @click="close">Отмена</AppButton>
        <AppButton type="submit" :disabled="props.postPending || !postForm.title.trim() || !postForm.body.trim()">{{ props.postPending ? 'Сохраняем…' : editingPostId ? 'Сохранить' : 'Опубликовать' }}</AppButton>
      </footer>
    </form>
  </dialog>
</template>
