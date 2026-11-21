<script setup lang="ts">
const props = withDefaults(defineProps<{
  title: string
  sharePath: string
  commentsHidden?: boolean
  canModerateComments?: boolean
  canEdit?: boolean
  canDelete?: boolean
  removeLabel?: string
  busy?: boolean
}>(), {
  commentsHidden: false,
  canModerateComments: false,
  canEdit: false,
  canDelete: false,
  removeLabel: 'Удалить публикацию',
  busy: false,
})

const emit = defineEmits<{
  edit: []
  delete: []
  toggleComments: [hidden: boolean]
  shared: [message: string]
}>()

const menu = ref<HTMLDetailsElement | null>(null)

const closeMenu = () => {
  menu.value?.removeAttribute('open')
}

const copyLink = async (url: string) => {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(url)
      return
    }
    catch {
      // Fall through to the selection-based copy for restricted browser contexts.
    }
  }
  const input = document.createElement('textarea')
  input.value = url
  input.style.position = 'fixed'
  input.style.opacity = '0'
  document.body.append(input)
  input.select()
  document.execCommand('copy')
  input.remove()
}

const sharePost = async () => {
  closeMenu()
  const url = new URL(props.sharePath, window.location.origin).toString()
  if (navigator.share) {
    try {
      await navigator.share({ title: props.title, url })
      emit('shared', 'Публикация отправлена')
      return
    }
    catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
    }
  }
  await copyLink(url)
  emit('shared', 'Ссылка на публикацию скопирована')
}

const toggleComments = () => {
  closeMenu()
  emit('toggleComments', !props.commentsHidden)
}

const deletePost = () => {
  closeMenu()
  emit('delete')
}

const editPost = () => {
  closeMenu()
  emit('edit')
}
</script>

<template>
  <details ref="menu" class="post-actions">
    <summary aria-label="Действия с публикацией" title="Действия с публикацией">•••</summary>
    <div class="post-actions__menu" role="menu">
      <button type="button" role="menuitem" @click="sharePost">
        <span aria-hidden="true">↗</span> Поделиться
      </button>
      <button v-if="props.canEdit" type="button" role="menuitem" :disabled="props.busy" @click="editPost">
        <span aria-hidden="true">✎</span> Редактировать
      </button>
      <button
        v-if="props.canModerateComments"
        type="button"
        role="menuitem"
        :disabled="props.busy"
        @click="toggleComments"
      >
        <span aria-hidden="true">◌</span> {{ props.commentsHidden ? 'Показать комментарии' : 'Скрыть комментарии' }}
      </button>
      <button
        v-if="props.canDelete"
        class="post-actions__danger"
        type="button"
        role="menuitem"
        :disabled="props.busy"
        @click="deletePost"
      >
        <span aria-hidden="true">×</span> {{ props.removeLabel }}
      </button>
    </div>
  </details>
</template>
