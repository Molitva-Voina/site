<script setup lang="ts">
import {
  createAdminLibraryBook,
  createAdminLibraryCategory,
  deleteAdminLibraryBook,
  listAdminLibraryBooks,
  listAdminLibraryCategories,
  transitionAdminContent,
  updateAdminLibraryBook,
  type AdminLibraryBookDto,
  type AdminLibraryCategoryDto,
  type ContentStatus,
  type ContentWorkflowAction,
} from '~/shared/api/content-admin'
import { uploadLibraryAsset, uploadLibraryAssetFromUrl } from '~/shared/api/library'

interface LibraryImportRow {
  name: string
  description: string
  path: string
  source: 'local' | 'remote'
  fileKey: string
}

interface LibraryImportFailure {
  row: number
  name: string
  message: string
}

interface ImportFileHandle {
  kind: 'file'
  getFile: () => Promise<File>
}

interface ImportDirectoryHandle {
  kind: 'directory'
  values: () => AsyncIterableIterator<ImportFileHandle | ImportDirectoryHandle>
}

const { accessToken } = useAuth()
const { hasPermission } = useProductAccess()
const books = ref<AdminLibraryBookDto[]>([])
const categories = ref<AdminLibraryCategoryDto[]>([])
const categoryOptions = computed(() => [
  { value: '', label: 'Без категории' },
  ...categories.value.map(category => ({ value: category.id, label: category.name })),
])
const search = ref('')
const pending = ref(false)
const saving = ref(false)
const actionPendingId = ref('')
const errorMessage = ref('')
const notice = ref('')
const uploadStage = ref('')
const dialog = ref<HTMLDialogElement | null>(null)
const importDialog = ref<HTMLDialogElement | null>(null)
const importDirectoryInput = ref<HTMLInputElement | null>(null)
const importFilesInput = ref<HTMLInputElement | null>(null)
const mode = ref<'create' | 'edit'>('create')
const documentFile = ref<File | null>(null)
const coverFile = ref<File | null>(null)
const importRows = ref<LibraryImportRow[]>([])
const importFiles = ref(new Map<string, File>())
const importJsonName = ref('')
const importParseError = ref('')
const importSelectionError = ref('')
const importFailures = ref<LibraryImportFailure[]>([])
const importing = ref(false)
const importFinished = ref(false)
const importOptions = reactive({ publish: true, skipExistingNames: false })
const importProgress = reactive({ processed: 0, total: 0, created: 0, skipped: 0, current: '', waiting: '' })

const form = reactive({
  tagIds: [] as number[],
  id: '',
  name: '',
  description: '',
  categoryId: '',
  documentAssetId: '' as string,
  documentName: '',
  coverAssetId: '' as string,
  coverName: '',
  expectedUpdatedAt: '',
})

const canReview = computed(() => hasPermission('content.review'))
const canPublish = computed(() => hasPermission('content.publish'))
const canAutoPublish = computed(() => canReview.value && canPublish.value)

const normalizedFileKey = (value: string) => value
  .split(/[\\/]/)
  .pop()
  ?.normalize('NFC')
  .trim()
  .toLocaleLowerCase('ru-RU') || ''

const missingLocalRows = computed(() => importRows.value.filter(row => row.source === 'local' && !importFiles.value.has(row.fileKey)))
const localImportCount = computed(() => importRows.value.filter(row => row.source === 'local').length)
const remoteImportCount = computed(() => importRows.value.filter(row => row.source === 'remote').length)
const tagEditor = useTagEditor()
const importTags = ref<number[]>([])
const importReady = computed(() => Boolean(validTags(importTags.value) && importRows.value.length && !importParseError.value && !missingLocalRows.value.length))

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

const requestErrorMessage = (error: unknown, fallback: string) => {
  const value = error as {
    message?: string
    data?: { message?: string, statusMessage?: string }
    response?: { _data?: { message?: string, statusMessage?: string } }
  }
  return value.data?.message
    || value.data?.statusMessage
    || value.response?._data?.message
    || value.response?._data?.statusMessage
    || value.message
    || fallback
}

const requestStatusCode = (error: unknown) => {
  const value = error as {
    status?: number
    statusCode?: number
    data?: { statusCode?: number }
    response?: { status?: number, _data?: { statusCode?: number } }
  }
  return value.statusCode
    || value.status
    || value.data?.statusCode
    || value.response?.status
    || value.response?._data?.statusCode
    || 0
}

