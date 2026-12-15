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
</script>

<template>
  <AppDropdown class="post-actions" label="Действия с публикацией" :min-width="260" compact>
    <button type="button" @click="sharePost">
      <span aria-hidden="true">↗</span> Поделиться
    </button>
    <button v-if="props.canEdit" type="button" :disabled="props.busy" @click="emit('edit')">
      <span aria-hidden="true">✎</span> Редактировать
    </button>
    <button
      v-if="props.canModerateComments"
      type="button"
      :disabled="props.busy"
      @click="emit('toggleComments', !props.commentsHidden)"
    >
      <span aria-hidden="true">◌</span> {{ props.commentsHidden ? 'Показать комментарии' : 'Скрыть комментарии' }}
    </button>
    <button
      v-if="props.canDelete"
      class="app-dropdown__danger"
      type="button"
      :disabled="props.busy"
      @click="emit('delete')"
    >
      <span aria-hidden="true">×</span> {{ props.removeLabel }}
    </button>
  </AppDropdown>
</template>
