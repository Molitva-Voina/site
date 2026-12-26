<script setup lang="ts">
const { authenticated, bootstrapped, bootstrapError, bootstrap } = useAuth()
useSeoMeta({ title: 'Лента — Молитва воина Христова', robots: 'noindex,follow' })
</script>

<template>
  <HomeFeed v-if="authenticated" />
  <AppShell v-else title="Лента" active="feed">
    <AuthRequiredState v-if="bootstrapped" title="Войдите, чтобы открыть ленту" description="Здесь собраны новости сообществ." action="feed" />
    <div v-else-if="bootstrapError" class="product-state product-state--error" role="alert">
      <p>{{ bootstrapError }}</p>
      <AppButton variant="secondary" @click="bootstrap">Повторить</AppButton>
    </div>
    <div v-else class="legacy-loading">Загрузка…</div>
  </AppShell>
</template>
