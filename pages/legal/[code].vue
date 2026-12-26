<script setup lang="ts">
import { getLegalDocument } from '~/shared/api/landing'

const route = useRoute()
const rawCode = String(route.params.code)
if (rawCode !== 'terms' && rawCode !== 'privacy') {
  throw createError({ statusCode: 404, statusMessage: 'Юридический документ не найден' })
}
const code = computed<'terms' | 'privacy'>(() => rawCode)
const { data: document, pending, error, refresh } = await useAsyncData(
  () => `legal-${code.value}`,
  () => getLegalDocument(code.value),
)

useSeoMeta({ title: () => document.value ? `${document.value.name} — Молитва воина Христова` : 'Юридический документ — Молитва воина Христова' })
</script>

<template>
  <main class="legal-page">
    <NuxtLink to="/">← На главную</NuxtLink>
    <p v-if="pending" role="status">Загружаем документ…</p>
    <section v-else-if="document">
      <p>{{ document.code }} · версия {{ document.version }}</p>
      <h1>{{ document.name }}</h1>
      <div class="legal-page__body" v-html="document.body" />
    </section>
    <section v-else class="landing-section-state landing-section-state--error">
      <h1>Документ временно недоступен</h1>
      <p>{{ error ? 'Не удалось получить опубликованную версию.' : 'Документ не найден.' }}</p>
      <button type="button" @click="() => refresh()">Повторить</button>
    </section>
  </main>
</template>
