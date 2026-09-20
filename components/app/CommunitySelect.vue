<script setup lang="ts">
import type { CommunityDto } from '~/shared/api/types'

const props = defineProps<{
  modelValue: string
  communities: CommunityDto[]
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const root = ref<HTMLElement | null>(null)
const open = ref(false)
const listId = useId()
const selected = computed(() => props.communities.find(item => item.id === props.modelValue) ?? null)

const communityMark = (community: CommunityDto) => community.name.trim().slice(0, 1).toLocaleUpperCase('ru') || '✦'
const memberLabel = (community: CommunityDto) => {
  if (community.membership?.role === 'OWNER') return 'Вы владелец'
  if (community.membership?.role === 'MODERATOR') return 'Вы модератор'
  return `${new Intl.NumberFormat('ru-RU').format(community.memberCount || 0)} участников`
}

const close = () => { open.value = false }
const toggle = () => { open.value = !open.value }
const choose = (community: CommunityDto) => {
  emit('update:modelValue', community.id)
  close()
}

const focusOption = async (index: number) => {
  if (!props.communities.length) return
  open.value = true
  await nextTick()
  const normalized = (index + props.communities.length) % props.communities.length
  root.value?.querySelectorAll<HTMLButtonElement>('[role="option"]')[normalized]?.focus()
}

const onTriggerKeydown = (event: KeyboardEvent) => {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    const selectedIndex = Math.max(0, props.communities.findIndex(item => item.id === props.modelValue))
    void focusOption(event.key === 'ArrowDown' ? selectedIndex : selectedIndex - 1)
  }
  if (event.key === 'Escape') close()
}

const onOptionKeydown = (event: KeyboardEvent, index: number) => {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    void focusOption(index + (event.key === 'ArrowDown' ? 1 : -1))
  }
  if (event.key === 'Escape') {
    event.preventDefault()
    close()
    root.value?.querySelector<HTMLButtonElement>('.community-select__trigger')?.focus()
  }
}

const onPointerDown = (event: PointerEvent) => {
  if (!root.value?.contains(event.target as Node)) close()
}

onMounted(() => document.addEventListener('pointerdown', onPointerDown))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onPointerDown))
</script>

<template>
  <div ref="root" class="community-select" :class="{ 'community-select--open': open }">
    <button
      type="button"
      class="community-select__trigger"
      aria-haspopup="listbox"
      :aria-expanded="open"
      :aria-controls="listId"
      @click="toggle"
      @keydown="onTriggerKeydown"
    >
      <span class="community-select__avatar" aria-hidden="true">
        <img v-if="selected?.avatarUrl" :src="selected.avatarUrl" alt="">
        <span v-else>{{ selected ? communityMark(selected) : '✦' }}</span>
      </span>
      <span class="community-select__value">
        <strong>{{ selected?.name || 'Выберите сообщество' }}</strong>
        <small>{{ selected ? memberLabel(selected) : 'Трансляция будет опубликована от его имени' }}</small>
      </span>
      <span class="community-select__chevron" aria-hidden="true">⌄</span>
    </button>

    <div v-if="open" :id="listId" class="community-select__menu" role="listbox" aria-label="Доступные сообщества">
      <p>Доступные сообщества</p>
      <button
        v-for="(community, index) in communities"
        :key="community.id"
        type="button"
        role="option"
        class="community-select__option"
        :aria-selected="community.id === modelValue"
        @click="choose(community)"
        @keydown="onOptionKeydown($event, index)"
      >
        <span class="community-select__avatar" aria-hidden="true">
          <img v-if="community.avatarUrl" :src="community.avatarUrl" alt="">
          <span v-else>{{ communityMark(community) }}</span>
        </span>
        <span class="community-select__value">
          <strong>{{ community.name }}</strong>
          <small>{{ memberLabel(community) }}</small>
        </span>
        <span v-if="community.id === modelValue" class="community-select__check" aria-hidden="true">✓</span>
      </button>
    </div>
  </div>
</template>
