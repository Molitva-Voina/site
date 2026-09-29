<script setup lang="ts">
const props = defineProps<{
  modelValue: string
  disabled?: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const editor = ref<HTMLElement | null>(null)
let savedRange: Range | null = null

const syncFromModel = () => {
  if (editor.value && editor.value.innerHTML !== props.modelValue) editor.value.innerHTML = props.modelValue
}

watch(() => props.modelValue, syncFromModel)
onMounted(syncFromModel)

const emitValue = () => {
  if (!editor.value) return
  emit('update:modelValue', editor.value.innerHTML)
  captureSelection()
}

const captureSelection = () => {
  if (!editor.value) return
  const selection = window.getSelection()
  if (!selection?.rangeCount) return
  const range = selection.getRangeAt(0)
  if (editor.value.contains(range.commonAncestorContainer)) savedRange = range.cloneRange()
}

const restoreSelection = () => {
  editor.value?.focus()
  if (!savedRange) return
  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(savedRange)
}

const command = (name: string, value?: string) => {
  if (props.disabled) return
  restoreSelection()
  document.execCommand('styleWithCSS', false, 'true')
  document.execCommand(name, false, value)
  emitValue()
}

const setBlock = (event: Event) => {
  const value = (event.target as HTMLSelectElement).value
  command('formatBlock', value)
}

const setFont = (event: Event) => {
  const value = (event.target as HTMLSelectElement).value
  command('fontName', value)
}

const setFontSize = (event: Event) => {
  if (!editor.value || props.disabled) return
  const size = (event.target as HTMLSelectElement).value
  restoreSelection()
  document.execCommand('styleWithCSS', false, 'false')
  document.execCommand('fontSize', false, '7')
  for (const font of editor.value.querySelectorAll<HTMLFontElement>('font[size="7"]')) {
    const span = document.createElement('span')
    span.style.fontSize = `${size}px`
    while (font.firstChild) span.append(font.firstChild)
    font.replaceWith(span)
  }
  document.execCommand('styleWithCSS', false, 'true')
  emitValue()
}

const addLink = () => {
  const href = window.prompt('Введите адрес ссылки (https://… или /страница)')?.trim()
  if (!href) return
  if (!/^(https?:\/\/|mailto:|\/|#)/i.test(href)) {
    window.alert('Используйте ссылку с http://, https://, mailto:, / или #.')
    return
  }
  command('createLink', href)
}

const insertPlainText = (text: string) => {
  if (props.disabled || !text) return
  restoreSelection()
  document.execCommand('insertText', false, text)
  emitValue()
}

const pastePlainText = (event: ClipboardEvent) => insertPlainText(event.clipboardData?.getData('text/plain') || '')
</script>

<template>
  <div class="rich-text-editor" :class="{ 'rich-text-editor--disabled': disabled }">
    <div class="rich-text-editor__toolbar" role="toolbar" aria-label="Форматирование текста">
      <label>
        <span class="visually-hidden">Стиль блока</span>
        <select :disabled="disabled" aria-label="Стиль блока" @pointerdown="captureSelection" @change="setBlock">
          <option value="p">Абзац</option>
          <option value="h2">Заголовок</option>
          <option value="h3">Подзаголовок</option>
          <option value="blockquote">Цитата</option>
        </select>
      </label>
      <label>
        <span class="visually-hidden">Шрифт</span>
        <select :disabled="disabled" aria-label="Шрифт" @pointerdown="captureSelection" @change="setFont">
          <option value="EB Garamond">EB Garamond</option>
          <option value="Georgia">Georgia</option>
          <option value="Inter">Inter</option>
          <option value="Arial">Arial</option>
          <option value="Times New Roman">Times New Roman</option>
        </select>
      </label>
      <label>
        <span class="visually-hidden">Размер текста</span>
        <select :disabled="disabled" aria-label="Размер текста" @pointerdown="captureSelection" @change="setFontSize">
          <option v-for="size in [14, 16, 18, 20, 24, 28, 32, 36]" :key="size" :value="size">{{ size }} px</option>
        </select>
      </label>
      <span class="rich-text-editor__separator" aria-hidden="true" />
      <button type="button" title="Полужирный" aria-label="Полужирный" :disabled="disabled" @mousedown.prevent @click="command('bold')"><strong>Ж</strong></button>
      <button type="button" title="Курсив" aria-label="Курсив" :disabled="disabled" @mousedown.prevent @click="command('italic')"><em>К</em></button>
      <button type="button" title="Подчёркнутый" aria-label="Подчёркнутый" :disabled="disabled" @mousedown.prevent @click="command('underline')"><u>Ч</u></button>
      <button type="button" title="Маркированный список" aria-label="Маркированный список" :disabled="disabled" @mousedown.prevent @click="command('insertUnorderedList')">•</button>
      <button type="button" title="Нумерованный список" aria-label="Нумерованный список" :disabled="disabled" @mousedown.prevent @click="command('insertOrderedList')">1.</button>
      <button type="button" title="Добавить ссылку" aria-label="Добавить ссылку" :disabled="disabled" @mousedown.prevent @click="addLink">↗</button>
      <button type="button" title="Убрать ссылку" aria-label="Убрать ссылку" :disabled="disabled" @mousedown.prevent @click="command('unlink')">×↗</button>
      <button type="button" title="Очистить форматирование" aria-label="Очистить форматирование" :disabled="disabled" @mousedown.prevent @click="command('removeFormat')">Tx</button>
      <span class="rich-text-editor__separator" aria-hidden="true" />
      <button type="button" title="Отменить" aria-label="Отменить" :disabled="disabled" @mousedown.prevent @click="command('undo')">↶</button>
      <button type="button" title="Повторить" aria-label="Повторить" :disabled="disabled" @mousedown.prevent @click="command('redo')">↷</button>
    </div>
    <div
      ref="editor"
      class="rich-text-editor__surface prayer-rich-text"
      :contenteditable="disabled ? 'false' : 'true'"
      role="textbox"
      aria-multiline="true"
      aria-label="Текст молитвы"
      spellcheck="true"
      @input="emitValue"
      @focus="captureSelection"
      @keyup="captureSelection"
      @mouseup="captureSelection"
      @paste.prevent="pastePlainText"
      @drop.prevent
    />
  </div>
</template>
