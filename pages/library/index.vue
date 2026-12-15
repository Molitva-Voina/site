<script setup lang="ts">
import { listLibraryBooks, listLibraryCategories } from '~/shared/api/library'
import type { LibraryBookDto } from '~/shared/api/types'

const selectedCategory = ref('')
const { data: categories, error: categoriesError, refresh: retryCategories } =
  useAsyncData('library-categories', listLibraryCategories, { server: false, default: () => [] })
const categoryOptions = computed(() => [
  { value: '', label: 'Все книги' },
  ...categories.value.map(category => ({ value: category.slug, label: category.name })),
])
const pageSize = 12
const { search, items: books, pending, error: errorMessage, page, total, totalPages, goToPage, refresh } =
  useSectionSearch<LibraryBookDto>(async ({ q, page, signal }) => {
    const { items, meta } = await listLibraryBooks(q, page, pageSize, selectedCategory.value, signal)
    return { items, total: meta?.total, totalPages: meta?.totalPages }
  }, { filters: [selectedCategory] })
const config = useRuntimeConfig()
const coverUrl = (bookId: string) => `${String(config.public.apiBase || '').replace(/\/$/, '')}/api/v1/library/books/${encodeURIComponent(bookId)}/cover`

const visiblePages = computed(() => {
  if (totalPages.value <= 7) return Array.from({ length: totalPages.value }, (_, index) => index + 1)
  const values = new Set([1, totalPages.value, page.value - 1, page.value, page.value + 1])
  return [...values].filter(value => value >= 1 && value <= totalPages.value).sort((a, b) => a - b)
})

const formatBytes = (value?: number) => {
  const bytes = Number(value || 0)
  if (!bytes) return 'PDF'
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.ceil(bytes / 1024)).toLocaleString('ru-RU')} КБ`
  return `${(bytes / 1024 / 1024).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} МБ`
}

const changePage = async (targetPage: number) => {
  if (pending.value || targetPage === page.value || targetPage < 1 || targetPage > totalPages.value) return
  await goToPage(targetPage)
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

useSeoMeta({
  title: 'Библиотека — Молитва Воина',
  description: 'Библиотека Православной литературы.',
})
</script>

<template>
  <AppShell title="Библиотека" breadcrumb="Список книг" active="library">
    <section class="legacy-library">
      <div class="library-search">
        <SectionSearch v-model="search" label="Поиск в библиотеке" placeholder="Название или описание книги" />
        <AppSelect
          v-if="categories.length"
          v-model="selectedCategory"
          label="Категории библиотеки"
          :options="categoryOptions"
          hide-label
        />
      </div>

      <div v-if="categoriesError" class="product-message product-message--error" role="alert">
        Не удалось загрузить категории. <AppButton variant="secondary" @click="retryCategories()">Повторить</AppButton>
      </div>
      <div v-if="errorMessage" class="product-message product-message--error" role="alert">
        {{ errorMessage }}
        <AppButton variant="secondary" @click="refresh">Повторить</AppButton>
      </div>
      <div v-else-if="pending" class="legacy-loading" role="status">Загрузка…</div>
      <div v-else-if="!books.length" class="legacy-alert">Книг не найдено</div>

      <template v-else>
        <div class="legacy-library__list">
          <article v-for="book in books" :key="book.id" class="legacy-library-book">
            <img v-if="book.cover" :src="coverUrl(book.id)" alt="">
            <span v-else class="legacy-library-book__cover">▤</span>
            <div><small v-if="book.category">{{ book.category.name }}</small><h2>{{ book.name }}</h2><p>{{ book.description || 'Без описания' }}</p></div>
            <footer>
              <a v-if="book.document" :href="`/library/${encodeURIComponent(book.id)}`" class="legacy-btn legacy-btn--primary">Просмотр</a>
              <a v-if="book.document" :href="`/__library-document/${encodeURIComponent(book.id)}?disposition=attachment`" class="legacy-btn legacy-btn--secondary">Скачать</a>
            </footer>
          </article>
        </div>
        <nav v-if="totalPages > 1" class="library-pagination" aria-label="Страницы библиотеки">
          <button type="button" :disabled="page === 1 || pending" aria-label="Предыдущая страница" @click="changePage(page - 1)">←</button>
          <template v-for="(pageNumber, index) in visiblePages" :key="pageNumber">
            <span v-if="index > 0 && pageNumber - visiblePages[index - 1]! > 1" aria-hidden="true">…</span>
            <button
              type="button"
              :class="{ active: pageNumber === page }"
              :disabled="pending"
              :aria-current="pageNumber === page ? 'page' : undefined"
              :aria-label="`Страница ${pageNumber}`"
              @click="changePage(pageNumber)"
            >{{ pageNumber }}</button>
          </template>
          <button type="button" :disabled="page === totalPages || pending" aria-label="Следующая страница" @click="changePage(page + 1)">→</button>
          <small>Показано {{ (page - 1) * pageSize + 1 }}–{{ Math.min(page * pageSize, total) }} из {{ total }}</small>
        </nav>
      </template>
    </section>
  </AppShell>
</template>

<style scoped>
.library-search { display: grid; grid-template-columns: minmax(0, 1fr) minmax(190px, 32%); gap: 12px; margin-bottom: 20px; }
@media (max-width: 700px) {
  .library-search { grid-template-columns: minmax(0, 1fr); }
}
.library-grid-page { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 20px; }
.library-book-card { min-width: 0; display: flex; flex-direction: column; overflow: hidden; border: 1px solid var(--border-default); border-radius: 16px; background: var(--bg-raised); transition: transform .2s ease, border-color .2s ease; }
.library-book-card:hover { transform: translateY(-3px); border-color: var(--border-accent); }
.library-book-card__body { min-height: 246px; flex: 1; display: flex; flex-direction: column; align-items: flex-start; gap: 9px; padding: 24px 22px 20px; }
.library-book-card__body > p { color: var(--accent); font-size: 10px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; }
.library-book-card__body h3 { font-size: 27px; line-height: 1.12; }
.library-book-card__body h3 a:hover { color: var(--accent-soft); }
.library-book-card__body > span { display: -webkit-box; overflow: hidden; color: var(--text-secondary); font-size: 13px; line-height: 1.6; -webkit-box-orient: vertical; -webkit-line-clamp: 4; }
.library-book-card__body > small { margin-top: auto; color: var(--accent); font-size: 11px; font-weight: 700; }
.library-book-card footer { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin-top: auto; padding: 0 22px 22px; }
.library-pagination { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px; margin-top: 28px; }
.library-pagination button { width: 42px; height: 42px; display: grid; place-items: center; border: 1px solid var(--border-default); border-radius: 9px; background: var(--bg-raised); color: var(--text-secondary); font-weight: 700; cursor: pointer; }
.library-pagination button:hover:not(:disabled), .library-pagination button.active { border-color: var(--accent); background: rgba(197,165,90,.12); color: var(--accent-soft); }
.library-pagination button:disabled { cursor: default; opacity: .4; }
.library-pagination > span { color: var(--text-secondary); }
.library-pagination small { flex-basis: 100%; color: var(--text-secondary); text-align: center; }
@media (max-width: 1100px) { .library-grid-page { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 720px) {
  .library-grid-page { grid-template-columns: 1fr; }
}
@media (max-width: 420px) { .library-book-card footer { grid-template-columns: 1fr; } }
</style>
