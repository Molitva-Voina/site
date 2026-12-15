<script setup lang="ts" generic="T extends string | number">
const props = defineProps<{
  label: string
  hideLabel?: boolean
  placeholder?: string
  options: readonly { value: T, label: string, disabled?: boolean }[]
  modelValue: T
  name?: string
  required?: boolean
  disabled?: boolean
}>()
const emit = defineEmits<{
  'update:modelValue': [value: T]
  change: [value: T]
}>()

const id = useId()
const trigger = ref<HTMLButtonElement | null>(null)
const menu = ref<HTMLElement | null>(null)
const open = ref(false)
const active = ref(-1)
const selected = computed(() => props.options.findIndex(item => item.value === props.modelValue))

const invalid = ref(false)
const onInvalid = () => {
  invalid.value = true
  trigger.value?.focus()
}
watch(selected, () => { invalid.value = false })

let prefix = ''
let lastTyped = 0

const close = () => {
  prefix = ''
  open.value = false
  active.value = -1
}

// Keep the popover inside the viewport, including in scrollable dialogs.
const positionMenu = (element: HTMLElement, rect: DOMRect) => {
  const above = rect.top - 12
  const below = window.innerHeight - rect.bottom - 12
  const upwards = below < 280 && above > below
  const width = Math.min(Math.max(rect.width, 192), window.innerWidth - 16)
  Object.assign(element.style, {
    left: `${Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))}px`,
    width: `${width}px`,
    top: upwards ? 'auto' : `${rect.bottom + 4}px`,
    bottom: upwards ? `${window.innerHeight - rect.top + 4}px` : 'auto',
    maxHeight: `${Math.min(280, upwards ? above : below)}px`,
  })
}

const revealActive = () => {
  const list = menu.value
  const option = list?.children[active.value] as HTMLElement | undefined
  if (!list || !option) return
  const bottom = option.offsetTop + option.offsetHeight
  if (option.offsetTop < list.scrollTop) list.scrollTop = option.offsetTop
  else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight
}

watch(open, (visible, _, cleanup) => {
  if (!visible || !trigger.value || !menu.value) return
  const anchor = trigger.value
  const rect = anchor.getBoundingClientRect()
  positionMenu(menu.value, rect)
  menu.value.showPopover?.()
  revealActive()
  const onScroll = (event: Event) => {
    if (event.target === menu.value) return
    // A scroll queued before opening may arrive after the click.
    const current = anchor.getBoundingClientRect()
    if (current.top !== rect.top || current.left !== rect.left) close()
  }
  document.addEventListener('scroll', onScroll, true)
  window.addEventListener('resize', close)
  cleanup(() => {
    document.removeEventListener('scroll', onScroll, true)
    window.removeEventListener('resize', close)
  })
}, { flush: 'post' })

watch(() => [props.disabled, props.options], close)

const show = () => {
  if (props.disabled || !props.options.length) return
  trigger.value?.focus({ preventScroll: true })
  active.value = selected.value
  open.value = true
}

const choose = (index: number) => {
  const item = props.options[index]
  if (!open.value || !item || item.disabled || props.disabled) return
  close()
  const changed = item.value !== props.modelValue
  emit('update:modelValue', item.value)
  if (changed) emit('change', item.value)
}

const highlight = (start: number, step: number) => {
  for (let i = start; i >= 0 && i < props.options.length; i += step) {
    if (props.options[i]?.disabled) continue
    active.value = i
    revealActive()
    return
  }
}

const onKeydown = (event: KeyboardEvent) => {
  const key = event.key
  if (props.disabled || !props.options.length || event.isComposing) return
  if (key === 'Escape' && open.value) {
    event.preventDefault()
    event.stopPropagation()
    close()
  }
  else if (key === 'Enter' || key === ' ') {
    event.preventDefault()
    if (event.repeat) return
    if (!open.value) show()
    else if (active.value >= 0) choose(active.value)
    else close()
  }
  else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) {
    event.preventDefault()
    if (!open.value) show()
    const last = props.options.length - 1
    if (key === 'Home') highlight(0, 1)
    else if (key === 'End') highlight(last, -1)
    else if (key === 'ArrowDown') highlight(active.value + 1, 1)
    else highlight(active.value < 0 ? last : active.value - 1, -1)
  }
  else if (key.length === 1 && !event.ctrlKey && !event.altKey && !event.metaKey) {
    event.preventDefault()
    if (!open.value) show()
    const now = Date.now()
    prefix = (now - lastTyped < 750 ? prefix : '') + key.toLocaleLowerCase('ru')
    lastTyped = now
    const index = props.options.findIndex(item =>
      !item.disabled && item.label.replace(/^[— ]+/, '').toLocaleLowerCase('ru').startsWith(prefix))
    if (index >= 0) highlight(index, 1)
  }
}

