<script setup lang="ts">
const { authenticated, bootstrapped } = useAuth()
useSeoMeta({ title: 'Лента — Молитва Воина', robots: 'noindex,follow' })
</script>

<template>
  <HomeFeed v-if="authenticated" />
  <AppShell v-else title="Лента" active="feed">
    <AuthRequiredState v-if="bootstrapped" title="Войдите, чтобы открыть ленту" description="Здесь собраны новости сообществ." action="feed" />
    <div v-else class="legacy-loading">Загрузка…</div>
  </AppShell>
</template>
