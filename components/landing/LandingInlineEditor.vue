<script setup lang="ts">
import { createImageControls, emojiOptions, type ImageBinding } from '~/shared/landing/image-controls'

interface StoredEntry {
  kind: 'text' | 'image'
  value?: string
  assetId?: string
}

interface TextBinding {
  element: HTMLElement
  key: string
  savedValue: string
}

const props = defineProps<{
  rootId: string
  editable: boolean
}>()

const editor = useLandingEditor()
const activeText = shallowRef<TextBinding | null>(null)
const pendingImage = shallowRef<ImageBinding | null>(null)
const pendingTextIconImage = shallowRef<TextBinding | null>(null)
const textDirty = ref(false)
const textMenuOpen = ref(false)
const textEmojiPickerOpen = ref(false)
const textControlsVisible = ref(false)
const controlsStyle = ref({ top: '0px', left: '0px' })
const fileInput = ref<HTMLInputElement | null>(null)
const message = ref<string | null>(null)

const decorated = new WeakSet<HTMLElement>()
const textBindings = new Map<HTMLElement, TextBinding>()
const imageBindings = new Map<HTMLElement, ImageBinding>()
const assetUrlCache = new Map<string, Promise<string | null>>()
const textCleanups: Array<() => void> = []
let rootElement: HTMLElement | null = null
let observer: MutationObserver | null = null
let storedEntries: Record<string, StoredEntry> = {}
let messageTimer: number | undefined
let hideTextControlsTimer: number | undefined

const activeTextDeletable = computed(() => activeText.value?.element.dataset.editorDeletable === 'role-point')
const isEmojiTextKey = (key: string) => /^text:content\.(features|community|spiritual)\.items\.[a-z][a-z0-9-]{1,79}\.icon$/.test(key)
const activeTextIsEmoji = computed(() => isEmojiTextKey(activeText.value?.key || ''))
const directTextNodes = (element: HTMLElement) => Array.from(element.childNodes)
  .filter((node): node is Text => node.nodeType === Node.TEXT_NODE && Boolean(node.nodeValue?.trim()))

const readText = (element: HTMLElement) => directTextNodes(element)
  .map(node => node.nodeValue?.trim() || '')
  .filter(Boolean)
  .join(' ')

const writeText = (element: HTMLElement, value: string) => {
  const nodes = directTextNodes(element)
  if (!nodes.length) return
  nodes[0]!.nodeValue = value
  nodes.slice(1).forEach((node) => { node.nodeValue = '' })
}

const nonEmptyStoredText = (entry: StoredEntry | undefined) => entry?.kind === 'text'
  && typeof entry.value === 'string'
  && entry.value.trim()
    ? entry.value.trim()
    : null

const showMessage = (value: string) => {
  message.value = value
  window.clearTimeout(messageTimer)
  messageTimer = window.setTimeout(() => { message.value = null }, 4000)
}

const loadEntries = () => {
  storedEntries = Object.fromEntries(
    Object.entries(editor.entries.value).map(([key, entry]) => [key, { ...entry }]),
  )
}

const currentEntries = () => Object.fromEntries(
  Object.entries(editor.entries.value).map(([key, entry]) => [key, { ...entry }]),
)

const persistCurrentContent = async (successMessage = 'Изменение сохранено в черновик') => {
  try {
    await editor.save()
    showMessage(successMessage)
    return true
  }
  catch (error) {
    showMessage(error instanceof Error ? error.message : 'Не удалось сохранить изменение')
    return false
  }
}

const persistEntries = async (
  entries: Record<string, StoredEntry>,
  successMessage = 'Изменение сохранено в черновик',
) => {
  editor.setEntries(entries)
  return await persistCurrentContent(successMessage)
}

const elementPath = (element: HTMLElement) => {
  if (element.dataset.editorKey) return element.dataset.editorKey
  if (element.id) return `${element.tagName.toLowerCase()}#${element.id}`

  const parts: string[] = []
  let current: HTMLElement | null = element
  while (current && current !== rootElement) {
    const parent: HTMLElement | null = current.parentElement
    const siblings = parent
      ? Array.from(parent.children).filter(child => child.tagName === current!.tagName)
      : []
    const position = Math.max(0, siblings.indexOf(current)) + 1
    parts.unshift(`${current.tagName.toLowerCase()}:nth-of-type(${position})`)
    current = parent
  }
  return parts.join('>')
}

