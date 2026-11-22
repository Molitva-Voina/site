<script setup lang="ts">
const { authenticated } = useAuth()

useSeoMeta({
  title: () => authenticated.value ? 'Главная — Молитва Воина' : 'Молитва Воина - онлайн сервис совместных молитв',
  ogTitle: 'Молитва Воина',
  description: 'Присоединяйтесь к прямым трансляциям богослужений и молитесь вместе.',
  ogDescription: 'Соборная молитва, трансляции и духовные сообщества в одном цифровом пространстве.',
})
</script>

<template>
  <HomeFeed v-if="authenticated" />
  <LandingPage v-else />
</template>
