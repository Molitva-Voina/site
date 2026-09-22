<script setup lang="ts">
import {
  createAdminLibraryBook,
  deleteAdminLibraryBook,
  listAdminLibraryBooks,
  transitionAdminContent,
  updateAdminLibraryBook,
  type AdminLibraryBookDto,
  type ContentStatus,
  type ContentWorkflowAction,
} from '~/shared/api/content-admin'
import { uploadLibraryAsset } from '~/shared/api/library'

const { accessToken } = useAuth()
const { hasPermission } = useProductAccess()
const books = ref<AdminLibraryBookDto[]>([])
const search = ref('')
const pending = ref(false)
const saving = ref(false)
const actionPendingId = ref('')
const errorMessage = ref('')
const notice = ref('')
const uploadStage = ref('')
const dialog = ref<HTMLDialogElement | null>(null)
const mode = ref<'create' | 'edit'>('create')
const documentFile = ref<File | null>(null)
const coverFile = ref<File | null>(null)

const form = reactive({
  id: '',
  name: '',
  description: '',
  documentAssetId: '' as string,
  documentName: '',
  coverAssetId: '' as string,
  coverName: '',
  expectedUpdatedAt: '',
})

const canReview = computed(() => hasPermission('content.review'))
const canPublish = computed(() => hasPermission('content.publish'))

const statusLabel = (status: ContentStatus) => ({
  DRAFT: 'Черновик',
  IN_REVIEW: 'На проверке',
  REJECTED: 'Отклонено',
  PUBLISHED: 'Опубликовано',
  ARCHIVED: 'В архиве',
}[status])