const delay = (milliseconds: number) => new Promise(resolve => window.setTimeout(resolve, milliseconds))

const waitForRetry = async (seconds: number) => {
  for (let remaining = seconds; remaining > 0; remaining -= 1) {
    importProgress.waiting = `Лимит запросов достигнут. Автоматический повтор через ${remaining} сек.`
    await delay(1_000)
  }
  importProgress.waiting = ''
}

async function withRateLimitRetry<T>(operation: () => Promise<T>): Promise<T> {
  const retryDelays = [10, 20, 35, 60]
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await operation()
    }
    catch (error) {
      if (requestStatusCode(error) !== 429 || attempt >= retryDelays.length) throw error
      await waitForRetry(retryDelays[attempt]!)
    }
  }
}

const loadBooks = async () => {
  if (!accessToken.value) return
  pending.value = true
  try {
    const [bookResult, categoryResult] = await Promise.all([
      listAdminLibraryBooks(accessToken.value, search.value.trim()),
      listAdminLibraryCategories(accessToken.value),
    ])
    books.value = bookResult.items
    categories.value = categoryResult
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
    id: '', tagIds: [], name: '', description: '', categoryId: '', documentAssetId: '', documentName: '', coverAssetId: '', coverName: '', expectedUpdatedAt: '',
  })
  resetFiles()
  dialog.value?.showModal()
}

const resetImport = () => {
  importTags.value = []
  importRows.value = []
  importFiles.value = new Map()
  importJsonName.value = ''
  importParseError.value = ''
  importSelectionError.value = ''
  importFailures.value = []
  importFinished.value = false
  Object.assign(importProgress, { processed: 0, total: 0, created: 0, skipped: 0, current: '', waiting: '' })
}

const openImport = () => {
  resetImport()
  importOptions.publish = canAutoPublish.value
  importOptions.skipExistingNames = false
  importDialog.value?.showModal()
}

const parseImportJson = async (event: Event) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  importRows.value = []
  importJsonName.value = file?.name || ''
  importParseError.value = ''
  importFailures.value = []
  importFinished.value = false
  if (!file) return
  if (file.size > 2 * 1024 * 1024) {
    importParseError.value = 'JSON-файл должен быть не больше 2 МБ.'
    return
  }

  try {
    const parsed: unknown = JSON.parse(await file.text())
    if (!Array.isArray(parsed) || !parsed.length) throw new Error('JSON должен содержать непустой массив книг.')
    if (parsed.length > 2_000) throw new Error('За один раз можно импортировать не больше 2000 книг.')

    importRows.value = parsed.map((raw, index) => {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`Строка ${index + 1}: ожидается объект книги.`)
      const item = raw as Record<string, unknown>
      const name = typeof item.name === 'string' ? item.name.normalize('NFC').trim() : ''
      const description = typeof item.description === 'string' ? item.description.normalize('NFC').trim() : ''
      const path = typeof item.path === 'string' ? item.path.trim() : ''
      if (!name || name.length > 250) throw new Error(`Строка ${index + 1}: название обязательно и должно быть короче 250 символов.`)
      if (description.length > 1_000) throw new Error(`Строка ${index + 1}: описание должно быть короче 1000 символов.`)
      if (!path || path.length > 2_048) throw new Error(`Строка ${index + 1}: укажите path к PDF.`)

      let source: LibraryImportRow['source'] = 'local'
      try {
        const url = new URL(path)
        if (url.protocol === 'http:' || url.protocol === 'https:') source = 'remote'
        else throw new Error()
      }
      catch {
        if (/^[a-z][a-z\d+.-]*:/i.test(path) && !/^[a-z]:[\\/]/i.test(path)) {
          throw new Error(`Строка ${index + 1}: поддерживаются локальные пути и ссылки http/https.`)
        }
      }

      const fileKey = source === 'local' ? normalizedFileKey(path) : ''
      if (source === 'local' && (!fileKey || !fileKey.endsWith('.pdf'))) {
        throw new Error(`Строка ${index + 1}: локальный path должен вести на PDF-файл.`)
      }
      return { name, description, path, source, fileKey }
    })
  }
  catch (error) {
    importParseError.value = error instanceof Error ? error.message : 'Не удалось прочитать JSON-файл.'
  }
}

