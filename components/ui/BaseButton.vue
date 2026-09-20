<script setup lang="ts">
withDefaults(defineProps<{
  variant?: 'primary' | 'outline' | 'ghost'
  href?: string
}>(), {
  variant: 'outline',
  href: undefined,
})
</script>

<template>
  <component
    :is="href ? 'a' : 'button'"
    :href="href"
    class="button"
    :class="`button--${variant}`"
    :type="href ? undefined : 'button'"
  >
    <slot />
  </component>
</template>
