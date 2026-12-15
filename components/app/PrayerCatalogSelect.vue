<script setup lang="ts">
const props = defineProps<{
  label: string
  placeholder: string
  options: { value: string, label: string }[]
  modelValue: string
  disabled?: boolean
}>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const id = useId()
const trigger = ref<HTMLButtonElement | null>(null)
const menu = ref<HTMLElement | null>(null)
const open = ref(false)
const active = ref(-1)
const selected = computed(() => props.options.findIndex(item => item.value === props.modelValue))

const close = () => {
  open.value = false
  active.value = -1
}

// The schedule clips overflowing content. A top-layer menu stays inside the viewport
// without shifting the trigger or the other form controls under the pointer.
const positionMenu = () => {
  if (!trigger.value || !menu.value?.showPopover) return
  const rect = trigger.value.getBoundingClientRect()
  const above = rect.top - 12
  const below = window.innerHeight - rect.bottom - 12
  const upwards = below < 220 && above > below
  Object.assign(menu.value.style, {
    left: `${rect.left}px`,
    width: `${rect.width}px`,
    top: upwards ? 'auto' : `${rect.bottom + 4}px`,
    bottom: upwards ? `${window.innerHeight - rect.top + 4}px` : 'auto',
    maxHeight: `${Math.min(280, upwards ? above : below)}px`,
  })
}

watch(open, (visible, _, cleanup) => {
  if (!visible || !menu.value) return
  positionMenu()
  menu.value.showPopover?.()
  menu.value.children[active.value]?.scrollIntoView({ block: 'nearest' })
  const onScroll = (event: Event) => {
    if (event.target !== menu.value) close()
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
  if (!open.value || !item || props.disabled) return
  close()
  emit('update:modelValue', item.value)
}

const onKeydown = (event: KeyboardEvent) => {
  const key = event.key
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
    const last = props.options.length - 1
    if (!open.value) show()
    if (key === 'Home') active.value = 0
    else if (key === 'End') active.value = last
    else if (key === 'ArrowDown') active.value = Math.min(last, active.value + 1)
    else active.value = active.value < 0 ? last : Math.max(0, active.value - 1)
    menu.value?.children[active.value]?.scrollIntoView({ block: 'nearest' })
  }
}

defineExpose({ focus: () => trigger.value?.focus() })
</script>

<template>
  <div class="catalog-select">
    <span :id="`${id}-label`">{{ label }}</span>
    <button
      ref="trigger"
      type="button"
      class="catalog-select__trigger"
      role="combobox"
      aria-haspopup="listbox"
      :aria-labelledby="`${id}-label`"
      :aria-expanded="open"
      :aria-controls="open ? id : undefined"
      :aria-activedescendant="open && active >= 0 ? `${id}-${active}` : undefined"
      :disabled="disabled || !options.length"
      @click="open ? close() : show()"
      @keydown="onKeydown"
      @blur="close"
    >
      <span>{{ options[selected]?.label || placeholder }}</span>
      <span aria-hidden="true">⌄</span>
    </button>
    <div
      v-if="open"
      :id="id"
      ref="menu"
      popover="manual"
      role="listbox"
      :aria-labelledby="`${id}-label`"
      class="catalog-select__menu"
      @mousedown.prevent
    >
      <div
        v-for="(item, index) in options"
        :id="`${id}-${index}`"
        :key="item.value"
        role="option"
        :aria-selected="modelValue === item.value"
        :class="{ active: index === active }"
        @click.stop="choose(index)"
      >{{ item.label }}</div>
    </div>
  </div>
</template>

<style scoped>
.catalog-select { display: grid; min-width: 0; gap: 6px; font-size: 13px; font-weight: 500; text-align: left; }
.catalog-select__trigger, .catalog-select__menu { box-sizing: border-box; min-width: 0; margin: 0; border: 1px solid var(--border-default, #ced4da); border-radius: 4px; background: var(--bg-surface, white); color: inherit; font: inherit; font-weight: 400; }
.catalog-select__trigger { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 40px; padding: 8px 12px; text-align: left; cursor: pointer; }
.catalog-select__trigger > span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.catalog-select__trigger:focus-visible, .catalog-select__trigger[aria-expanded='true'] { outline: 2px solid var(--accent, #405189); outline-offset: 1px; }
.catalog-select__trigger:disabled { cursor: not-allowed; opacity: .62; }
.catalog-select__menu { max-height: 280px; padding: 0; overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; box-shadow: 0 10px 24px rgb(0 0 0 / 16%); }
.catalog-select__menu:popover-open { position: fixed; inset: auto; }
.catalog-select__menu [role='option'] { display: flex; align-items: center; min-height: 44px; padding: 10px 12px; overflow-wrap: anywhere; cursor: pointer; }
.catalog-select__menu [aria-selected='true'] { font-weight: 600; color: var(--accent, #405189); }
.catalog-select__menu .active, .catalog-select__menu [role='option']:hover { background: var(--bg-interactive, #f3f6f9); }
</style>