const formatBytes = (value?: number) => {
  const bytes = Number(value || 0)
  if (!bytes) return '—'
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} КБ`
  return `${(bytes / 1024 / 1024).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} МБ`
}

const showMessage = (message: string, error = false) => {
  errorMessage.value = error ? message : ''
  notice.value = error ? '' : message
}

const loadBooks = async () => {
  if (!accessToken.value) return
  pending.value = true
  try {
    books.value = (await listAdminLibraryBooks(accessToken.value, search.value.trim())).items
  }
  catch (error) {
    showMessage(error instanceof Error ? error.message : 'Не удалось загрузить библиотеку', true)
  }
  finally {
    pending.value = false
  }
}

watch(accessToken, () => { void loadBooks() }, { immediate: true })

const resetFiles = () => {
  documentFile.value = null
  coverFile.value = null
}

const openCreate = () => {
  mode.value = 'create'
  Object.assign(form, {
    id: '', name: '', description: '', documentAssetId: '', documentName: '', coverAssetId: '', coverName: '', expectedUpdatedAt: '',
  })
  resetFiles()
  dialog.value?.showModal()
}

const openEdit = (book: AdminLibraryBookDto) => {
  mode.value = 'edit'
  Object.assign(form, {
    id: book.id,
    name: book.name,
    description: book.description || '',
    documentAssetId: book.documentAssetId || '',
    documentName: book.document?.originalFilename || '',
    coverAssetId: book.coverAssetId || '',
    coverName: book.cover?.originalFilename || '',
    expectedUpdatedAt: book.updatedAt,
  })
  resetFiles()
  dialog.value?.showModal()
}

const pickDocument = (event: Event) => {
  const file = (event.target as HTMLInputElement).files?.[0] || null
  documentFile.value = file
  if (file) form.documentName = file.name
}

const pickCover = (event: Event) => {
  const file = (event.target as HTMLInputElement).files?.[0] || null
  coverFile.value = file
  if (file) form.coverName = file.name
}

const removeCover = () => {
  coverFile.value = null
  form.coverAssetId = ''
  form.coverName = ''
}

const save = async () => {
  if (!accessToken.value || !form.name.trim()) return
  if (!documentFile.value && !form.documentAssetId) {
    showMessage('Выберите PDF-файл книги.', true)
    return
  }
  saving.value = true
  uploadStage.value = ''
  try {
    let documentAssetId = form.documentAssetId
    let coverAssetId = form.coverAssetId || null
    if (documentFile.value) {
      uploadStage.value = 'Загружаем и проверяем PDF…'
      documentAssetId = (await uploadLibraryAsset(accessToken.value, documentFile.value, 'BOOK_DOCUMENT')).id
    }
    if (coverFile.value) {
      uploadStage.value = 'Загружаем обложку…'
      coverAssetId = (await uploadLibraryAsset(accessToken.value, coverFile.value, 'BOOK_COVER')).id
    }
    uploadStage.value = 'Сохраняем карточку книги…'
    if (mode.value === 'create') {
      await createAdminLibraryBook(accessToken.value, {
        name: form.name.trim(),
        description: form.description.trim() || undefined,
        documentAssetId,
        coverAssetId,
      })
    }
    else {
      await updateAdminLibraryBook(accessToken.value, form.id, {
        name: form.name.trim(),
        description: form.description.trim() || null,
        documentAssetId,
        coverAssetId,
        expectedUpdatedAt: form.expectedUpdatedAt,
      })
    }
    dialog.value?.close()
    showMessage(mode.value === 'create' ? 'Книга добавлена в черновики.' : 'Книга обновлена.')
    await loadBooks()
  }
  catch (error) {
    showMessage(error instanceof Error ? error.message : 'Не удалось сохранить книгу', true)
  }
  finally {
    saving.value = false
    uploadStage.value = ''
  }
}

const transition = async (book: AdminLibraryBookDto, action: ContentWorkflowAction, comment?: string) => {
  if (!accessToken.value) return
  actionPendingId.value = book.id
  try {
    await transitionAdminContent(accessToken.value, 'library/books', book.id, action, comment)
    showMessage('Статус книги обновлён.')
    await loadBooks()
  }
  catch (error) {
    showMessage(error instanceof Error ? error.message : 'Не удалось изменить статус книги', true)
  }
  finally {
    actionPendingId.value = ''
  }
}

const reject = async (book: AdminLibraryBookDto) => {
  const comment = prompt('Укажите причину отклонения книги')?.trim()
  if (comment) await transition(book, 'reject', comment)
}

const remove = async (book: AdminLibraryBookDto) => {
  if (!accessToken.value || !confirm(`Удалить черновик книги «${book.name}»?`)) return
  actionPendingId.value = book.id
  try {
    await deleteAdminLibraryBook(accessToken.value, book.id)
    showMessage('Черновик книги удалён.')
    await loadBooks()
  }
  catch (error) {
    showMessage(error instanceof Error ? error.message : 'Не удалось удалить книгу', true)
  }
  finally {
    actionPendingId.value = ''
  }
}
</script>

<template>
  <section class="library-admin" aria-labelledby="library-admin-title">
    <header class="library-admin__header">
      <div><p>фонд библиотеки</p><h3 id="library-admin-title">Книги и документы</h3></div>
      <AppButton @click="openCreate">Добавить книгу</AppButton>
    </header>
    <p class="library-admin__intro">Загрузите PDF, добавьте понятное название и краткое описание. После публикации книгу можно читать на сайте и скачивать.</p>

    <form class="library-admin__search" @submit.prevent="loadBooks">
      <label class="product-search"><span aria-hidden="true">⌕</span><input v-model="search" type="search" placeholder="Найти книгу" aria-label="Поиск книги"></label>
      <AppButton type="submit" variant="secondary" :disabled="pending">{{ pending ? 'Ищем…' : 'Найти' }}</AppButton>
    </form>

    <p v-if="errorMessage" class="product-message product-message--error" role="alert">{{ errorMessage }}</p>
    <p v-if="notice" class="product-message product-message--success" role="status">{{ notice }}</p>
    <div v-if="pending" class="product-state"><span class="product-spinner" /> Загружаем книги…</div>
    <div v-else-if="!books.length" class="product-empty-state">
      <span aria-hidden="true">▤</span><p>библиотека</p><h2>Книг пока нет</h2><p>Добавьте первый PDF-документ и опубликуйте его.</p>
    </div>

    <div v-else class="library-admin__grid">
      <article v-for="book in books" :key="book.id" class="library-admin-card">
        <div class="library-admin-card__cover">
          <img v-if="book.cover && book.status === 'PUBLISHED'" :src="`/api/v1/library/books/${book.id}/cover`" :alt="`Обложка книги «${book.name}»`">
          <span v-else aria-hidden="true">☦</span>
        </div>
        <div class="library-admin-card__body">
          <span class="content-status" :data-status="book.status">{{ statusLabel(book.status) }}</span>
          <h4>{{ book.name }}</h4>
          <p>{{ book.description || 'Описание пока не добавлено.' }}</p>
          <dl><div><dt>Файл</dt><dd>{{ book.document?.originalFilename || 'Не загружен' }}</dd></div><div><dt>Размер</dt><dd>{{ formatBytes(book.document?.sizeBytes) }}</dd></div></dl>
        </div>
        <footer>
          <AppButton v-if="book.status === 'PUBLISHED'" :to="`/library/${book.id}`">Открыть</AppButton>
          <AppButton v-if="book.status !== 'PUBLISHED' || canPublish" variant="secondary" @click="openEdit(book)">Изменить</AppButton>
          <AppButton v-if="book.status === 'DRAFT' && canReview" variant="secondary" :disabled="Boolean(actionPendingId)" @click="transition(book, 'submit')">На проверку</AppButton>
          <AppButton v-if="book.status === 'IN_REVIEW' && canReview" variant="secondary" :disabled="Boolean(actionPendingId)" @click="reject(book)">Отклонить</AppButton>
          <AppButton v-if="book.status === 'IN_REVIEW' && canPublish" :disabled="Boolean(actionPendingId)" @click="transition(book, 'publish')">Опубликовать</AppButton>
          <AppButton v-if="book.status === 'PUBLISHED' && canPublish" variant="secondary" :disabled="Boolean(actionPendingId)" @click="transition(book, 'archive')">В архив</AppButton>
          <AppButton v-if="book.status === 'REJECTED' || (book.status === 'ARCHIVED' && canPublish)" variant="secondary" :disabled="Boolean(actionPendingId)" @click="transition(book, 'restore')">Вернуть в черновик</AppButton>
          <button v-if="book.status === 'DRAFT'" class="text-danger-button" type="button" :disabled="Boolean(actionPendingId)" @click="remove(book)">Удалить</button>
        </footer>
      </article>
    </div>

    <dialog ref="dialog" class="product-dialog library-editor-dialog" aria-labelledby="library-dialog-title">
      <form class="product-form" @submit.prevent="save">
        <header><div><p>книга библиотеки</p><h2 id="library-dialog-title">{{ mode === 'create' ? 'Новая книга' : 'Редактирование книги' }}</h2></div><button type="button" aria-label="Закрыть" @click="dialog?.close()">×</button></header>
        <label><span>Название</span><input v-model="form.name" required maxlength="250" placeholder="Название книги"></label>
        <label><span>Краткое описание</span><textarea v-model="form.description" rows="4" maxlength="1000" placeholder="О чём эта книга и кому она будет полезна" /><small>{{ form.description.length }}/1000</small></label>
        <label class="library-file-field">
          <span>PDF-файл <em>обязательно</em></span>
          <input type="file" accept="application/pdf,.pdf" :required="mode === 'create' && !form.documentAssetId" @change="pickDocument">
          <strong>{{ form.documentName || 'Выберите PDF до 50 МБ' }}</strong>
        </label>
        <label class="library-file-field">
          <span>Обложка <em>необязательно</em></span>
          <input type="file" accept="image/jpeg,image/png,image/webp" @change="pickCover">
          <strong>{{ form.coverName || 'JPG, PNG или WebP до 5 МБ' }}</strong>
        </label>
        <button v-if="form.coverName" type="button" class="library-remove-cover" @click="removeCover">Убрать обложку</button>
        <p v-if="uploadStage" class="library-upload-stage"><span class="product-spinner" /> {{ uploadStage }}</p>
        <footer><AppButton type="button" variant="secondary" :disabled="saving" @click="dialog?.close()">Отмена</AppButton><AppButton type="submit" :disabled="saving || !form.name.trim() || (!documentFile && !form.documentAssetId)">{{ saving ? 'Сохраняем…' : 'Сохранить' }}</AppButton></footer>
      </form>
    </dialog>
  </section>
</template>

<style scoped>
.library-admin { display: flex; flex-direction: column; gap: 20px; }
.library-admin__header { display: flex; align-items: center; justify-content: space-between; gap: 20px; }
.library-admin__header p { color: var(--accent); font-size: 11px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; }
.library-admin__header h3 { margin-top: 5px; font-size: 30px; }
.library-admin__intro { max-width: 760px; color: var(--text-secondary); line-height: 1.6; }
.library-admin__search { display: flex; align-items: center; gap: 10px; }
.library-admin__grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
.library-admin-card { min-width: 0; display: grid; grid-template-columns: 132px minmax(0, 1fr); gap: 18px; padding: 18px; border: 1px solid var(--border-default); border-radius: 14px; background: var(--bg-raised); }
.library-admin-card__cover { min-height: 176px; display: grid; place-items: center; overflow: hidden; border: 1px solid var(--border-default); border-radius: 10px; background: radial-gradient(circle, rgba(197,165,90,.16), transparent 64%), var(--bg-surface); color: var(--accent); font-size: 46px; }
.library-admin-card__cover img { width: 100%; height: 100%; object-fit: cover; }
.library-admin-card__body { min-width: 0; display: flex; flex-direction: column; align-items: flex-start; gap: 9px; }
.library-admin-card__body h4 { font-size: 24px; line-height: 1.15; }
.library-admin-card__body > p { display: -webkit-box; overflow: hidden; color: var(--text-secondary); line-height: 1.5; -webkit-box-orient: vertical; -webkit-line-clamp: 3; }
.library-admin-card dl { width: 100%; margin-top: auto; display: grid; gap: 5px; color: var(--text-secondary); font-size: 11px; }
.library-admin-card dl div { min-width: 0; display: grid; grid-template-columns: 48px minmax(0, 1fr); gap: 8px; }
.library-admin-card dd { overflow: hidden; color: var(--text-primary); text-overflow: ellipsis; white-space: nowrap; }
.library-admin-card footer { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 8px; padding-top: 14px; border-top: 1px solid var(--border-default); }
.library-editor-dialog { width: min(720px, calc(100vw - 32px)); }
.library-file-field { position: relative; padding: 16px; border: 1px dashed var(--border-accent); border-radius: 10px; background: rgba(197,165,90,.04); cursor: pointer; }
.library-file-field span { display: flex; justify-content: space-between; gap: 10px; }
.library-file-field em { color: var(--text-secondary); font-size: 11px; font-style: normal; font-weight: 400; }
.library-file-field input { position: absolute; width: 1px; height: 1px; opacity: 0; }
.library-file-field strong { color: var(--accent-soft); font-size: 13px; font-weight: 600; }
.library-remove-cover { align-self: flex-start; border: 0; background: transparent; color: var(--status-live); cursor: pointer; }
.library-upload-stage { display: flex; align-items: center; gap: 9px; color: var(--accent); font-size: 13px; }
@media (max-width: 1000px) { .library-admin__grid { grid-template-columns: 1fr; } }
@media (max-width: 640px) {
  .library-admin__header, .library-admin__search { align-items: stretch; flex-direction: column; }
  .library-admin__header :deep(.app-button), .library-admin__search :deep(.app-button) { width: 100%; }
  .library-admin-card { grid-template-columns: 88px minmax(0, 1fr); padding: 14px; gap: 14px; }
  .library-admin-card__cover { min-height: 124px; font-size: 34px; }
  .library-admin-card footer :deep(.app-button), .library-admin-card footer .text-danger-button { flex: 1 1 100%; }
}
</style>