const entryKey = (kind: StoredEntry['kind'], element: HTMLElement) => `${kind}:${elementPath(element)}`

const positionTextControls = (binding: TextBinding) => {
  const rect = binding.element.getBoundingClientRect()
  const actionCount = activeTextDeletable.value ? 3 : 2
  const width = textMenuOpen.value ? 49 + actionCount * 39 : 44
  controlsStyle.value = {
    top: `${Math.max(8, rect.top - 14)}px`,
    left: `${Math.min(window.innerWidth - width - 8, Math.max(8, rect.right - width))}px`,
  }
}

const activateText = (binding: TextBinding) => {
  window.clearTimeout(hideTextControlsTimer)
  if (activeText.value?.element !== binding.element) {
    textMenuOpen.value = isEmojiTextKey(binding.key)
    textEmojiPickerOpen.value = false
  }
  activeText.value = binding
  textControlsVisible.value = true
  textDirty.value = readText(binding.element) !== binding.savedValue
  positionTextControls(binding)
}

const cancelTextControlsHide = () => window.clearTimeout(hideTextControlsTimer)

const scheduleTextControlsHide = () => {
  if (activeTextIsEmoji.value) return
  window.clearTimeout(hideTextControlsTimer)
  hideTextControlsTimer = window.setTimeout(() => {
    textControlsVisible.value = false
    textMenuOpen.value = false
  }, 160)
}

const closeTextControls = () => {
  textControlsVisible.value = false
  textMenuOpen.value = false
  textEmojiPickerOpen.value = false
}

const toggleTextMenu = async () => {
  textMenuOpen.value = !textMenuOpen.value
  if (!textMenuOpen.value) textEmojiPickerOpen.value = false
  await nextTick()
  if (activeText.value) positionTextControls(activeText.value)
}

const chooseTextEmoji = (emoji: string) => {
  const binding = activeText.value
  if (!binding || !activeTextIsEmoji.value) return
  if (editor.saving.value || editor.publishing.value) editor.markChanged(binding.key)
  writeText(binding.element, emoji)
  activateText(binding)
  textDirty.value = true
  binding.element.classList.add('inline-editable--dirty')
  textEmojiPickerOpen.value = false
}

const saveActiveText = async () => {
  const binding = activeText.value
  if (!binding || !textDirty.value) return

  const wasNew = binding.element.dataset.editorNew === 'true'
  const value = readText(binding.element)
  const entries = currentEntries()
  entries[binding.key] = { kind: 'text', value }
  editor.markChanged(binding.key)
  if (!await persistEntries(entries)) return

  binding.savedValue = value
  if (readText(binding.element) !== value || activeText.value !== binding) return
  textDirty.value = false
  textMenuOpen.value = false
  binding.element.classList.remove('inline-editable--dirty')
  if (wasNew) {
    delete binding.element.dataset.editorNew
    binding.element.dispatchEvent(new CustomEvent('inline-editor-text-saved', { bubbles: true }))
  }
}

const deleteActiveText = async () => {
  const binding = activeText.value
  if (!binding || binding.element.dataset.editorDeletable !== 'role-point') return

  const entries = currentEntries()
  delete entries[binding.key]
  editor.markChanged(binding.key)
  if (!await persistEntries(entries, 'Пункт удалён')) return

  const element = binding.element
  activeText.value = null
  textDirty.value = false
  textMenuOpen.value = false
  textControlsVisible.value = false
  element.dispatchEvent(new CustomEvent('inline-editor-text-deleted', { bubbles: true }))
}

