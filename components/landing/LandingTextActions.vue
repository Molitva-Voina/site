<script setup lang="ts">
defineProps<{
  activeTextIsEmoji: boolean
  activeTextDeletable: boolean
  textDirty: boolean
  textMenuOpen: boolean
  textEmojiPickerOpen: boolean
  controlsStyle: { top: string, left: string }
  emojiOptions: string[]
}>()
const emit = defineEmits<{
  enter: []
  leave: []
  focus: []
  save: []
  remove: []
  upload: []
  toggleEmoji: []
  close: []
  toggleMenu: []
  chooseEmoji: [emoji: string]
}>()
</script>

<template>
  <div
    class="inline-text-actions"
    :class="{ 'inline-actions--open': textMenuOpen, 'inline-text-actions--icon': activeTextIsEmoji }"
    data-editor-ui="true"
    :style="controlsStyle"
    aria-label="Действия с текстовым полем"
    @mouseenter="emit('enter')"
    @mouseleave="emit('leave')"
  >
    <div class="inline-action-menu">
      <button
        class="inline-icon-button"
        type="button"
        aria-label="Редактировать текст"
        title="Редактировать текст"
        @mousedown.prevent="emit('focus')"
      >
        <img src="/icons/edit.svg" alt="" width="20" height="20">
      </button>
      <button
        class="inline-icon-button"
        type="button"
        aria-label="Сохранить текст"
        title="Сохранить текст"
        :disabled="!textDirty"
        @mousedown.prevent
        @click="emit('save')"
      >
        <img src="/icons/save.svg" alt="" width="20" height="20">
      </button>
      <button
        v-if="activeTextDeletable"
        class="inline-icon-button inline-icon-button--danger"
        type="button"
        aria-label="Удалить пункт"
        title="Удалить пункт"
        @mousedown.prevent
        @click="emit('remove')"
      >
        <img src="/icons/delete.svg" alt="" width="20" height="20">
      </button>
      <button
        v-if="activeTextIsEmoji"
        class="inline-icon-button"
        type="button"
        aria-label="Загрузить изображение"
        title="Загрузить изображение"
        @mousedown.prevent
        @click="emit('upload')"
      >
        <img src="/icons/image-edit.svg" alt="" width="20" height="20">
      </button>
      <button
        v-if="activeTextIsEmoji"
        class="inline-icon-button inline-icon-button--glyph"
        type="button"
        aria-label="Поставить эмодзи"
        title="Поставить эмодзи"
        :aria-expanded="textEmojiPickerOpen"
        @mousedown.prevent
        @click="emit('toggleEmoji')"
      >😊</button>
      <button
        v-if="activeTextIsEmoji"
        class="inline-icon-button inline-icon-button--glyph"
        type="button"
        aria-label="Закрыть панель"
        title="Закрыть панель"
        @mousedown.prevent
        @click="emit('close')"
      >×</button>
    </div>
    <button
      class="inline-icon-button inline-more-button"
      type="button"
      aria-label="Действия с текстом"
      title="Действия с текстом"
      :aria-expanded="textMenuOpen"
      @mousedown.prevent
      @click="emit('toggleMenu')"
    >
      <span class="inline-more-icon" aria-hidden="true" />
    </button>
    <div v-if="activeTextIsEmoji && textEmojiPickerOpen" class="inline-emoji-picker" role="dialog" aria-label="Выбор эмодзи">
      <strong>Выберите эмодзи</strong>
      <div class="inline-emoji-picker__grid">
        <button
          v-for="emoji in emojiOptions"
          :key="emoji"
          type="button"
          :aria-label="`Поставить ${emoji}`"
          @mousedown.prevent
          @click="emit('chooseEmoji', emoji)"
        >{{ emoji }}</button>
      </div>
    </div>
  </div>
</template>
