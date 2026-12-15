export interface ImageBinding {
  element: HTMLElement
  host: HTMLElement
  key: string
  savedValue: string
  saveButton: HTMLButtonElement
  controls: HTMLElement
  dispose: () => void
  pendingAssetId: string | null
  pendingEmoji: string | null
}

export const emojiOptions = [
  '☦️', '✝️', '🕊️', '🙏', '🕯️', '⛪', '📖', '🤲',
  '❤️', '💙', '🤍', '💛', '🌿', '🌸', '🌹', '🌻',
  '✨', '🌟', '⭐', '☀️', '🌙', '🔥', '💧', '🌈',
  '🛡️', '⚓', '🔔', '📅', '🏠', '🌍', '🎗️', '🕊',
  '👥', '👤', '🤝', '🙌', '💬', '✍️', '💒', '📜',
  '🌾', '🍇', '🍞', '🐟', '🪔', '🫶', '💐', '🎶',
]

const makeIconButton = (label: string, icon: string) => {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'inline-icon-button'
  button.setAttribute('aria-label', label)
  button.title = label
  const image = document.createElement('img')
  image.src = icon
  image.alt = ''
  image.width = 20
  image.height = 20
  button.append(image)
  return button
}

const makeGlyphButton = (label: string, glyph: string) => {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'inline-icon-button inline-icon-button--glyph'
  button.setAttribute('aria-label', label)
  button.title = label
  button.textContent = glyph
  return button
}

const makeEmojiPicker = (onSelect: (emoji: string) => void) => {
  const picker = document.createElement('div')
  picker.className = 'inline-emoji-picker'
  picker.hidden = true
  picker.setAttribute('role', 'dialog')
  picker.setAttribute('aria-label', 'Выбор эмодзи')
  const title = document.createElement('strong')
  title.textContent = 'Выберите эмодзи'
  const grid = document.createElement('div')
  grid.className = 'inline-emoji-picker__grid'
  emojiOptions.forEach((emoji) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = emoji
    button.setAttribute('aria-label', `Поставить ${emoji}`)
    button.addEventListener('click', () => onSelect(emoji))
    grid.append(button)
  })
  picker.append(title, grid)
  return picker
}

const makeMoreButton = (label: string) => {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'inline-icon-button inline-more-button'
  button.setAttribute('aria-label', label)
  button.setAttribute('aria-expanded', 'false')
  button.title = label
  const icon = document.createElement('span')
  icon.className = 'inline-more-icon'
  icon.setAttribute('aria-hidden', 'true')
  button.append(icon)
  return button
}

interface ImageControls {
  element: HTMLElement
  host: HTMLElement
  key: string
  savedValue: string
  activate: () => void
  changed: () => void
  requestImage: (binding: ImageBinding) => void
  saveImage: (binding: ImageBinding) => Promise<void>
  showMessage: (message: string) => void
}

export const createImageControls = ({
  element, host, key, savedValue, requestImage, saveImage, activate, changed, showMessage,
}: ImageControls) => {
  const controls = document.createElement('div')
  controls.className = 'inline-image-actions'
  controls.dataset.editorUi = 'true'
  const imageLabel = element.dataset.editorImageLabel?.trim()
  if (imageLabel) {
    controls.classList.add('inline-image-actions--prominent', 'inline-actions--open')
    const caption = document.createElement('span')
    caption.className = 'inline-image-actions__label'
    caption.textContent = imageLabel
    controls.append(caption)
  }

  const actionMenu = document.createElement('div')
  actionMenu.className = 'inline-action-menu'
  const moreButton = makeMoreButton('Действия с изображением')
  const replaceButton = makeIconButton('Заменить изображение', '/icons/image-edit.svg')
  const saveButton = makeIconButton('Сохранить изображение', '/icons/save.svg')
  const closeButton = makeGlyphButton('Закрыть панель', '×')
  saveButton.disabled = true
  const supportsEmoji = /^image:content\.(features|community|spiritual)\.items\.[a-z][a-z0-9-]{1,79}\.iconAssetId$/.test(key)
  const emojiButton = supportsEmoji ? makeGlyphButton('Поставить эмодзи', '😊') : null
  actionMenu.append(replaceButton)
  if (emojiButton) actionMenu.append(emojiButton)
  actionMenu.append(saveButton, closeButton)
  controls.append(actionMenu, moreButton)
  moreButton.hidden = true
  document.body.append(controls)

  const binding: ImageBinding = {
    element,
    host,
    key,
    savedValue,
    dispose: () => {
      element.removeEventListener('click', open)
      controls.remove()
    },
    saveButton,
    controls,
    pendingAssetId: null,
    pendingEmoji: null,
  }
  const emojiPicker = supportsEmoji
    ? makeEmojiPicker((emoji) => {
        changed()
        binding.pendingEmoji = emoji
        binding.pendingAssetId = null
        host.dataset.inlineEmojiPreview = emoji
        host.classList.add('inline-image-host--emoji-preview')
        element.classList.add('inline-image--dirty')
        saveButton.disabled = false
        const picker = controls.querySelector<HTMLElement>('.inline-emoji-picker')
        if (picker) picker.hidden = true
        showMessage('Эмодзи выбран. Сохраните изменение.')
      })
    : null
  if (emojiPicker) controls.append(emojiPicker)
  function open(event: Event) {
    event.preventDefault()
    event.stopPropagation()
    activate()
    controls.classList.add('inline-actions--open')
    moreButton.setAttribute('aria-expanded', 'true')
  }
  element.addEventListener('click', open)
  closeButton.addEventListener('click', () => {
    if (emojiPicker) emojiPicker.hidden = true
    controls.classList.remove('inline-actions--open')
    moreButton.setAttribute('aria-expanded', 'false')
  })
  replaceButton.addEventListener('click', () => requestImage(binding))
  emojiButton?.addEventListener('click', () => {
    if (!emojiPicker) return
    emojiPicker.hidden = !emojiPicker.hidden
    controls.classList.add('inline-actions--open')
    moreButton.setAttribute('aria-expanded', 'true')
  })
  saveButton.addEventListener('click', async () => {
    await saveImage(binding)
    if (!imageLabel) {
      controls.classList.remove('inline-actions--open')
      moreButton.setAttribute('aria-expanded', 'false')
    }
  })
  return binding
}