const decorateText = (element: HTMLElement) => {
  if (decorated.has(element) || element.closest('[data-editor-ui], [data-editor-dynamic]')) return
  if (element.matches('.skip-link, [aria-hidden="true"]')) return
  if (!directTextNodes(element).length) return

  decorated.add(element)
  const key = entryKey('text', element)
  const stored = storedEntries[key]
  const storedText = nonEmptyStoredText(stored)
  if (storedText) writeText(element, storedText)
  const isNew = element.dataset.editorNew === 'true' && !storedText
  if (!isNew) delete element.dataset.editorNew

  const binding: TextBinding = {
    element,
    key,
    savedValue: isNew ? '' : storedText || readText(element),
  }
  textBindings.set(element, binding)

  element.dataset.inlineText = key
  element.setAttribute('contenteditable', 'plaintext-only')
  element.setAttribute('role', 'textbox')
  element.setAttribute('spellcheck', 'true')
  element.querySelectorAll<HTMLElement>('*').forEach(child => child.setAttribute('contenteditable', 'false'))

  const onActivate = () => activateText(binding)
  const onInput = () => {
    if (editor.saving.value || editor.publishing.value) editor.markChanged(key)
    activateText(binding)
    element.classList.toggle('inline-editable--dirty', textDirty.value)
  }
  const onKeydown = (event: KeyboardEvent) => {
    if (event.key === 'Enter') event.preventDefault()
  }
  const onDeactivate = () => scheduleTextControlsHide()

  element.addEventListener('mouseenter', onActivate)
  element.addEventListener('mouseleave', onDeactivate)
  element.addEventListener('focus', onActivate)
  element.addEventListener('blur', onDeactivate)
  element.addEventListener('input', onInput)
  element.addEventListener('keydown', onKeydown)
  textCleanups.push(() => {
    element.removeEventListener('mouseenter', onActivate)
    element.removeEventListener('mouseleave', onDeactivate)
    element.removeEventListener('focus', onActivate)
    element.removeEventListener('blur', onDeactivate)
    element.removeEventListener('input', onInput)
    element.removeEventListener('keydown', onKeydown)
    element.removeAttribute('contenteditable')
    element.removeAttribute('role')
    element.removeAttribute('spellcheck')
    delete element.dataset.inlineText
    textBindings.delete(element)
  })
}

const readImage = (element: HTMLElement) => {
  if (element instanceof HTMLImageElement) return element.getAttribute('src') || ''
  return element.dataset.editorCurrent || element.dataset.editorBackground || ''
}

const writeImage = (element: HTMLElement, value: string) => {
  if (element instanceof HTMLImageElement) {
    element.src = value
    return
  }
  element.dataset.editorCurrent = value
  element.style.setProperty('--editor-background-image', `url("${value.replaceAll('"', '%22')}")`)
}

const resolveAssetUrl = (assetId: string) => {
  const cached = assetUrlCache.get(assetId)
  if (cached) return cached
  const request = editor.getAssetPublicUrl(assetId)
    .then(asset => new Promise<string | null>((resolve) => {
      const image = new Image()
      image.addEventListener('load', () => resolve(asset.url), { once: true })
      image.addEventListener('error', () => resolve(null), { once: true })
      image.src = asset.url
    }))
    .catch(() => null)
  assetUrlCache.set(assetId, request)
  return request
}

const applyImageEntry = async (element: HTMLElement, entry: StoredEntry | undefined) => {
  if (entry?.kind !== 'image') return
  if (typeof entry.value === 'string') {
    writeImage(element, entry.value)
    return
  }
  if (entry.assetId) {
    const url = await resolveAssetUrl(entry.assetId)
    if (url) writeImage(element, url)
  }
}

const saveImage = async (binding: ImageBinding) => {
  if (binding.pendingEmoji) {
    const emoji = binding.pendingEmoji
    const entries = currentEntries()
    delete entries[binding.key]
    editor.setEntries(entries)
    editor.setItemEmoji(binding.key, binding.pendingEmoji)
    editor.markChanged(binding.key)
    if (!await persistCurrentContent('Эмодзи сохранён в черновик')) return

    if (binding.pendingEmoji !== emoji) return
    binding.savedValue = emoji
    binding.pendingEmoji = null
    binding.pendingAssetId = null
    binding.saveButton.disabled = true
    binding.host.classList.remove('inline-image-host--emoji-preview')
    delete binding.host.dataset.inlineEmojiPreview
    binding.element.classList.remove('inline-image--dirty')
    return
  }
  if (binding.pendingAssetId) {
    const asset = binding.pendingAssetId
    const entries = currentEntries()
    delete entries[binding.key]
    editor.setEntries(entries)
    editor.setImageAsset(binding.key, binding.pendingAssetId)
    editor.markChanged(binding.key)
    if (!await persistCurrentContent('Изображение сохранено в черновик')) return

    if (binding.pendingAssetId !== asset) return
    binding.savedValue = readImage(binding.element)
    binding.pendingAssetId = null
    binding.pendingEmoji = null
    binding.saveButton.disabled = true
    binding.element.classList.remove('inline-image--dirty')
    return
  }
  const value = readImage(binding.element)
  const entries = currentEntries()
  entries[binding.key] = { kind: 'image', value }
  editor.markChanged(binding.key)
  if (!await persistEntries(entries)) return

  binding.savedValue = value
  binding.saveButton.disabled = true
  binding.element.classList.remove('inline-image--dirty')
}

