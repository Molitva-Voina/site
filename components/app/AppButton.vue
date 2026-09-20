<script setup lang="ts">
withDefaults(defineProps<{
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost'
  to?: string
  disabled?: boolean
  type?: 'button' | 'submit'
}>(), {
  variant: 'primary',
  to: undefined,
  disabled: false,
  type: 'button',
})
</script>

<template>
  <NuxtLink
    v-if="to && !disabled"
    :to="to"
    class="app-button"
    :class="`app-button--${variant}`"
  >
    <slot />
  </NuxtLink>
  <button
    v-else
    class="app-button"
    :class="`app-button--${variant}`"
    :type="type"
    :disabled="disabled"
  >
    <slot />
  </button>
</template>
