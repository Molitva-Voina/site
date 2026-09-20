<script setup lang="ts">
const props = withDefaults(defineProps<{
  variant: 'cards' | 'schedule' | 'books'
  count?: number
  label: string
}>(), {
  count: 3,
})

const items = computed(() => Array.from({ length: props.count }, (_, index) => index))
</script>

<template>
  <div
    class="landing-skeleton"
    :class="`landing-skeleton--${variant}`"
    role="status"
    aria-live="polite"
    aria-busy="true"
    data-editor-dynamic="loading"
  >
    <p class="visually-hidden">{{ label }}</p>
    <div class="landing-skeleton__items" aria-hidden="true">
      <article v-for="item in items" :key="item" class="landing-skeleton__item">
        <div v-if="variant !== 'schedule'" class="landing-skeleton__media" />
        <div class="landing-skeleton__content">
          <span class="landing-skeleton__line landing-skeleton__line--short" />
          <span class="landing-skeleton__line landing-skeleton__line--title" />
          <span class="landing-skeleton__line" />
          <span class="landing-skeleton__line landing-skeleton__line--medium" />
        </div>
        <span v-if="variant === 'schedule'" class="landing-skeleton__action" />
      </article>
    </div>
  </div>
</template>