const requestImage = (binding: ImageBinding) => {
  pendingImage.value = binding
  pendingTextIconImage.value = null
  if (fileInput.value) {
    fileInput.value.value = ''
    fileInput.value.click()
  }
}

const requestTextIconImage = (binding: TextBinding) => {
  pendingTextIconImage.value = binding
  pendingImage.value = null
  if (fileInput.value) {
    fileInput.value.value = ''
    fileInput.value.click()
  }
}

const decorateImage = (element: HTMLElement) => {
  if (decorated.has(element) || element.closest('[data-editor-ui], [data-editor-dynamic]')) return
  decorated.add(element)

  const key = entryKey('image', element)
  const stored = storedEntries[key]
  void applyImageEntry(element, stored)

  const host = element instanceof HTMLImageElement ? element.parentElement : element
  if (!host) return

  host.classList.add('inline-image-host')
  element.classList.add('inline-image')

  const binding = createImageControls({
    element, host, key, requestImage, saveImage, showMessage,
    savedValue: stored?.kind === 'image' && typeof stored.value === 'string' ? stored.value : readImage(element),
    activate: () => imageBindings.forEach(candidate => candidate.controls.classList.remove('inline-actions--open')),
    changed: () => { if (editor.saving.value || editor.publishing.value) editor.markChanged(key) },
  })
  imageBindings.set(element, binding)
}

const clearDynamicDecorations = () => {
  if (!rootElement) return

  rootElement.querySelectorAll<HTMLElement>('[data-editor-dynamic] [data-inline-text]')
    .forEach((element) => {
      if (activeText.value?.element === element) {
        activeText.value = null
        textDirty.value = false
      }
      element.removeAttribute('contenteditable')
      element.removeAttribute('role')
      element.removeAttribute('spellcheck')
      element.classList.remove('inline-editable--dirty')
      delete element.dataset.inlineText
      textBindings.delete(element)
    })

  rootElement.querySelectorAll<HTMLElement>('[data-editor-dynamic] [contenteditable="false"]')
    .forEach(element => element.removeAttribute('contenteditable'))

  imageBindings.forEach((binding, element) => {
    if (!element.closest('[data-editor-dynamic]')) return
    if (pendingImage.value?.element === element) pendingImage.value = null
    binding.dispose()
    element.classList.remove('inline-image', 'inline-image--dirty')
    binding.host.classList.remove('inline-image-host--emoji-preview')
    delete binding.host.dataset.inlineEmojiPreview
    const host = element instanceof HTMLImageElement ? element.parentElement : element
    if (host && !host.querySelector('.inline-image')) host.classList.remove('inline-image-host')
    imageBindings.delete(element)
  })
}

const clearDetachedDecorations = () => {
  textBindings.forEach((binding, element) => {
    if (element.isConnected) return
    if (activeText.value?.element === element) activeText.value = null
    textBindings.delete(element)
  })
  imageBindings.forEach((binding, element) => {
    if (element.isConnected) return
    if (pendingImage.value?.element === element) pendingImage.value = null
    binding.dispose()
    binding.host.classList.remove('inline-image-host--emoji-preview')
    delete binding.host.dataset.inlineEmojiPreview
    imageBindings.delete(element)
  })
}