const selectImportFiles = (event: Event) => {
  const input = event.target as HTMLInputElement
  mergeImportFiles(Array.from(input.files || []))
  input.value = ''
}

const mergeImportFiles = (selected: File[]) => {
  const files = new Map(importFiles.value)
  for (const file of selected) {
    const key = normalizedFileKey(file.name)
    if (key.endsWith('.pdf')) files.set(key, file)
  }
  importFiles.value = files
  importSelectionError.value = selected.length && !files.size ? 'В выбранном месте PDF-файлы не найдены.' : ''
  importFinished.value = false
}

const readDirectoryFiles = async (directory: ImportDirectoryHandle, result: File[], depth = 0): Promise<void> => {
  if (depth > 8 || result.length >= 2_000) return
  for await (const handle of directory.values()) {
    if (result.length >= 2_000) return
    if (handle.kind === 'file') {
      const file = await handle.getFile()
      if (normalizedFileKey(file.name).endsWith('.pdf')) result.push(file)
    }
    else {
      await readDirectoryFiles(handle, result, depth + 1)
    }
  }
}

const pickImportDirectory = async () => {
  if (importing.value) return
  importSelectionError.value = ''
  const picker = (window as typeof window & {
    showDirectoryPicker?: (options?: { mode?: 'read' }) => Promise<ImportDirectoryHandle>
  }).showDirectoryPicker
  if (!picker) {
    importDirectoryInput.value?.click()
    return
  }
  try {
    const directory = await picker.call(window, { mode: 'read' })
    const files: File[] = []
    await readDirectoryFiles(directory, files)
    mergeImportFiles(files)
    if (!files.length) importSelectionError.value = 'В выбранной папке PDF-файлы не найдены.'
  }
  catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return
    importSelectionError.value = 'Не удалось прочитать выбранную папку. Попробуйте выбрать PDF-файлы вручную.'
  }
}

const pickImportFiles = () => {
  if (!importing.value) importFilesInput.value?.click()
}

const dropImportFiles = (event: DragEvent) => {
  if (importing.value) return
  mergeImportFiles(Array.from(event.dataTransfer?.files || []))
}

const clearImportFiles = () => {
  importFiles.value = new Map()
  importSelectionError.value = ''
  importFinished.value = false
}

const importBooks = async () => {
  if (!accessToken.value || !importReady.value || importing.value) return
  importing.value = true
  importFinished.value = false
  importFailures.value = []
  Object.assign(importProgress, {
    processed: 0,
    total: importRows.value.length,
    created: 0,
    skipped: 0,
    current: '',
    waiting: '',
  })

  try {
    const existing = importOptions.skipExistingNames
      ? (await listAdminLibraryBooks(accessToken.value)).items
      : []
    const existingNames = new Set(existing.map(book => book.name.normalize('NFC').trim().toLocaleLowerCase('ru-RU')))

    let previousUploadStartedAt = 0
    for (const [index, row] of importRows.value.entries()) {
      importProgress.current = row.name
      const nameKey = row.name.toLocaleLowerCase('ru-RU')
      try {
        if (importOptions.skipExistingNames && existingNames.has(nameKey)) {
          importProgress.skipped += 1
          continue
        }

        const pacingDelay = Math.max(0, 3_200 - (Date.now() - previousUploadStartedAt))
        if (pacingDelay) {
          importProgress.waiting = 'Готовим следующую книгу…'
          await delay(pacingDelay)
          importProgress.waiting = ''
        }
        previousUploadStartedAt = Date.now()

        const asset = await withRateLimitRetry(() => row.source === 'remote'
          ? uploadLibraryAssetFromUrl(accessToken.value!, row.path)
          : uploadLibraryAsset(accessToken.value!, importFiles.value.get(row.fileKey)!, 'BOOK_DOCUMENT'))
        const created = await withRateLimitRetry(() => createAdminLibraryBook(accessToken.value!, {
          tagIds: [...importTags.value],
          name: row.name,
          description: row.description || undefined,
          documentAssetId: asset.id,
        }))
        existingNames.add(nameKey)
        importProgress.created += 1
        if (importOptions.publish) {
          await withRateLimitRetry(() => transitionAdminContent(accessToken.value!, 'library/books', created.id, 'submit'))
          await withRateLimitRetry(() => transitionAdminContent(accessToken.value!, 'library/books', created.id, 'publish'))
        }
      }
      catch (error) {
        importFailures.value.push({
          row: index + 1,
          name: row.name,
          message: requestErrorMessage(error, 'Неизвестная ошибка импорта.'),
        })
      }
      finally {
        importProgress.processed += 1
      }
    }
    importFinished.value = true
    importProgress.current = ''
    importProgress.waiting = ''
    const result = `Импорт завершён: добавлено ${importProgress.created}, пропущено ${importProgress.skipped}, ошибок ${importFailures.value.length}.`
    showMessage(result, false)
    await loadBooks()
  }
  catch (error) {
    importFailures.value.push({ row: 0, name: 'Импорт', message: requestErrorMessage(error, 'Не удалось начать импорт.') })
    importFinished.value = true
  }
  finally {
    importing.value = false
    importProgress.current = ''
    importProgress.waiting = ''
  }
}

