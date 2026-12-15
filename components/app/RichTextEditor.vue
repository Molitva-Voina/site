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
  // Focusing the editor can synchronously replace the selection with a caret.
  const range = savedRange?.cloneRange()
  editor.value?.focus({ preventScroll: true })
  if (!range || !editor.value?.contains(range.commonAncestorContainer)) return
  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
}

const command = (name: string, value?: string) => {
  if (props.disabled) return
  restoreSelection()
  document.execCommand('styleWithCSS', false, 'true')
  document.execCommand(name, false, value)
  emitValue()
}

const block = ref('p')
const font = ref('EB Garamond')
const fontSize = ref(14)
const blockOptions = [
  { value: 'p', label: 'Абзац' },
  { value: 'h2', label: 'Заголовок' },
  { value: 'h3', label: 'Подзаголовок' },
  { value: 'blockquote', label: 'Цитата' },
]
const fontOptions = ['EB Garamond', 'Georgia', 'Inter', 'Arial', 'Times New Roman'].map(value => ({ value, label: value }))
const sizeOptions = [14, 16, 18, 20, 24, 28, 32, 36].map(value => ({ value, label: `${value} px` }))

const setFontSize = (size: number) => {
  if (!editor.value || props.disabled) return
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
      <AppSelect
        v-model="block" label="Стиль блока" hide-label :options="blockOptions" :disabled="disabled"
        @update:model-value="command('formatBlock', $event)"
      />
      <AppSelect
        v-model="font" label="Шрифт" hide-label :options="fontOptions" :disabled="disabled"
        @update:model-value="command('fontName', $event)"
      />
      <AppSelect
        v-model="fontSize" label="Размер текста" hide-label :options="sizeOptions" :disabled="disabled"
        @update:model-value="setFontSize"
      />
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
      @blur="captureSelection"
      @keyup="captureSelection"
      @mouseup="captureSelection"
      @paste.prevent="pastePlainText"
      @drop.prevent
    />
  </div>
</template>