const optimizeImage = (file: File) => new Promise<File>((resolve, reject) => {
  const reader = new FileReader()
  reader.addEventListener('error', () => reject(new Error('read')))
  reader.addEventListener('load', () => {
    const source = typeof reader.result === 'string' ? reader.result : ''
    if (!source) {
      reject(new Error('empty'))
      return
    }

    const image = new Image()
    image.addEventListener('error', () => reject(new Error('decode')))
    image.addEventListener('load', () => {
      const maxSide = 1200
      const scale = Math.min(1, maxSide / image.naturalWidth, maxSide / image.naturalHeight)
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
      const context = canvas.getContext('2d')
      if (!context) {
        reject(new Error('canvas'))
        return
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      canvas.toBlob((blob) => {
        if (!blob) {
          reject(new Error('encode'))
          return
        }
        const basename = file.name.replace(/\.[^.]+$/, '') || 'landing-image'
        resolve(new File([blob], `${basename}.webp`, { type: 'image/webp' }))
      }, 'image/webp', .74)
    })
    image.src = source
  })
  reader.readAsDataURL(file)
})

const onImageSelected = async (event: Event) => {
  const binding = pendingImage.value
  const textIconBinding = pendingTextIconImage.value
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if ((!binding && !textIconBinding) || !file) return

  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    showMessage('Поддерживаются JPG, PNG и WebP')
    return
  }
  if (file.size > 10_000_000) {
    showMessage('Выберите изображение размером до 10 МБ')
    return
  }

  try {
    showMessage('Загружаем изображение…')
    const optimized = await optimizeImage(file)
    const asset = await editor.uploadImage(optimized)
    const publicAsset = await editor.getAssetPublicUrl(asset.id)
    if (textIconBinding) {
      const imageKey = textIconBinding.key
        .replace(/^text:/, 'image:')
        .replace(/\.icon$/, '.iconAssetId')
      editor.setImageAsset(imageKey, asset.id)
      editor.markChanged(imageKey)
      if (await persistCurrentContent('Изображение сохранено в черновик')) {
        pendingTextIconImage.value = null
        textEmojiPickerOpen.value = false
      }
      return
    }
    if (!binding) return
    if (editor.saving.value || editor.publishing.value) editor.markChanged(binding.key)
    binding.pendingAssetId = asset.id
    binding.pendingEmoji = null
    binding.host.classList.remove('inline-image-host--emoji-preview')
    delete binding.host.dataset.inlineEmojiPreview
    writeImage(binding.element, publicAsset.url)
    binding.saveButton.disabled = false
    binding.element.classList.add('inline-image--dirty')
    showMessage('Изображение загружено. Сохраните изменение.')
  }
  catch (error) {
    const requestError = error as {
      data?: { message?: string, statusMessage?: string }
      message?: string
    }
    showMessage(
      requestError.data?.message
      || requestError.data?.statusMessage
      || requestError.message
      || 'Не удалось обработать выбранное изображение',
    )
  }
}

const applyStoredText = (element: HTMLElement) => {
  if (element.closest('[data-editor-ui], [data-editor-dynamic]')) return
  if (element.matches('.skip-link, [aria-hidden="true"]') || !directTextNodes(element).length) return
  const stored = storedEntries[entryKey('text', element)]
  const storedText = nonEmptyStoredText(stored)
  if (storedText) writeText(element, storedText)
}

const applyStoredImage = (element: HTMLElement) => {
  if (element.closest('[data-editor-ui], [data-editor-dynamic]')) return
  const stored = storedEntries[entryKey('image', element)]
  void applyImageEntry(element, stored)
}

const scan = () => {
  if (!rootElement) return

  clearDetachedDecorations()
  clearDynamicDecorations()
  const semanticDocument = editor.document.value.schemaVersion === 2
  const textSelector = semanticDocument
    ? '[data-editor-key]'
    : 'h1, h2, h3, p, span, strong, small, time, a, button, li, summary, b'
  const imageSelector = semanticDocument
    ? 'img[data-editor-key], [data-editor-background][data-editor-key]'
    : 'img[src^="/images/"], [data-editor-background]'

  if (!props.editable) {
    rootElement.querySelectorAll<HTMLElement>(textSelector)
      .forEach(applyStoredText)
    rootElement.querySelectorAll<HTMLElement>(imageSelector)
      .forEach(applyStoredImage)
    return
  }

  rootElement.querySelectorAll<HTMLElement>(textSelector)
    .forEach(decorateText)

  rootElement.querySelectorAll<HTMLElement>(imageSelector)
    .forEach(decorateImage)
}

const blockInteractiveAction = (event: Event) => {
  const target = event.target as HTMLElement
  if (!target.closest('[data-inline-text]')) return
  event.preventDefault()
  event.stopPropagation()
}

const reposition = () => {
  if (activeText.value) positionTextControls(activeText.value)
}

