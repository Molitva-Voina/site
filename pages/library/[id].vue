<script setup lang="ts">
import { apiRequest, authHeaders } from '~/shared/api/client'
import { getLibraryBook } from '~/shared/api/library'
import type { LibraryBookDto } from '~/shared/api/types'

const route = useRoute()
const { accessToken } = useAuth()
const recordView = (id: string) => {
  if (!accessToken.value) return
  // Statistics must never block the reader.
  void apiRequest('/api/v1/library/books/' + encodeURIComponent(id) + '/read', {
    method: 'POST', headers: authHeaders(accessToken.value),
  }).catch(() => {})
}
const book = ref<LibraryBookDto | null>(null)
const pending = ref(true)
const errorMessage = ref('')

const bookId = computed(() => String(route.params.id || ''))
const readUrl = computed(() => `/__library-document/${encodeURIComponent(bookId.value)}?disposition=inline`)
const downloadUrl = computed(() => `/__library-document/${encodeURIComponent(bookId.value)}?disposition=attachment`)

const loadBook = async () => {
  pending.value = true
  errorMessage.value = ''
  try {
    const details = await getLibraryBook(bookId.value)
    if (!details.document) throw new Error('PDF книги пока недоступен')
    book.value = details
  }
  catch (error) {
    book.value = null
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось открыть книгу'
  }
  finally {
    pending.value = false
  }
}

watch(bookId, loadBook, { immediate: true })

useSeoMeta({
  title: computed(() => book.value ? `${book.value.name} — Библиотека` : 'Книга — Молитва воина Христова'),
  description: computed(() => book.value?.description || 'Чтение книги в библиотеке Молитвы воина Христова.'),
})
</script>

<template>
  <AppShell :title="book?.name || 'Чтение книги'" active="library" mobile-back-to="/library">
    <section class="library-reader" aria-labelledby="reader-title">
      <div v-if="pending" class="product-state"><span class="product-spinner" /> Открываем книгу…</div>
      <div v-else-if="!book" class="product-empty-state">
        <span aria-hidden="true">▤</span><p>библиотека</p><h2>Книга не открылась</h2><p>{{ errorMessage || 'Возможно, материал был перемещён в архив.' }}</p><AppButton to="/library">Вернуться в библиотеку</AppButton>
      </div>
      <template v-else>
        <header class="library-reader__header">
          <div>
            <NuxtLink to="/library" class="library-reader__back">← Все книги</NuxtLink>
            <p>электронная библиотека</p>
            <h2 id="reader-title">{{ book.name }}</h2>
            <span>{{ book.description || 'Описание книги пока не добавлено.' }}</span>
          </div>
          <div class="library-reader__actions">
            <a :href="downloadUrl" class="reader-action">Скачать PDF</a>
          </div>
        </header>

        <p v-if="errorMessage" class="product-message product-message--error" role="alert">{{ errorMessage }}</p>
        <ClientOnly>
          <PdfDocumentReader :key="book.id" :src="readUrl" :title="book.name" @viewed="recordView(book.id)" />
          <template #fallback><div class="product-state"><span class="product-spinner" /> Подготавливаем просмотрщик…</div></template>
        </ClientOnly>
        <p class="library-reader__hint">Переключайте страницы стрелками на панели, клавишами ← и → или свайпами на мобильном устройстве.</p>
      </template>
    </section>
  </AppShell>
</template>

<style scoped>
.library-reader { display: flex; flex-direction: column; gap: 18px; }
.library-reader__header { display: flex; align-items: flex-end; justify-content: space-between; gap: 30px; padding-bottom: 22px; border-bottom: 1px solid var(--border-default); }
.library-reader__header > div:first-child { max-width: 820px; display: flex; flex-direction: column; align-items: flex-start; gap: 8px; }
.library-reader__back { margin-bottom: 8px; color: var(--text-secondary); font-size: 12px; }
.library-reader__back:hover { color: var(--accent); }
.library-reader__header p { color: var(--accent); font-size: 10px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; }
.library-reader__header h2 { font-size: clamp(34px, 5vw, 54px); line-height: 1.05; }
.library-reader__header span { max-width: 720px; color: var(--text-secondary); line-height: 1.6; }
.library-reader__actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 10px; }
.reader-action { min-height: 48px; display: inline-flex; align-items: center; justify-content: center; padding: 0 20px; border: 1px solid var(--accent); border-radius: 8px; background: var(--accent); color: var(--accent-contrast); font-size: 14px; font-weight: 700; cursor: pointer; }
.reader-action:disabled { opacity: .55; cursor: wait; }
.library-reader__hint { color: var(--text-secondary); font-size: 11px; line-height: 1.5; text-align: center; }
@media (max-width: 760px) {
  .library-reader__header { align-items: stretch; flex-direction: column; }
  .library-reader__actions, .reader-action { width: 100%; }
}
</style>