defineExpose({ focus: () => trigger.value?.focus() })
</script>

<template>
  <div class="catalog-select">
    <label v-if="!hideLabel" :for="`${id}-trigger`">{{ label }}</label>
    <!-- Let the form validate and submit the selected value without duplicating a long list. -->
    <select
      v-if="required || name"
      hidden
      tabindex="-1"
      :name="name"
      :required="required"
      :disabled="disabled"
      @invalid.prevent="onInvalid"
    >
      <option :value="selected < 0 ? '' : modelValue">{{ options[selected]?.label }}</option>
    </select>
    <button
      :id="`${id}-trigger`"
      ref="trigger"
      type="button"
      class="catalog-select__trigger"
      role="combobox"
      aria-haspopup="listbox"
      :aria-label="label"
      :title="options[selected]?.label"
      :aria-expanded="open"
      :aria-required="required"
      :aria-invalid="invalid || undefined"
      :aria-describedby="invalid ? `${id}-error` : undefined"
      :aria-controls="open ? id : undefined"
      :aria-activedescendant="open && active >= 0 ? `${id}-${active}` : undefined"
      :disabled="disabled || !options.length"
      @click="open ? close() : show()"
      @keydown="onKeydown"
      @blur="close"
    >
      <span>{{ options[selected]?.label ?? placeholder ?? label }}</span>
      <span aria-hidden="true">⌄</span>
    </button>
    <small v-if="invalid" :id="`${id}-error`" role="alert">{{ options.length ? 'Выберите значение.' : 'Нет доступных вариантов.' }}</small>
    <div
      v-if="open"
      :id="id"
      ref="menu"
      popover="manual"
      role="listbox"
      :aria-label="label"
      class="catalog-select__menu"
      @mousedown.prevent
    >
      <div
        v-for="(item, index) in options"
        :id="`${id}-${index}`"
        :key="item.value"
        role="option"
        :aria-selected="modelValue === item.value"
        :aria-disabled="item.disabled || undefined"
        :class="{ active: index === active }"
        @click.stop="choose(index)"
      >{{ item.label }}</div>
    </div>
  </div>
</template>

<style scoped>
.catalog-select { display: grid; min-width: 0; gap: 6px; font-size: 13px; font-weight: 500; text-align: left; }
.catalog-select__trigger, .catalog-select__menu { box-sizing: border-box; min-width: 0; margin: 0; border: 1px solid var(--border-default, #ced4da); border-radius: 4px; background: var(--bg-surface, white); color: var(--text-primary, inherit); font: inherit; font-weight: 400; }
.catalog-select__trigger { width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 40px; padding: 8px 12px; text-align: left; cursor: pointer; }
.catalog-select__trigger > span[aria-hidden] { flex: none; }
.catalog-select__trigger > span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.catalog-select__trigger:focus-visible, .catalog-select__trigger[aria-expanded='true'] { outline: 2px solid var(--accent, #405189); outline-offset: 1px; }
.catalog-select__trigger:disabled { cursor: not-allowed; opacity: .62; }
.catalog-select__menu { position: fixed; inset: auto; z-index: 1000; max-height: 280px; padding: 0; overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; box-shadow: 0 10px 24px rgb(0 0 0 / 16%); }
.catalog-select__menu [role='option'] { display: flex; align-items: center; min-height: 44px; padding: 10px 12px; overflow-wrap: anywhere; cursor: pointer; }
.catalog-select__menu [aria-selected='true'] { font-weight: 600; color: var(--accent, #405189); }
.catalog-select__menu [aria-disabled='true'] { opacity: .5; cursor: not-allowed; }
.catalog-select__trigger[aria-invalid='true'] { border-color: var(--danger, #b42318); }
.catalog-select [role='alert'] { color: var(--danger, #b42318); }
.catalog-select__menu .active, .catalog-select__menu [role='option']:not([aria-disabled='true']):hover { background: var(--bg-interactive, #f3f6f9); }
</style>
