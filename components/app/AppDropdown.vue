<script setup lang="ts">
import { mountDropdown } from '~/shared/dropdown'

const props = defineProps<{
  label: string
  compact?: boolean
  triggerClass?: string
  minWidth?: number
  maxHeight?: number
}>()
const emit = defineEmits<{ open: [] }>()
const id = useId()
const trigger = ref<HTMLButtonElement | null>(null)
const panel = ref<HTMLElement | null>(null)
const open = ref(false)

const close = () => { open.value = false }
const dismiss = () => {
  close()
  trigger.value?.focus({ preventScroll: true })
}
const show = () => {
  trigger.value?.focus({ preventScroll: true })
  open.value = true
  emit('open')
}

watch(open, (visible, _, cleanup) => {
  if (!visible || !trigger.value || !panel.value) return
  cleanup(mountDropdown(trigger.value, panel.value, close, {
    align: 'end', minWidth: props.minWidth ?? 240, maxHeight: props.maxHeight,
  }))
}, { flush: 'post' })

const onClick = (event: MouseEvent) => {
  if ((event.target as Element).closest('button:enabled, a[href]')) dismiss()
}

const onKeydown = async (event: KeyboardEvent) => {
  const key = event.key
  if (event.repeat && (key === 'Enter' || key === ' ')) {
    event.preventDefault()
    return
  }
  if (key === 'Escape' && open.value) {
    event.preventDefault()
    event.stopPropagation()
    dismiss()
    return
  }
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) return
  event.preventDefault()
  if (!open.value) {
    show()
    await nextTick()
  }
  if (!panel.value) return
  const items = Array.from(panel.value.querySelectorAll<HTMLElement>('button:enabled, a[href]'))
  const current = items.indexOf(document.activeElement as HTMLElement)
  const last = items.length - 1
  if (key === 'Home') items[0]?.focus()
  else if (key === 'End') items[last]?.focus()
  else if (key === 'ArrowUp') items[current <= 0 ? last : current - 1]?.focus()
  else items[current === last ? 0 : current + 1]?.focus()
}

defineExpose({ close })
</script>

<template>
  <div class="app-dropdown" @keydown="onKeydown">
    <button
      ref="trigger"
      type="button"
      :class="triggerClass || (compact ? 'app-dropdown__compact' : 'app-dropdown__trigger')"
      :aria-label="label"
      :title="compact ? label : undefined"
      :aria-expanded="open"
      :aria-controls="open ? id : undefined"
      @click="open ? close() : show()"
    >
      <slot name="trigger">
        <span v-if="compact" aria-hidden="true">•••</span>
        <template v-else><span>{{ label }}</span><span aria-hidden="true">⌄</span></template>
      </slot>
    </button>
    <div
      v-if="open"
      :id="id"
      ref="panel"
      class="app-dropdown__panel"
      popover="manual"
      role="group"
      :aria-label="label"
      @click="onClick"
    >
      <slot />
    </div>
  </div>
</template>
