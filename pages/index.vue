<script setup lang="ts">
import { linkedHomeMode } from '~/shared/home-discovery'

const { authenticated, awaitingModeration } = useAuth()
const route = useRoute()
const linkedMode = computed(() => linkedHomeMode(route.query.home))
const showHome = computed(() => Boolean(authenticated.value || linkedMode.value))

useSeoMeta({
  robots: () => linkedMode.value ? 'noindex,follow' : undefined,
  title: () => showHome.value ? 'Главная — Молитва воина Христова' : 'Молитва воина Христова - онлайн сервис совместных молитв',
  ogTitle: 'Молитва воина Христова',
  description: 'Присоединяйтесь к прямым трансляциям богослужений и молитесь вместе.',
  ogDescription: 'Соборная молитва, трансляции и духовные сообщества в одном цифровом пространстве.',
})
</script>

<template>
  <AppShell v-if="showHome" title="Главная" active="home">
    <section v-if="awaitingModeration" class="legacy-card legacy-empty">Ваш аккаунт ожидает проверки администратором.</section>
    <HomeSections v-else :linked-mode="linkedMode" />
  </AppShell>
  <LandingPage v-else />
</template>
