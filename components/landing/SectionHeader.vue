<script setup lang="ts">
defineProps<{
  eyebrow: string
  title: string
  action?: string
  href?: string
  centered?: boolean
}>()
</script>

<template>
  <header class="section-header" :class="{ 'section-header--centered': centered }">
    <div>
      <p class="eyebrow">{{ eyebrow }}</p>
      <h2>{{ title }}</h2>
    </div>
    <BaseButton v-if="action" variant="ghost" :href="href || '#'">
      {{ action }}
    </BaseButton>
  </header>
</template>
