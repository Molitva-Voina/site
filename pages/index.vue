<script setup lang="ts">
const { authenticated, bootstrapped, bootstrapError, bootstrap } = useAuth()

useSeoMeta({
  title: () => authenticated.value ? 'Главная — Молитва Воина' : 'Молитва Воина — соборная молитва онлайн',
  ogTitle: 'Молитва Воина',
  description: 'Присоединяйтесь к прямым трансляциям богослужений и молитесь вместе.',
  ogDescription: 'Соборная молитва, трансляции и духовные сообщества в одном цифровом пространстве.',
})
</script>

<template>
  <AppShell v-if="!bootstrapped" title="Главная" active="home">
    <div class="product-state" role="status">
      <span v-if="!bootstrapError" class="product-spinner" />
      {{ bootstrapError || 'Восстанавливаем сессию…' }}
      <AppButton v-if="bootstrapError" variant="secondary" @click="bootstrap">Повторить</AppButton>
    </div>
  </AppShell>
  <HomeFeed v-else-if="authenticated" />
  <LandingPage v-else />
</template>