let originalBook: typeof form
const openEdit = async (book: AdminLibraryBookDto) => {
  if (!accessToken.value) return
  if (!validTags(book.tagIds)) {
    const saved = await tagEditor.value?.open({
      title: book.name,
      save: async ids => {
        const updated = await updateAdminLibraryBook(accessToken.value!, book.id, { tagIds: ids, expectedUpdatedAt: book.updatedAt })
        Object.assign(book, { tagIds: ids, updatedAt: updated.updatedAt })
      },
    })
    if (!saved) return
  }
  mode.value = 'edit'
  Object.assign(form, {
    id: book.id,
    name: book.name,
    description: book.description || '',
    categoryId: book.categoryId || '',
    tagIds: book.tagIds ?? [],
    documentAssetId: book.documentAssetId || '',
    documentName: book.document?.originalFilename || '',
    coverAssetId: book.coverAssetId || '',
    coverName: book.cover?.originalFilename || '',
    expectedUpdatedAt: book.updatedAt,
  })
  originalBook = { ...form }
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
  if (!accessToken.value || !form.name.trim() || !validTags(form.tagIds)) return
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
        tagIds: form.tagIds,
        categoryId: form.categoryId || null,
        documentAssetId,
        coverAssetId,
      })
    }
    else {
      await updateAdminLibraryBook(accessToken.value, form.id, {
        expectedUpdatedAt: form.expectedUpdatedAt,
        tagIds: form.tagIds,
        ...(form.name !== originalBook.name ? { name: form.name.trim() } : {}),
        ...(form.description !== originalBook.description ? { description: form.description.trim() || null } : {}),
        ...(form.categoryId !== originalBook.categoryId ? { categoryId: form.categoryId || null } : {}),
        ...(documentAssetId !== originalBook.documentAssetId ? { documentAssetId } : {}),
        ...(coverAssetId !== (originalBook.coverAssetId || null) ? { coverAssetId } : {}),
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

const addCategory = async () => {
  if (!accessToken.value) return
  const name = prompt('Название новой категории')?.trim()
  if (!name) return
  const suggested = name.toLocaleLowerCase('ru-RU')
    .replace(/[^a-zа-яё0-9]+/giu, '-')
    .replace(/^-|-$/g, '')
  const slug = prompt('Адрес категории латиницей', suggested)?.trim().toLowerCase()
  if (!slug) return
  try {
    const created = await createAdminLibraryCategory(accessToken.value, { name, slug, sortOrder: categories.value.length * 10 })
    categories.value = [...categories.value, created]
    form.categoryId = created.id
  }
  catch (error) {
    showMessage(error instanceof Error ? error.message : 'Не удалось создать категорию', true)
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
      <div class="library-admin__header-actions">
        <AppButton variant="secondary" @click="addCategory">Добавить категорию</AppButton>
        <AppButton variant="secondary" @click="openImport">Импортировать JSON</AppButton>
        <AppButton @click="openCreate">Добавить книгу</AppButton>
      </div>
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
          <CatalogTagLabels :ids="book.tagIds" />
          <small v-if="book.category">{{ book.category.name }}</small>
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

    <CatalogTagDialog ref="tagEditor" />
    <dialog ref="dialog" class="product-dialog library-editor-dialog" aria-labelledby="library-dialog-title">
      <form class="product-form" @submit.prevent="save">
        <header><div><p>книга библиотеки</p><h2 id="library-dialog-title">{{ mode === 'create' ? 'Новая книга' : 'Редактирование книги' }}</h2></div><button type="button" aria-label="Закрыть" @click="dialog?.close()">×</button></header>
        <label><span>Название</span><input v-model="form.name" required maxlength="250" placeholder="Название книги"></label>
        <AppSelect v-model="form.categoryId" label="Категория" :options="categoryOptions" />
        <CatalogTagPicker v-model="form.tagIds" :disabled="saving" />
        <label><span>Краткое описание</span><textarea v-model="form.description" rows="4" maxlength="1000" placeholder="О чём эта книга и кому она будет полезна" /><small>{{ form.description.length }}/1000</small></label>
        <label class="library-file-field">
          <span>PDF-файл <em>обязательно</em></span>
          <input type="file" accept="application/pdf,.pdf" :required="mode === 'create' && !form.documentAssetId" @change="pickDocument">
          <strong>{{ form.documentName || 'Выберите PDF до 100 МБ' }}</strong>
        </label>
        <label class="library-file-field">
          <span>Обложка <em>необязательно</em></span>
          <input type="file" accept="image/jpeg,image/png,image/webp" @change="pickCover">
          <strong>{{ form.coverName || 'JPG, PNG или WebP до 5 МБ' }}</strong>
        </label>
        <button v-if="form.coverName" type="button" class="library-remove-cover" @click="removeCover">Убрать обложку</button>
        <p v-if="uploadStage" class="library-upload-stage"><span class="product-spinner" /> {{ uploadStage }}</p>
        <footer><AppButton type="button" variant="secondary" :disabled="saving" @click="dialog?.close()">Отмена</AppButton><AppButton type="submit" :disabled="saving || !validTags(form.tagIds) || !form.name.trim() || (!documentFile && !form.documentAssetId)">{{ saving ? 'Сохраняем…' : 'Сохранить' }}</AppButton></footer>
      </form>
    </dialog>

    <dialog ref="importDialog" class="product-dialog library-import-dialog" aria-labelledby="library-import-title">
      <form class="product-form library-import-form" @submit.prevent="importBooks">
        <header>
          <div><p>массовая загрузка</p><h2 id="library-import-title">Импорт книг из JSON</h2></div>
          <button type="button" aria-label="Закрыть" :disabled="importing" @click="importDialog?.close()">×</button>
        </header>

        <div class="library-import-help">
          <p>Формат: <code>[{"name":"…","description":"…","path":"…"}]</code></p>
          <p>Если <code>path</code> содержит интернет-ссылку, PDF скачается автоматически. Для путей с диска, например <code>D:\книги\книга.pdf</code>, выберите ниже папку или сами PDF-файлы.</p>
        </div>

        <label class="library-file-field">
          <span>JSON со списком книг <em>обязательно</em></span>
          <input type="file" accept="application/json,.json" :disabled="importing" @change="parseImportJson">
          <strong>{{ importJsonName || 'Выберите books.json' }}</strong>
        </label>
        <p v-if="importParseError" class="product-message product-message--error" role="alert">{{ importParseError }}</p>

        <div v-if="importRows.length" class="library-import-summary">
          <div><strong>{{ importRows.length }}</strong><span>всего книг</span></div>
          <div><strong>{{ localImportCount }}</strong><span>с диска</span></div>
          <div><strong>{{ remoteImportCount }}</strong><span>по ссылке</span></div>
          <div :class="{ 'library-import-summary__warning': missingLocalRows.length }"><strong>{{ missingLocalRows.length }}</strong><span>файлов не найдено</span></div>
        </div>

        <section
          v-if="localImportCount"
          class="library-import-files"
          aria-labelledby="library-import-files-title"
          @dragover.prevent
          @drop.prevent="dropImportFiles"
        >
          <div class="library-import-files__heading">
            <div><strong id="library-import-files-title">PDF с этого компьютера</strong><span>Выбрано: {{ importFiles.size }}</span></div>
            <button v-if="importFiles.size" type="button" :disabled="importing" @click="clearImportFiles">Очистить</button>
          </div>
          <p class="library-import-local-note">Браузер не может сам открыть пути из JSON. Один раз выберите папку <strong>D:\книги</strong>, перетащите её PDF сюда или выберите все файлы вручную.</p>
          <div class="library-import-file-actions">
            <button class="library-file-picker" type="button" :disabled="importing" @click="pickImportDirectory">
              <span>Выбрать папку</span>
              <strong>Все PDF внутри папки</strong>
            </button>
            <button class="library-file-picker" type="button" :disabled="importing" @click="pickImportFiles">
              <span>Выбрать файлы</span>
              <strong>Можно выбрать сразу несколько</strong>
            </button>
            <input ref="importDirectoryInput" class="library-hidden-file-input" type="file" accept="application/pdf,.pdf" multiple webkitdirectory directory tabindex="-1" aria-hidden="true" @change="selectImportFiles">
            <input ref="importFilesInput" class="library-hidden-file-input" type="file" accept="application/pdf,.pdf" multiple tabindex="-1" aria-hidden="true" @change="selectImportFiles">
          </div>
          <p v-if="importSelectionError" class="product-message product-message--error" role="alert">{{ importSelectionError }}</p>
          <details v-if="missingLocalRows.length" class="library-import-missing">
            <summary>Не найдено файлов: {{ missingLocalRows.length }}</summary>
            <ul><li v-for="row in missingLocalRows.slice(0, 20)" :key="`${row.name}-${row.path}`">{{ row.path }}</li></ul>
            <p v-if="missingLocalRows.length > 20">И ещё {{ missingLocalRows.length - 20 }}.</p>
          </details>
        </section>

        <CatalogTagPicker v-if="importRows.length && !importFinished" v-model="importTags" :disabled="importing" />
        <div v-if="importRows.length" class="library-import-options">
          <label><input v-model="importOptions.skipExistingNames" type="checkbox" :disabled="importing"><span>Пропускать книги, название которых уже есть в библиотеке</span></label>
          <label :class="{ 'library-import-option--disabled': !canAutoPublish }"><input v-model="importOptions.publish" type="checkbox" :disabled="importing || !canAutoPublish"><span>Сразу отправлять на проверку и публиковать</span></label>
          <small v-if="!canAutoPublish">Без прав проверки и публикации книги будут сохранены как черновики.</small>
        </div>

        <section v-if="importing || importFinished" class="library-import-progress" aria-live="polite">
          <div><strong>{{ importing ? `Импортируем ${Math.min(importProgress.processed + 1, importProgress.total)} из ${importProgress.total}` : 'Импорт завершён' }}</strong><span>{{ importProgress.current }}</span></div>
          <progress :value="importProgress.processed" :max="Math.max(importProgress.total, 1)" />
          <p v-if="importProgress.waiting" class="library-import-wait"><span class="product-spinner" /> {{ importProgress.waiting }}</p>
          <p>Добавлено: {{ importProgress.created }} · Пропущено: {{ importProgress.skipped }} · Ошибок: {{ importFailures.length }}</p>
        </section>

        <details v-if="importFailures.length" class="library-import-errors" open>
          <summary>Ошибки импорта: {{ importFailures.length }}</summary>
          <ul><li v-for="failure in importFailures" :key="`${failure.row}-${failure.name}`"><strong>{{ failure.row ? `Строка ${failure.row}: ` : '' }}{{ failure.name }}</strong><span>{{ failure.message }}</span></li></ul>
        </details>

        <footer>
          <AppButton type="button" variant="secondary" :disabled="importing" @click="importDialog?.close()">{{ importFinished ? 'Закрыть' : 'Отмена' }}</AppButton>
          <AppButton type="submit" :disabled="importing || !importReady">{{ importing ? 'Импортируем…' : `Импортировать ${importRows.length || ''}` }}</AppButton>
        </footer>
      </form>
    </dialog>
  </section>
</template>

<style scoped>
.library-admin { display: flex; flex-direction: column; gap: 20px; }
.library-admin__header { display: flex; align-items: center; justify-content: space-between; gap: 20px; }
.library-admin__header-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 10px; }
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
.library-import-dialog { width: min(820px, calc(100vw - 32px)); }
.library-import-form { max-height: min(86vh, 920px); overflow-y: auto; }
.library-import-help { display: grid; gap: 7px; padding: 14px 16px; border-left: 3px solid var(--accent); background: rgba(197,165,90,.06); color: var(--text-secondary); font-size: 13px; line-height: 1.5; }
.library-import-help code { color: var(--accent-soft); overflow-wrap: anywhere; }
.library-import-summary { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.library-import-summary div { display: flex; min-width: 0; flex-direction: column; gap: 3px; padding: 12px; border: 1px solid var(--border-default); border-radius: 9px; background: var(--bg-surface); }
.library-import-summary strong { color: var(--accent); font-size: 22px; }
.library-import-summary span { color: var(--text-secondary); font-size: 11px; line-height: 1.3; }
.library-import-summary .library-import-summary__warning { border-color: rgba(229,92,96,.55); }
.library-import-summary__warning strong { color: var(--status-live); }
.library-import-files { display: grid; gap: 12px; padding: 16px; border: 1px solid var(--border-default); border-radius: 11px; background: var(--bg-surface); }
.library-import-files__heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.library-import-files__heading div { display: flex; flex-direction: column; gap: 3px; }
.library-import-files__heading span { color: var(--text-secondary); font-size: 12px; }
.library-import-files__heading button { border: 0; background: transparent; color: var(--accent); cursor: pointer; }
.library-import-local-note { color: var(--text-secondary); font-size: 12px; line-height: 1.5; }
.library-import-local-note strong { color: var(--text-primary); }
.library-import-file-actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.library-file-picker { display: flex; flex-direction: column; align-items: flex-start; gap: 7px; padding: 14px 16px; border: 1px dashed var(--border-accent); border-radius: 10px; background: rgba(197,165,90,.04); color: var(--text-secondary); text-align: left; cursor: pointer; }
.library-file-picker:hover { border-color: var(--accent); background: rgba(197,165,90,.09); }
.library-file-picker:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.library-file-picker:disabled { cursor: wait; opacity: .55; }
.library-file-picker strong { color: var(--accent-soft); font-size: 13px; }
.library-hidden-file-input { position: fixed; width: 1px; height: 1px; left: -9999px; opacity: 0; pointer-events: none; }
.library-import-missing, .library-import-errors { padding: 12px 14px; border: 1px solid rgba(229,92,96,.45); border-radius: 9px; background: rgba(229,92,96,.05); color: var(--text-secondary); font-size: 12px; }
.library-import-missing summary, .library-import-errors summary { color: var(--status-live); font-weight: 700; cursor: pointer; }
.library-import-missing ul, .library-import-errors ul { display: grid; gap: 7px; margin: 10px 0 0 18px; }
.library-import-missing li { overflow-wrap: anywhere; }
.library-import-errors li { display: grid; gap: 2px; }
.library-import-errors li strong { color: var(--text-primary); }
.library-import-options { display: grid; gap: 10px; }
.library-import-options label { display: flex; align-items: flex-start; gap: 10px; color: var(--text-primary); line-height: 1.4; cursor: pointer; }
.library-import-options input { width: 18px; height: 18px; margin-top: 1px; accent-color: var(--accent); }
.library-import-options small { color: var(--text-secondary); }
.library-import-option--disabled { opacity: .55; }
.library-import-progress { display: grid; gap: 8px; padding: 14px; border: 1px solid var(--border-accent); border-radius: 10px; background: rgba(197,165,90,.06); }
.library-import-progress div { display: flex; justify-content: space-between; gap: 12px; }
.library-import-progress div span { max-width: 55%; overflow: hidden; color: var(--text-secondary); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.library-import-progress progress { width: 100%; height: 8px; overflow: hidden; border: 0; border-radius: 999px; background: var(--bg-surface); accent-color: var(--accent); }
.library-import-progress progress::-webkit-progress-bar { background: var(--bg-surface); }
.library-import-progress progress::-webkit-progress-value { border-radius: 999px; background: var(--accent); }
.library-import-progress progress::-moz-progress-bar { border-radius: 999px; background: var(--accent); }
.library-import-progress p { color: var(--text-secondary); font-size: 12px; }
.library-import-progress .library-import-wait { display: flex; align-items: center; gap: 8px; color: var(--accent-soft); }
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
  .library-admin__header-actions { display: grid; }
  .library-admin__header :deep(.app-button), .library-admin__search :deep(.app-button) { width: 100%; }
  .library-admin-card { grid-template-columns: 88px minmax(0, 1fr); padding: 14px; gap: 14px; }
  .library-admin-card__cover { min-height: 124px; font-size: 34px; }
  .library-admin-card footer :deep(.app-button), .library-admin-card footer .text-danger-button { flex: 1 1 100%; }
  .library-import-summary { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .library-import-file-actions { grid-template-columns: 1fr; }
  .library-import-progress div { align-items: flex-start; flex-direction: column; }
  .library-import-progress div span { max-width: 100%; }
}
</style>
