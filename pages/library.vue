<script setup lang="ts">
import { getLibraryDocumentUrl, listLibraryBooks } from '~/shared/api/library'
import type { LibraryBookDto } from '~/shared/api/types'

const books = ref<LibraryBookDto[]>([])
const search = ref('')
const pending = ref(true)
const errorMessage = ref('')
const downloadPendingId = ref('')

const formatBytes = (value?: number) => {
  const bytes = Number(value || 0)
  if (!bytes) return 'PDF'
  return `${(bytes / 1024 / 1024).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} МБ`
}

const loadBooks = async () => {
  pending.value = true
  errorMessage.value = ''
  try {
    books.value = (await listLibraryBooks(search.value)).items
  }
  catch (error) {
    books.value = []
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось открыть библиотеку'
  }
  finally {
    pending.value = false
  }
}

const downloadBook = async (book: LibraryBookDto) => {
  if (!book.document || downloadPendingId.value) return
  downloadPendingId.value = book.id
  try {
    const document = await getLibraryDocumentUrl(book.id, 'attachment')
    window.location.assign(document.url)
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось скачать книгу'
  }
  finally {
    downloadPendingId.value = ''
  }
}

onMounted(loadBooks)

useSeoMeta({
  title: 'Библиотека — Молитва Воина',
  description: 'Православные книги и богослужебные тексты для чтения в браузере и скачивания.',
})
</script>

<template>
  <AppShell title="Библиотека" active="library">
    <section class="product-page library-page" aria-labelledby="library-title">
      <header class="product-page__hero library-hero">
        <div>
          <p>духовное чтение</p>
          <h2 id="library-title">Книги, к которым можно вернуться</h2>
          <span>Читайте опубликованные книги прямо на сайте или скачивайте PDF, чтобы сохранить его на устройстве.</span>
        </div>
        <form class="library-search" @submit.prevent="loadBooks">
          <label class="product-search"><span aria-hidden="true">⌕</span><input v-model="search" type="search" placeholder="Название или описание" aria-label="Поиск по библиотеке"></label>
          <AppButton type="submit" variant="secondary" :disabled="pending">Найти</AppButton>
        </form>
      </header>

      <p v-if="errorMessage" class="product-message product-message--error" role="alert">{{ errorMessage }}</p>
      <div v-if="pending" class="product-state"><span class="product-spinner" /> Собираем книги на полке…</div>
      <div v-else-if="!books.length" class="product-empty-state">
        <span aria-hidden="true">▤</span>
        <p>библиотека</p>
        <h2>{{ search ? 'Ничего не найдено' : 'Полка пока пуста' }}</h2>
        <p>{{ search ? 'Попробуйте изменить поисковый запрос.' : 'Опубликованные администратором книги появятся здесь.' }}</p>
      </div>

      <div v-else class="library-grid-page">
        <article v-for="book in books" :key="book.id" class="library-book-card">
          <NuxtLink :to="`/library/${book.id}`" class="library-book-card__cover" :aria-label="`Читать «${book.name}»`">
            <img v-if="book.cover" :src="`/api/v1/library/books/${book.id}/cover`" :alt="`Обложка книги «${book.name}»`">
            <span v-else aria-hidden="true"><i>☦</i><small>Молитва Воина</small></span>
          </NuxtLink>
          <div class="library-book-card__body">
            <p>электронная книга</p>
            <h3><NuxtLink :to="`/library/${book.id}`">{{ book.name }}</NuxtLink></h3>
            <span>{{ book.description || 'Описание книги пока не добавлено.' }}</span>
            <small>{{ book.document ? `PDF · ${formatBytes(book.document.sizeBytes)}` : 'Документ готовится' }}</small>
          </div>
          <footer>
            <AppButton v-if="book.document" :to="`/library/${book.id}`">Читать</AppButton>
            <AppButton v-if="book.document" variant="secondary" :disabled="downloadPendingId === book.id" @click="downloadBook(book)">
              {{ downloadPendingId === book.id ? 'Готовим…' : 'Скачать' }}
            </AppButton>
          </footer>
        </article>
      </div>
    </section>
  </AppShell>
</template>

<style scoped>
.library-hero { align-items: flex-end; }
.library-search { display: flex; align-items: center; gap: 10px; }
.library-search .product-search { width: min(340px, 42vw); }
.library-grid-page { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 20px; }
.library-book-card { min-width: 0; display: flex; flex-direction: column; overflow: hidden; border: 1px solid var(--border-default); border-radius: 16px; background: var(--bg-raised); transition: transform .2s ease, border-color .2s ease; }
.library-book-card:hover { transform: translateY(-3px); border-color: var(--border-accent); }
.library-book-card__cover { aspect-ratio: 4 / 3; display: block; overflow: hidden; border-bottom: 1px solid var(--border-default); background: var(--bg-surface); }
.library-book-card__cover img { width: 100%; height: 100%; object-fit: cover; }
.library-book-card__cover > span { width: 100%; height: 100%; display: grid; place-content: center; justify-items: center; gap: 12px; background: radial-gradient(circle, rgba(197,165,90,.22), transparent 64%), linear-gradient(145deg, var(--bg-interactive), var(--bg-surface)); color: var(--accent); }
.library-book-card__cover i { font-size: 58px; font-style: normal; filter: drop-shadow(0 0 20px rgba(197,165,90,.2)); }
.library-book-card__cover small { color: var(--text-secondary); font-size: 10px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; }
.library-book-card__body { min-height: 218px; display: flex; flex-direction: column; align-items: flex-start; gap: 9px; padding: 22px; }
.library-book-card__body > p { color: var(--accent); font-size: 10px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; }
.library-book-card__body h3 { font-size: 27px; line-height: 1.12; }
.library-book-card__body h3 a:hover { color: var(--accent-soft); }
.library-book-card__body > span { display: -webkit-box; overflow: hidden; color: var(--text-secondary); font-size: 13px; line-height: 1.6; -webkit-box-orient: vertical; -webkit-line-clamp: 4; }
.library-book-card__body > small { margin-top: auto; color: var(--accent); font-size: 11px; font-weight: 700; }
.library-book-card footer { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; padding: 0 22px 22px; }
@media (max-width: 1100px) { .library-grid-page { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 720px) {
  .library-hero, .library-search { align-items: stretch; }
  .library-search { width: 100%; flex-direction: column; }
  .library-search .product-search, .library-search :deep(.app-button) { width: 100%; }
  .library-grid-page { grid-template-columns: 1fr; }
  .library-book-card__cover { aspect-ratio: 16 / 10; }
}
@media (max-width: 420px) { .library-book-card footer { grid-template-columns: 1fr; } }
</style>
