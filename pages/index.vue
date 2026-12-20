<script setup lang="ts">
const { authenticated, awaitingModeration } = useAuth()

useSeoMeta({
  title: () => authenticated.value ? 'Главная — Молитва Воина' : 'Молитва Воина - онлайн сервис совместных молитв',
  ogTitle: 'Молитва Воина',
  description: 'Присоединяйтесь к прямым трансляциям богослужений и молитесь вместе.',
  ogDescription: 'Соборная молитва, трансляции и духовные сообщества в одном цифровом пространстве.',
})
</script>

<template>
  <AppShell v-if="authenticated" title="Главная" active="home">
    <section v-if="awaitingModeration" class="legacy-card legacy-empty">Ваш аккаунт ожидает проверки администратором.</section>
    <HomeSections v-else />
  </AppShell>
  <LandingPage v-else />
</template>
