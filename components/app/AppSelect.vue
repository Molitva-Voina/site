<script setup lang="ts" generic="T extends string | number">
import { mountDropdown, revealDropdownItem } from '~/shared/dropdown'

const props = defineProps<{
  label: string
  hideLabel?: boolean
  placeholder?: string
  searchPlaceholder?: string
  options: readonly { value: T, label: string, description?: string, disabled?: boolean }[]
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
const panel = ref<HTMLElement | null>(null)
const search = ref<HTMLInputElement | null>(null)
const query = ref('')
const visibleOptions = computed(() => {
  const term = query.value.trim().toLocaleLowerCase('ru')
  if (!term) return props.options
  return props.options.filter(item =>
    `${item.label} ${item.description || ''}`.toLocaleLowerCase('ru').includes(term))
})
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
  query.value = ''
  open.value = false
  active.value = -1
}

const revealActive = () => revealDropdownItem(menu.value, active.value)

watch(query, () => {
  active.value = -1
  if (menu.value) menu.value.scrollTop = 0
}, { flush: 'sync' })

watch(open, (visible, _, cleanup) => {
  if (!visible || !trigger.value || !panel.value) return
  cleanup(mountDropdown(trigger.value, panel.value, close))
  revealActive()
}, { flush: 'post' })

watch(() => [props.disabled, props.options], close)

const show = () => {
  if (props.disabled || !props.options.length) return
  trigger.value?.focus({ preventScroll: true })
  active.value = selected.value
  open.value = true
}

const choose = (index: number) => {
  const item = visibleOptions.value[index]
  if (!open.value || !item || item.disabled || props.disabled) return
  close()
  trigger.value?.focus({ preventScroll: true })
  const changed = item.value !== props.modelValue
  emit('update:modelValue', item.value)
  if (changed) emit('change', item.value)
}

const highlight = (start: number, step: number) => {
  for (let i = start; i >= 0 && i < visibleOptions.value.length; i += step) {
    if (visibleOptions.value[i]?.disabled) continue
    active.value = i
    revealActive()
    return
  }
}

const onKeydown = (event: KeyboardEvent) => {
  const key = event.key
  const editing = search.value && event.target === search.value
  if (props.disabled || !props.options.length || event.isComposing) return
  if (key === 'Escape' && open.value) {
    event.preventDefault()
    event.stopPropagation()
    close()
    trigger.value?.focus({ preventScroll: true })
  }
  else if (editing && !['Enter', 'ArrowDown', 'ArrowUp'].includes(key)) return
  else if (key === 'Enter' || key === ' ') {
    event.preventDefault()
    if (event.repeat) return
    if (!open.value) show()
    else if (active.value >= 0) choose(active.value)
    else if (!editing) close()
  }
  else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) {
    event.preventDefault()
    if (!open.value) show()
    const last = visibleOptions.value.length - 1
    if (key === 'Home') highlight(0, 1)
    else if (key === 'End') highlight(last, -1)
    else if (key === 'ArrowDown') highlight(active.value + 1, 1)
    else highlight(active.value < 0 ? last : active.value - 1, -1)
  }
  else if (key.length === 1 && !event.ctrlKey && !event.altKey && !event.metaKey) {
    event.preventDefault()
    if (!open.value) show()
    if (props.searchPlaceholder) {
      query.value += key
      nextTick(() => search.value?.focus({ preventScroll: true }))
      return
    }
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
    >
      <span>{{ options[selected]?.label ?? placeholder ?? label }}</span>
      <span aria-hidden="true">⌄</span>
    </button>
    <small v-if="invalid" :id="`${id}-error`" role="alert">{{ options.length ? 'Выберите значение.' : 'Нет доступных вариантов.' }}</small>
    <div
      v-if="open"
      ref="panel"
      popover="manual"
      class="catalog-select__menu app-dropdown__panel"
    >
      <input
        v-if="searchPlaceholder"
        ref="search"
        v-model="query"
        type="text"
        role="combobox"
        :aria-label="searchPlaceholder"
        :placeholder="searchPlaceholder"
        autocomplete="off"
        aria-autocomplete="list"
        aria-expanded="true"
        :aria-controls="id"
        :aria-activedescendant="active >= 0 ? `${id}-${active}` : undefined"
        @keydown="onKeydown"
      >
      <div :id="id" ref="menu" class="catalog-select__options" role="listbox" :aria-label="label" @mousedown.prevent>
        <div
          v-for="(item, index) in visibleOptions"
          :id="`${id}-${index}`"
          :key="item.value"
          role="option"
          :aria-selected="modelValue === item.value"
          :aria-disabled="item.disabled || undefined"
          :class="{ active: index === active }"
          @click.stop="choose(index)"
        >
          <span>{{ item.label }}<small v-if="item.description">{{ item.description }}</small></span>
        </div>
      </div>
      <div v-if="!visibleOptions.length" role="status">Ничего не найдено</div>
    </div>
  </div>
</template>

<style scoped>
.catalog-select { display: grid; min-width: 0; gap: 6px; font-size: 13px; font-weight: 500; text-align: left; }
.catalog-select__trigger[aria-invalid='true'] { border-color: var(--danger, #b42318); }
.catalog-select [role='alert'] { color: var(--danger, #b42318); }
.catalog-select__menu { display: flex; flex-direction: column; }
.catalog-select__menu > input { flex: none; width: 100%; padding: 10px 12px; border: 0; border-bottom: 1px solid var(--border-default); background: inherit; color: inherit; font: inherit; }
.catalog-select__menu > input:focus { outline: 2px solid var(--accent, #405189); outline-offset: -2px; }
.catalog-select__menu [role='status'] { padding: 10px 12px; }
.catalog-select__options { position: relative; overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; }
.catalog-select__options small { display: block; color: var(--text-secondary); font-weight: 400; }
</style>