const stagePendingChanges = () => {
  const entries = currentEntries()
  const pendingAssets: Array<{ key: string, assetId: string }> = []
  const pendingEmojis: Array<{ key: string, emoji: string }> = []
  let changedCount = 0

  textBindings.forEach((binding) => {
    if (binding.element.dataset.editorDeletable === 'role-point') return
    const value = readText(binding.element)
    if (value === binding.savedValue) return
    entries[binding.key] = { kind: 'text', value }
    editor.markChanged(binding.key)
    changedCount += 1
  })

  imageBindings.forEach((binding) => {
    if (binding.pendingEmoji) {
      delete entries[binding.key]
      pendingEmojis.push({ key: binding.key, emoji: binding.pendingEmoji })
      editor.markChanged(binding.key)
      changedCount += 1
      return
    }
    if (!binding.pendingAssetId) return
    delete entries[binding.key]
    pendingAssets.push({ key: binding.key, assetId: binding.pendingAssetId })
    editor.markChanged(binding.key)
    changedCount += 1
  })

  if (changedCount) editor.setEntries(entries)
  pendingAssets.forEach(({ key, assetId }) => editor.setImageAsset(key, assetId))
  pendingEmojis.forEach(({ key, emoji }) => editor.setItemEmoji(key, emoji))
  return changedCount
}

const markPendingChangesSaved = () => {
  textBindings.forEach((binding) => {
    binding.savedValue = readText(binding.element)
    binding.element.classList.remove('inline-editable--dirty')
  })
  imageBindings.forEach((binding) => {
    binding.savedValue = readImage(binding.element)
    binding.pendingAssetId = null
    binding.pendingEmoji = null
    binding.saveButton.disabled = true
    binding.host.classList.remove('inline-image-host--emoji-preview')
    delete binding.host.dataset.inlineEmojiPreview
    binding.element.classList.remove('inline-image--dirty')
  })
  textDirty.value = false
}

defineExpose({ stagePendingChanges, markPendingChangesSaved })

watch(editor.entries, loadEntries, { deep: true })

onMounted(async () => {
  await nextTick()
  rootElement = document.getElementById(props.rootId)
  if (!rootElement) return

  loadEntries()
  scan()
  if (props.editable) {
    rootElement.addEventListener('click', blockInteractiveAction, true)
    window.addEventListener('scroll', reposition, true)
    window.addEventListener('resize', reposition)
  }
  observer = new MutationObserver(scan)
  observer.observe(rootElement, { childList: true, subtree: true })
})

onBeforeUnmount(() => {
  observer?.disconnect()
  textCleanups.forEach(cleanup => cleanup())
  imageBindings.forEach((binding) => {
    binding.dispose()
    binding.element.classList.remove('inline-image', 'inline-image--dirty')
    binding.host.classList.remove('inline-image-host--emoji-preview')
    delete binding.host.dataset.inlineEmojiPreview
  })
  rootElement?.removeEventListener('click', blockInteractiveAction, true)
  window.removeEventListener('scroll', reposition, true)
  window.removeEventListener('resize', reposition)
  window.clearTimeout(messageTimer)
  window.clearTimeout(hideTextControlsTimer)
})
</script>

<template>
  <Teleport to="body">
    <LandingTextActions
      v-if="activeText && textControlsVisible"
      :active-text-is-emoji="activeTextIsEmoji" :active-text-deletable="activeTextDeletable"
      :text-dirty="textDirty" :text-menu-open="textMenuOpen" :text-emoji-picker-open="textEmojiPickerOpen"
      :controls-style="controlsStyle" :emoji-options="emojiOptions"
      @enter="cancelTextControlsHide" @leave="scheduleTextControlsHide" @focus="activeText?.element.focus()"
      @save="saveActiveText" @remove="deleteActiveText" @upload="activeText && requestTextIconImage(activeText)"
      @toggle-emoji="textEmojiPickerOpen = !textEmojiPickerOpen" @close="closeTextControls"
      @toggle-menu="toggleTextMenu" @choose-emoji="chooseTextEmoji"
    />

    <input
      ref="fileInput"
      class="inline-file-input"
      type="file"
      hidden
      accept="image/jpeg,image/png,image/webp"
      data-editor-ui="true"
      @change="onImageSelected"
    >

    <p v-if="message" class="inline-editor-message" data-editor-ui="true" role="status">{{ message }}</p>
  </Teleport>
</template>
