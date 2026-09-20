<script setup lang="ts">
defineProps<{
  title: string
  description: string
}>()
</script>

<template>
  <AppShell :title="title" active="more">
    <section class="unavailable-section">
      <p>Раздел в разработке</p>
      <h2>{{ title }}</h2>
      <span>{{ description }}</span>
      <AppButton variant="secondary" to="/communities">Перейти в сообщества</AppButton>
    </section>
  </AppShell>
</template>
