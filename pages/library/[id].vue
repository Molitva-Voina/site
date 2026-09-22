<script setup lang="ts">
import { getLibraryBook, getLibraryDocumentUrl } from '~/shared/api/library'
import type { LibraryBookDto } from '~/shared/api/types'

const route = useRoute()
const book = ref<LibraryBookDto | null>(null)
const readUrl = ref('')
const pending = ref(true)
const downloading = ref(false)
const errorMessage = ref('')

const bookId = computed(() => String(route.params.id || ''))

const loadBook = async () => {
  pending.value = true
  errorMessage.value = ''
  try {
    const [details, document] = await Promise.all([
      getLibraryBook(bookId.value),
      getLibraryDocumentUrl(bookId.value, 'inline'),
    ])
    book.value = details
    readUrl.value = document.url
  }
  catch (error) {
    book.value = null
    readUrl.value = ''
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось открыть книгу'
  }
  finally {
    pending.value = false
  }
}

const downloadBook = async () => {
  if (!book.value || downloading.value) return
  downloading.value = true
  try {
    const document = await getLibraryDocumentUrl(book.value.id, 'attachment')
    window.location.assign(document.url)
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось скачать книгу'
  }
  finally {
    downloading.value = false
  }
}

watch(bookId, loadBook, { immediate: true })

useSeoMeta({
  title: computed(() => book.value ? `${book.value.name} — Библиотека` : 'Книга — Молитва Воина'),
  description: computed(() => book.value?.description || 'Чтение книги в библиотеке Молитвы Воина.'),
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
            <a v-if="readUrl" :href="readUrl" target="_blank" rel="noopener" class="reader-action reader-action--secondary">Открыть отдельно</a>
            <button type="button" class="reader-action" :disabled="downloading" @click="downloadBook">{{ downloading ? 'Готовим…' : 'Скачать PDF' }}</button>
          </div>
        </header>

        <p v-if="errorMessage" class="product-message product-message--error" role="alert">{{ errorMessage }}</p>
        <div class="library-reader__frame">
          <iframe v-if="readUrl" :src="readUrl" :title="`Книга «${book.name}»`" loading="eager" />
          <div v-else class="product-empty-state"><span aria-hidden="true">PDF</span><p>документ</p><h2>Предпросмотр недоступен</h2><p>Скачайте книгу и откройте её на устройстве.</p></div>
        </div>
        <p class="library-reader__hint">Если браузер не показывает PDF внутри страницы, используйте «Открыть отдельно» или скачайте файл.</p>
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
.reader-action--secondary { border-color: var(--border-default); background: var(--action-secondary); color: var(--text-primary); }
.reader-action:disabled { opacity: .55; cursor: wait; }
.library-reader__frame { min-height: 72vh; overflow: hidden; border: 1px solid var(--border-default); border-radius: 14px; background: #2b2b2b; box-shadow: 0 24px 70px rgba(0,0,0,.22); }
.library-reader__frame iframe { width: 100%; height: 78vh; display: block; border: 0; background: #fff; }
.library-reader__hint { color: var(--text-secondary); font-size: 11px; line-height: 1.5; text-align: center; }
@media (max-width: 760px) {
  .library-reader__header { align-items: stretch; flex-direction: column; }
  .library-reader__actions, .reader-action { width: 100%; }
  .library-reader__frame { min-height: 66vh; border-radius: 10px; }
  .library-reader__frame iframe { height: 70vh; }
}
</style>
