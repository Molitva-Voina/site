<script setup lang="ts">
import {
  createAdminPrayer,
  createAdminPrayerCategory,
  deleteAdminPrayer,
  deleteAdminPrayerCategory,
  getAdminPrayer,
  importAdminPrayers,
  listAdminPrayerCategories,
  listAdminPrayers,
  transitionAdminContent,
  transitionAdminPrayersBulk,
  updateAdminPrayer,
  updateAdminPrayerCategory,
  type AdminPrayerCategoryDto,
  type AdminPrayerTextDto,
  type ContentStatus,
  type ContentWorkflowAction,
} from '~/shared/api/content-admin'
import {
  parsePrayerCatalogDocx,
  type DocxPrayerCatalogMode,
  type DocxPrayerCatalogResult,
} from '~/shared/docx/prayer-import'
import {
  parsePrayerCatalogJson,
  type PrayerCatalogJson,
  type PrayerJsonCategory,
  type PrayerJsonItem,
} from '~/shared/import/json-content'

const { accessToken } = useAuth()
const { hasPermission } = useProductAccess()
const categories = ref<AdminPrayerCategoryDto[]>([])
const prayers = ref<AdminPrayerTextDto[]>([])
const selectedCategoryId = ref('')
const expandedIds = ref(new Set<string>())
const pending = ref(false)
const prayersPending = ref(false)
const saving = ref(false)
const actionPendingId = ref('')
const errorMessage = ref('')
const notice = ref('')
const categoryDialog = ref<HTMLDialogElement | null>(null)
const prayerDialog = ref<HTMLDialogElement | null>(null)
const importDialog = ref<HTMLDialogElement | null>(null)
const categoryMode = ref<'create' | 'edit'>('create')
const tagEditor = useTagEditor()
const importTags = ref<number[]>([])
const moveTags = ref<number[]>([])
const prayerMode = ref<'create' | 'edit'>('create')
const slugEdited = ref(false)
const importPending = ref(false)
const importFilename = ref('')
const importSource = ref<ArrayBuffer | null>(null)
const importJson = ref<PrayerCatalogJson | null>(null)
const importAtRoot = ref(false)
const importRootPrayerDestinationId = ref('')
const importCategoryDestinations = ref<Record<string, string>>({})
const importDocxMode = ref<DocxPrayerCatalogMode>('prayerbook')
const importDocxGroupLevel = ref<number | ''>(1)
const importDocxPrayerLevel = ref(2)
const importDocxResult = ref<DocxPrayerCatalogResult | null>(null)
const importError = ref('')
const selectedPrayerIds = ref<string[]>([])
const bulkPending = ref(false)
const bulkMoveDialog = ref<HTMLDialogElement | null>(null)
const bulkMoveDestinationId = ref('')
const bulkMoveError = ref('')

const categoryForm = reactive({
  id: '',
  parentId: '' as string,
  name: '',
  slug: '',
  description: '',
  sortOrder: 0,
  expectedUpdatedAt: '',
})
const prayerForm = reactive({
  tagIds: [] as number[],
  id: '',
  categoryId: '',
  name: '',
  body: '',
  bodyHtml: '',
  sortOrder: 0,
  expectedUpdatedAt: '',
})

const canReview = computed(() => hasPermission('content.review'))
const canPublish = computed(() => hasPermission('content.publish'))
const selectedCategory = computed(() => categories.value.find(item => item.id === selectedCategoryId.value) || null)
const selectablePrayerIds = computed(() => prayers.value.map(prayer => prayer.id))
const selectedPrayers = computed(() => prayers.value
  .filter(prayer => selectedPrayerIds.value.includes(prayer.id)))
const selectedForReview = computed(() => prayers.value
  .filter(prayer => selectedPrayerIds.value.includes(prayer.id) && prayer.status === 'DRAFT'))
const selectedForPublish = computed(() => prayers.value
  .filter(prayer => selectedPrayerIds.value.includes(prayer.id) && prayer.status === 'IN_REVIEW'))
const selectedForArchive = computed(() => prayers.value
  .filter(prayer => selectedPrayerIds.value.includes(prayer.id) && prayer.status === 'PUBLISHED'))
const selectedForRestore = computed(() => prayers.value
  .filter(prayer => selectedPrayerIds.value.includes(prayer.id) && ['ARCHIVED', 'REJECTED'].includes(prayer.status)))
const allSelectablePrayersSelected = computed(() => Boolean(selectablePrayerIds.value.length)
  && selectablePrayerIds.value.every(id => selectedPrayerIds.value.includes(id)))
const countJsonCategories = (items: PrayerJsonCategory[]): number => items.reduce(
  (sum, item) => sum + 1 + countJsonCategories(item.categories), 0,
)
const countJsonPrayers = (items: PrayerJsonCategory[]): number => items.reduce(
  (sum, item) => sum + item.prayers.length + countJsonPrayers(item.categories), 0,
)
const importJsonCategoryCount = computed(() => countJsonCategories(importJson.value?.categories || []))
const importJsonPrayerCount = computed(() => (
  (importJson.value?.prayers.length || 0) + countJsonPrayers(importJson.value?.categories || [])
))
interface ImportJsonGroupRow {
  key: string
  depth: number
  category: PrayerJsonCategory
  parentName: string
}
const importJsonGroupRows = computed<ImportJsonGroupRow[]>(() => {
  const rows: ImportJsonGroupRow[] = []
  const walk = (items: PrayerJsonCategory[], depth: number, parentKey: string, parentName: string) => {
    items.forEach((category, index) => {
      const key = parentKey ? `${parentKey}.${index}` : String(index)
      rows.push({ key, depth, category, parentName })
      walk(category.categories, depth + 1, key, category.name)
    })
  }
  walk(importJson.value?.categories || [], 0, '', '')
  return rows
})
const importItemCount = computed(() => importJsonPrayerCount.value)
const importHasInvalidNames = computed(() => importJson.value
  ? importJsonGroupRows.value.some(row => !row.category.name.trim() || row.category.prayers.some(prayer => (
      !prayer.name.trim() || !prayer.body.trim() || prayer.body.length > 200000 || prayer.bodyHtml.length > 500000
    )))
    || importJson.value.prayers.some(prayer => (
      !prayer.name.trim() || !prayer.body.trim() || prayer.body.length > 200000 || prayer.bodyHtml.length > 500000
    ))
  : false)
const importNeedsRootPrayerDestination = computed(() => Boolean(
  importJson.value?.prayers.length && !importRootPrayerDestinationId.value,
))

const byParent = computed(() => {
  const map = new Map<string, AdminPrayerCategoryDto[]>()
  for (const category of categories.value) {
    const key = category.parentId || ''
    const siblings = map.get(key) || []
    siblings.push(category)
    map.set(key, siblings)
  }
  for (const siblings of map.values()) siblings.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'ru'))
  return map
})

interface TreeRow { category: AdminPrayerCategoryDto, depth: number, hasChildren: boolean }
const allTreeRows = computed<TreeRow[]>(() => {
  const rows: TreeRow[] = []
  const seen = new Set<string>()
  const walk = (parentId: string, depth: number) => {
    for (const category of byParent.value.get(parentId) || []) {
      if (seen.has(category.id)) continue
      seen.add(category.id)
      rows.push({ category, depth, hasChildren: Boolean(byParent.value.get(category.id)?.length) })
      walk(category.id, depth + 1)
    }
  }
  walk('', 0)
  for (const category of categories.value) {
    if (seen.has(category.id)) continue
    rows.push({ category, depth: 0, hasChildren: Boolean(byParent.value.get(category.id)?.length) })
    walk(category.id, 1)
  }
  return rows
})

const bulkMoveDestinations = computed(() => allTreeRows.value
  .filter(row => row.category.id !== selectedCategoryId.value))

const visibleTreeRows = computed<TreeRow[]>(() => {
  const hidden = new Set<string>()
  const rows: TreeRow[] = []
  for (const row of allTreeRows.value) {
    if (row.category.parentId && hidden.has(row.category.parentId)) hidden.add(row.category.id)
    if (!hidden.has(row.category.id)) rows.push(row)
    if (row.hasChildren && !expandedIds.value.has(row.category.id)) hidden.add(row.category.id)
  }
  return rows
})

const descendantIds = (categoryId: string) => {
  const result = new Set<string>()
  const walk = (id: string) => {
    for (const child of byParent.value.get(id) || []) {
      if (result.has(child.id)) continue
      result.add(child.id)
      walk(child.id)
    }
  }
  walk(categoryId)
  return result
}

const nextCategorySortOrder = (parentId: string) => Math.max(
  -10,
  ...(byParent.value.get(parentId) || []).map(category => category.sortOrder),
) + 10

const nextPrayerSortOrder = () => Math.max(-10, ...prayers.value.map(prayer => prayer.sortOrder)) + 10

const selectedCategoryPath = computed(() => {
  if (!selectedCategory.value) return ''
  const path: string[] = []
  const visited = new Set<string>()
  let current: AdminPrayerCategoryDto | undefined | null = selectedCategory.value
  while (current && !visited.has(current.id)) {
    path.unshift(current.name)
    visited.add(current.id)
    const parentId: string | null = current.parentId
    current = parentId ? categories.value.find(item => item.id === parentId) : null
  }
  return path.join(' → ')
})

const availableParents = computed(() => {
  if (categoryMode.value !== 'edit' || !categoryForm.id) return allTreeRows.value
  const forbidden = descendantIds(categoryForm.id)
  forbidden.add(categoryForm.id)
  return allTreeRows.value.filter(row => !forbidden.has(row.category.id))
})

const statusLabel = (status: ContentStatus) => ({
  DRAFT: 'Черновик',
  IN_REVIEW: 'На проверке',
  REJECTED: 'Отклонено',
  PUBLISHED: 'Опубликовано',
  ARCHIVED: 'В архиве',
}[status])

const transliteration: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y',
  к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f',
  х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
}
const slugify = (value: string) => value.toLocaleLowerCase('ru')
  .split('').map(char => transliteration[char] ?? char).join('')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 160)

watch(() => categoryForm.name, (name) => {
  if (categoryMode.value === 'create' && !slugEdited.value) categoryForm.slug = slugify(name)
})

watch(() => categoryForm.parentId, (parentId) => {
  if (categoryMode.value === 'create') categoryForm.sortOrder = nextCategorySortOrder(parentId)
})

const showMessage = (message: string, error = false) => {
  errorMessage.value = error ? message : ''
  notice.value = error ? '' : message
}

const loadPrayers = async () => {
  selectedPrayerIds.value = []
  if (!accessToken.value || !selectedCategoryId.value) {
    prayers.value = []
    return
  }
  prayersPending.value = true
  try {
    prayers.value = (await listAdminPrayers(accessToken.value, selectedCategoryId.value)).items
  }
  catch (error) {
    showMessage(error instanceof Error ? error.message : 'Не удалось загрузить молитвы', true)
  }
  finally {
    prayersPending.value = false
  }
}

const loadCategories = async (preferredId = selectedCategoryId.value) => {
  if (!accessToken.value) return
  pending.value = true
  try {
    categories.value = (await listAdminPrayerCategories(accessToken.value)).items
    expandedIds.value = new Set(categories.value.map(item => item.id))
    selectedCategoryId.value = categories.value.some(item => item.id === preferredId)
      ? preferredId
      : categories.value[0]?.id || ''
    await loadPrayers()
  }
  catch (error) {
    showMessage(error instanceof Error ? error.message : 'Не удалось загрузить молитвослов', true)
  }
  finally {
    pending.value = false
  }
}

watch(accessToken, () => { void loadCategories() }, { immediate: true })

const selectCategory = async (category: AdminPrayerCategoryDto) => {
  selectedCategoryId.value = category.id
  await loadPrayers()
}

const toggleExpanded = (categoryId: string) => {
  const next = new Set(expandedIds.value)
  if (next.has(categoryId)) next.delete(categoryId)
  else next.add(categoryId)
  expandedIds.value = next
}

const resetCategoryForm = (parentId = '') => Object.assign(categoryForm, {
  id: '', parentId, name: '', slug: '', description: '', sortOrder: nextCategorySortOrder(parentId), expectedUpdatedAt: '',
})

const openCreateCategory = (parentId = '') => {
  categoryMode.value = 'create'
  slugEdited.value = false
  resetCategoryForm(parentId)
  categoryDialog.value?.showModal()
}

const openEditCategory = (category: AdminPrayerCategoryDto) => {
  categoryMode.value = 'edit'
  slugEdited.value = true
  Object.assign(categoryForm, {
    id: category.id,
    parentId: category.parentId || '',
    name: category.name,
    slug: category.slug,
    description: category.description || '',
    sortOrder: category.sortOrder,
    expectedUpdatedAt: category.updatedAt,
  })
  categoryDialog.value?.showModal()
}

const saveCategory = async () => {
  if (!accessToken.value) return
  saving.value = true
  try {
    const payload = {
      parentId: categoryForm.parentId || null,
      name: categoryForm.name.trim(),
      slug: categoryForm.slug.trim(),
      description: categoryForm.description.trim() || undefined,
      sortOrder: Number(categoryForm.sortOrder) || 0,
    }
    const saved = categoryMode.value === 'create'
      ? await createAdminPrayerCategory(accessToken.value, payload)
      : await updateAdminPrayerCategory(accessToken.value, categoryForm.id, {
          ...payload,
          description: payload.description || null,
          expectedUpdatedAt: categoryForm.expectedUpdatedAt,
        })
    categoryDialog.value?.close()
    showMessage(categoryMode.value === 'create' ? 'Категория создана.' : 'Категория обновлена.')
    await loadCategories(saved.id)
  }
  catch (error) {
    showMessage(error instanceof Error ? error.message : 'Не удалось сохранить категорию', true)
  }
  finally {
    saving.value = false
  }
}

const removeCategory = async (category: AdminPrayerCategoryDto) => {
  if (!accessToken.value) return
  const prayerCount = category._count?.prayerTexts || 0
  const childCount = category._count?.children || 0
  if (prayerCount || childCount) {
    const contents = [
      prayerCount ? `молитв: ${prayerCount}` : '',
      childCount ? `дочерних групп: ${childCount}` : '',
    ].filter(Boolean).join(', ')
    showMessage(`Сначала переместите или удалите содержимое группы «${category.name}» (${contents}).`, true)
    return
  }
  const kind = category.parentId ? 'подгруппу' : 'категорию'
  if (!confirm(`Окончательно удалить ${kind} «${category.name}»? Это действие нельзя отменить.`)) return
  actionPendingId.value = category.id
  try {
    await deleteAdminPrayerCategory(accessToken.value, category.id)
    showMessage('Категория удалена.')
    await loadCategories(category.parentId || '')
  }
  catch (error) {
    showMessage(error instanceof Error ? error.message : 'Не удалось удалить категорию', true)
  }
  finally {
    actionPendingId.value = ''
  }
}

const resetPrayerForm = (categoryId: string) => Object.assign(prayerForm, {
  id: '', categoryId, tagIds: [], name: '', body: '', bodyHtml: '', sortOrder: nextPrayerSortOrder(), expectedUpdatedAt: '',
})

const escapeRichText = (value: string) => value.replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character] || character))

const plainTextToRichHtml = (value: string) => value
  .split(/\n{2,}/)
  .map(paragraph => `<p>${escapeRichText(paragraph).replace(/\n/g, '<br>')}</p>`)
  .join('')

const richTextToPlainText = (value: string) => {
  if (!import.meta.client) return prayerForm.body
  const container = document.createElement('div')
  container.innerHTML = value
  return (container.innerText || container.textContent || '').replace(/\n{3,}/g, '\n\n').trim()
}

const prayerBodyText = computed(() => richTextToPlainText(prayerForm.bodyHtml))

const openCreatePrayer = () => {
  if (!selectedCategory.value) return
  prayerMode.value = 'create'
  resetPrayerForm(selectedCategory.value.id)
  prayerDialog.value?.showModal()
}

const resetImport = (preserveDocxOptions = false) => {
  importFilename.value = ''
  importSource.value = null
  importJson.value = null
  importDocxResult.value = null
  importRootPrayerDestinationId.value = ''
  importCategoryDestinations.value = {}
  importError.value = ''
  if (!preserveDocxOptions) {
    importDocxMode.value = 'prayerbook'
    importDocxGroupLevel.value = 1
    importDocxPrayerLevel.value = 2
  }
}

const openImportPrayers = (atRoot = false) => {
  importTags.value = []
  resetImport()
  importAtRoot.value = atRoot
  importRootPrayerDestinationId.value = atRoot ? '' : selectedCategory.value?.id || ''
  importDialog.value?.showModal()
}

const initializeImportCategoryDestinations = () => {
  const defaultDestination = importAtRoot.value ? '' : selectedCategory.value?.id || ''
  importCategoryDestinations.value = Object.fromEntries(importJsonGroupRows.value.map(row => [
    row.key,
    row.depth === 0 ? defaultDestination : '__inherit__',
  ]))
}

const parseDocxImport = async () => {
  if (!importSource.value) return
  importPending.value = true
  importError.value = ''
  try {
    const result = await parsePrayerCatalogDocx(importSource.value, {
      mode: importDocxMode.value,
      groupLevel: importDocxGroupLevel.value === '' ? null : importDocxGroupLevel.value,
      prayerLevel: importDocxPrayerLevel.value,
      fallbackTitle: importFilename.value,
    })
    importDocxResult.value = result
    importJson.value = result.catalog
    initializeImportCategoryDestinations()
  }
  catch (error) {
    importJson.value = null
    importDocxResult.value = null
    importError.value = error instanceof Error ? error.message : 'Не удалось разобрать DOCX'
  }
  finally {
    importPending.value = false
  }
}

const chooseImportFile = async (event: Event) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  resetImport(true)
  importRootPrayerDestinationId.value = importAtRoot.value ? '' : selectedCategory.value?.id || ''
  importFilename.value = file.name
  if (!/\.(docx|json)$/i.test(file.name)) {
    importError.value = 'Выберите файл в формате .docx или .json'
    input.value = ''
    return
  }
  if (/\.json$/i.test(file.name)) {
    importPending.value = true
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error('JSON должен быть не больше 10 МБ.')
      importJson.value = parsePrayerCatalogJson(await file.text())
      initializeImportCategoryDestinations()
    }
    catch (error) {
      importJson.value = null
      importError.value = error instanceof Error ? error.message : 'Не удалось разобрать JSON'
    }
    finally { importPending.value = false }
    return
  }
  importSource.value = await file.arrayBuffer()
  await parseDocxImport()
}

const changeDocxSettings = async () => { await parseDocxImport() }

const topLevel = { value: '', label: 'Верхний уровень' }
const treeOption = ({ category, depth }: Pick<TreeRow, 'category' | 'depth'>) => ({
  value: category.id, label: `${'— '.repeat(depth)}${category.name}`,
})
const parentOptions = computed(() => [topLevel, ...availableParents.value.map(treeOption)])
const categoryOptions = computed(() => allTreeRows.value.map(treeOption))
const moveOptions = computed(() => bulkMoveDestinations.value.map(treeOption))
const importLocations = computed(() => [topLevel, ...categoryOptions.value])
const importGroups = computed(() => importJsonGroupRows.value.map(row => ({
  ...row,
  locations: row.depth
    ? [{ value: '__inherit__', label: `Внутри группы «${row.parentName}»` }, ...importLocations.value]
    : importLocations.value,
})))

const docxModeOptions = [
  { value: 'prayerbook', label: 'Молитвослов — группы и отдельные молитвы' },
  { value: 'akathist', label: 'Акафист — один цельный текст' },
] as const
const headingOption = (level: number, disabled: boolean) => ({
  value: level,
  label: `Заголовок ${level}${importDocxResult.value?.availableHeadingLevels.includes(level) ? '' : ' — отсутствует'}`,
  disabled,
})
const groupLevelOptions = computed(() => [
  { value: '' as const, label: 'Не создавать группы' },
  ...[1, 2, 3, 4, 5].map(level => headingOption(level, level >= importDocxPrayerLevel.value)),
])
const prayerLevelOptions = computed(() => [1, 2, 3, 4, 5, 6].map(level =>
  headingOption(level, importDocxGroupLevel.value !== '' && level <= importDocxGroupLevel.value)))

const toggleAllSelectablePrayers = () => {
  selectedPrayerIds.value = allSelectablePrayersSelected.value ? [] : [...selectablePrayerIds.value]
}

const isPrayerSelectable = (_prayer: AdminPrayerTextDto) => true

const runBulkPrayerAction = async (action: 'submit' | 'publish' | 'archive' | 'restore') => {
  if (!accessToken.value || bulkPending.value) return
  const selectedByAction = {
    submit: selectedForReview.value,
    publish: selectedForPublish.value,
    archive: selectedForArchive.value,
    restore: selectedForRestore.value,
  }
  const selected = selectedByAction[action]
  if (!selected.length) return
  bulkPending.value = true
  actionPendingId.value = 'bulk'
  try {
    const result = await transitionAdminPrayersBulk(accessToken.value, {
      ids: selected.map(prayer => prayer.id),
      action,
    })
    const messages = {
      submit: `Отправлено на проверку: ${result.updated}.`,
      publish: `Опубликовано молитв: ${result.updated}.`,
      archive: `Перенесено в архив: ${result.updated}.`,
      restore: `Возвращено в черновики: ${result.updated}.`,
    }
    showMessage(messages[action])
    await loadPrayers()
  }
  catch (error) {
    showMessage(error instanceof Error ? error.message : 'Не удалось выполнить пакетную операцию', true)
  }
  finally {
    bulkPending.value = false
    actionPendingId.value = ''
  }
}

const movingUntagged = computed(() => selectedPrayers.value.some(p => !validTags(p.tagIds)))
const openBulkMove = () => {
  moveTags.value = []
  if (!selectedPrayers.value.length || !bulkMoveDestinations.value.length) return
  bulkMoveDestinationId.value = ''
  bulkMoveError.value = ''
  bulkMoveDialog.value?.showModal()
}

const moveSelectedPrayers = async () => {
  if (movingUntagged.value && !validTags(moveTags.value)) return
  if (!accessToken.value || bulkPending.value || !bulkMoveDestinationId.value || !selectedPrayers.value.length) return
  const sourceCategoryId = selectedCategoryId.value
  const selected = [...selectedPrayers.value]
  let moved = 0
  bulkPending.value = true
  bulkMoveError.value = ''
  actionPendingId.value = 'bulk-move'
  try {
    const destinationPrayers = (await listAdminPrayers(accessToken.value, bulkMoveDestinationId.value)).items
    const destinationNames = new Set(destinationPrayers.map(prayer => prayer.name.trim().toLocaleLowerCase('ru')))
    const duplicateNames = selected
      .map(prayer => prayer.name.trim())
      .filter(name => destinationNames.has(name.toLocaleLowerCase('ru')))
    if (duplicateNames.length) {
      const sample = duplicateNames.slice(0, 3).map(name => `«${name}»`).join(', ')
      const rest = duplicateNames.length > 3 ? ` и ещё ${duplicateNames.length - 3}` : ''
      throw new Error(`В выбранной группе уже есть: ${sample}${rest}. Переименуйте совпадающие записи и повторите.`)
    }

    let sortOrder = Math.max(-10, ...destinationPrayers.map(prayer => prayer.sortOrder)) + 10
    for (const prayer of selected) {
      await updateAdminPrayer(accessToken.value, prayer.id, {
        ...(!validTags(prayer.tagIds) ? { tagIds: moveTags.value } : {}),
        categoryId: bulkMoveDestinationId.value,
        name: prayer.name,
        body: prayer.body,
        bodyHtml: prayer.bodyHtml || plainTextToRichHtml(prayer.body),
        sortOrder,
        expectedUpdatedAt: prayer.updatedAt,
      })
      sortOrder += 10
      moved += 1
    }

    bulkMoveDialog.value?.close()
    selectedPrayerIds.value = []
    showMessage(`Перемещено молитв и акафистов: ${moved}.`)
    await loadCategories(sourceCategoryId)
  }
  catch (error) {
    const message = error instanceof Error ? error.message : 'Не удалось переместить выбранные записи'
    if (moved) {
      bulkMoveDialog.value?.close()
      showMessage(`Перемещено ${moved} из ${selected.length}. ${message}`, true)
      await loadCategories(sourceCategoryId)
    }
    else bulkMoveError.value = message
  }
  finally {
    bulkPending.value = false
    actionPendingId.value = ''
  }
}

const importPrayers = async () => {
  if (!accessToken.value || !importItemCount.value || !validTags(importTags.value)) return
  if (importHasInvalidNames.value) {
    importError.value = 'Проверьте названия и тексты: молитва должна быть непустой и не превышать допустимый объём.'
    return
  }
  if (importNeedsRootPrayerDestination.value) {
    importError.value = 'Выберите категорию назначения для молитв верхнего уровня.'
    return
  }
  importPending.value = true
  importError.value = ''
  try {
    if (importJson.value) {
      const knownCategories = [...categories.value]
      const reservedSlugs = new Set(knownCategories.map(category => category.slug))
      let imported = 0
      let createdCategories = 0
      let lastCategoryId = selectedCategory.value?.id || ''

      const importItems = async (categoryId: string, items: PrayerJsonItem[]) => {
        if (!items.length) return
        const existingNames = new Set((await listAdminPrayers(accessToken.value!, categoryId)).items
          .map(item => item.name.trim().toLocaleLowerCase('ru')))
        const uniqueItems = items.filter((item) => {
          const key = item.name.trim().toLocaleLowerCase('ru')
          if (existingNames.has(key)) return false
          existingNames.add(key)
          return true
        })
        for (let offset = 0; offset < uniqueItems.length; offset += 200) {
          const result = await importAdminPrayers(accessToken.value!, {
            tagIds: [...importTags.value],
            categoryId,
            sourceFilename: importFilename.value,
            items: uniqueItems.slice(offset, offset + 200),
          })
          imported += result.imported
        }
      }

      const nextCategorySlug = (item: PrayerJsonCategory) => {
        const fallback = item.slug.replace(/^-+|-+$/g, '') || 'group'
        const base = (slugify(item.name) || fallback).slice(0, 150)
        let candidate = base
        let suffix = 2
        while (reservedSlugs.has(candidate)) {
          const ending = `-${suffix++}`
          candidate = `${base.slice(0, 160 - ending.length)}${ending}`
        }
        reservedSlugs.add(candidate)
        return candidate
      }

      const importCategories = async (items: PrayerJsonCategory[], parentId: string | null, parentKey: string) => {
        for (const [index, item] of items.entries()) {
          const key = parentKey ? `${parentKey}.${index}` : String(index)
          const destination = importCategoryDestinations.value[key] ?? '__inherit__'
          const categoryParentId = destination === '__inherit__' ? parentId : destination || null
          let category = knownCategories.find(candidate => (
            candidate.parentId === categoryParentId
            && candidate.name.trim().toLocaleLowerCase('ru') === item.name.toLocaleLowerCase('ru')
          ))
          if (!category) {
            category = await createAdminPrayerCategory(accessToken.value!, {
              parentId: categoryParentId,
              name: item.name.trim(),
              slug: nextCategorySlug(item),
              description: item.description || undefined,
              sortOrder: item.sortOrder,
            })
            knownCategories.push(category)
            createdCategories += 1
          }
          lastCategoryId = category.id
          await importItems(category.id, item.prayers)
          await importCategories(item.categories, category.id, key)
        }
      }

      if (importJson.value.prayers.length) {
        await importItems(importRootPrayerDestinationId.value, importJson.value.prayers)
        lastCategoryId = importRootPrayerDestinationId.value
      }
      await importCategories(importJson.value.categories, importAtRoot.value ? null : selectedCategory.value?.id || null, '')
      importDialog.value?.close()
      showMessage(`Импортировано молитв: ${imported}. Создано категорий: ${createdCategories}. Все материалы созданы как черновики.`)
      await loadCategories(lastCategoryId)
      resetImport()
      return
    }
  }
  catch (error) {
    importError.value = error instanceof Error ? error.message : 'Не удалось импортировать молитвы'
  }
  finally {
    importPending.value = false
  }
}

let originalPrayer: typeof prayerForm
const openEditPrayer = async (prayer: AdminPrayerTextDto) => {
  if (!accessToken.value || actionPendingId.value) return
  actionPendingId.value = prayer.id
  errorMessage.value = ''
  try {
    const current = await getAdminPrayer(accessToken.value, prayer.id)
    if (!validTags(current.tagIds)) {
      const saved = await tagEditor.value?.open({
        title: current.name,
        save: async ids => {
          const updated = await updateAdminPrayer(accessToken.value!, current.id, { tagIds: ids, expectedUpdatedAt: current.updatedAt })
          for (const item of [current, prayer]) Object.assign(item, { tagIds: ids, updatedAt: updated.updatedAt })
        },
      })
      if (!saved) return
    }
    prayerMode.value = 'edit'
    Object.assign(prayerForm, {
      id: current.id,
      categoryId: current.categoryId,
      tagIds: current.tagIds ?? [],
      name: current.name,
      body: current.body,
      bodyHtml: current.bodyHtml || plainTextToRichHtml(current.body),
      sortOrder: current.sortOrder,
      expectedUpdatedAt: current.updatedAt,
    })
    originalPrayer = { ...prayerForm }
    prayerDialog.value?.showModal()
  }
  catch (error) {
    showMessage(error instanceof Error ? error.message : 'Не удалось открыть молитву для редактирования', true)
  }
  finally {
    actionPendingId.value = ''
  }
}

const savePrayer = async () => {
  if (!accessToken.value || !validTags(prayerForm.tagIds)) return
  saving.value = true
  try {
    const payload = {
      categoryId: prayerForm.categoryId,
      tagIds: prayerForm.tagIds,
      name: prayerForm.name.trim(),
      body: prayerBodyText.value,
      bodyHtml: prayerForm.bodyHtml,
      sortOrder: Number(prayerForm.sortOrder) || 0,
    }
    const saved = prayerMode.value === 'create'
      ? await createAdminPrayer(accessToken.value, payload)
      : await updateAdminPrayer(accessToken.value, prayerForm.id, {
          expectedUpdatedAt: prayerForm.expectedUpdatedAt,
          tagIds: prayerForm.tagIds,
          ...(prayerForm.categoryId !== originalPrayer.categoryId ? { categoryId: payload.categoryId } : {}),
          ...(prayerForm.name !== originalPrayer.name ? { name: payload.name } : {}),
          ...(prayerForm.sortOrder !== originalPrayer.sortOrder ? { sortOrder: payload.sortOrder } : {}),
          ...(prayerForm.bodyHtml !== originalPrayer.bodyHtml ? { body: payload.body, bodyHtml: payload.bodyHtml } : {}),
        })
    prayerDialog.value?.close()
    selectedCategoryId.value = saved.categoryId
    showMessage(prayerMode.value === 'create' ? 'Молитва добавлена.' : 'Молитва обновлена.')
    await loadCategories(saved.categoryId)
  }
  catch (error) {
    showMessage(error instanceof Error ? error.message : 'Не удалось сохранить молитву', true)
  }
  finally {
    saving.value = false
  }
}

const removePrayer = async (prayer: AdminPrayerTextDto) => {
  if (!accessToken.value || !confirm(`Удалить черновик молитвы «${prayer.name}»?`)) return
  actionPendingId.value = prayer.id
  try {
    await deleteAdminPrayer(accessToken.value, prayer.id)
    showMessage('Молитва удалена.')
    await loadCategories(selectedCategoryId.value)
  }
  catch (error) {
    showMessage(error instanceof Error ? error.message : 'Не удалось удалить молитву', true)
  }
  finally {
    actionPendingId.value = ''
  }
}

const transition = async (
  resource: 'prayer-categories' | 'prayers',
  item: AdminPrayerCategoryDto | AdminPrayerTextDto,
  action: ContentWorkflowAction,
  comment?: string,
) => {
  if (!accessToken.value) return
  actionPendingId.value = item.id
  try {
    await transitionAdminContent(accessToken.value, resource, item.id, action, comment)
    showMessage('Статус обновлён.')
    await loadCategories(resource === 'prayer-categories' ? item.id : selectedCategoryId.value)
  }
  catch (error) {
    showMessage(error instanceof Error ? error.message : 'Не удалось изменить статус', true)
  }
  finally {
    actionPendingId.value = ''
  }
}

const reject = async (
  resource: 'prayer-categories' | 'prayers',
  item: AdminPrayerCategoryDto | AdminPrayerTextDto,
) => {
  const comment = prompt('Укажите причину отклонения')?.trim()
  if (!comment) return
  await transition(resource, item, 'reject', comment)
}
</script>

<template>
  <section class="prayer-admin" aria-labelledby="prayer-admin-title">
    <header class="prayer-admin__header">
      <div><p>структура молитвослова</p><h3 id="prayer-admin-title">Категории и молитвы</h3></div>
      <div class="prayer-admin__header-actions">
        <AppButton variant="secondary" @click="openImportPrayers(true)">Импортировать</AppButton>
        <AppButton @click="openCreateCategory()">Добавить основную категорию</AppButton>
      </div>
    </header>
    <p class="prayer-admin__intro">Создавайте ветви любой глубины. Молитву можно добавить в любую выбранную категорию.</p>
    <p v-if="errorMessage" class="product-message product-message--error" role="alert">{{ errorMessage }}</p>
    <p v-if="notice" class="product-message product-message--success" role="status">{{ notice }}</p>

    <div v-if="pending" class="product-state"><span class="product-spinner" /> Загружаем молитвослов…</div>
    <div v-else class="prayer-admin__workspace">
      <aside class="prayer-tree" aria-label="Дерево категорий">
        <header><strong>Категории</strong><span>{{ categories.length }}</span></header>
        <div v-if="!categories.length" class="moderation-empty">Создайте первую категорию молитвослова.</div>
        <div v-else class="prayer-tree__list">
          <div
            v-for="row in visibleTreeRows"
            :key="row.category.id"
            class="prayer-tree-row"
            :class="{ active: selectedCategoryId === row.category.id }"
            :style="{ '--tree-depth': row.depth }"
          >
            <button
              v-if="row.hasChildren"
              class="prayer-tree-row__toggle"
              type="button"
              :aria-label="expandedIds.has(row.category.id) ? 'Свернуть ветку' : 'Развернуть ветку'"
              @click="toggleExpanded(row.category.id)"
            >{{ expandedIds.has(row.category.id) ? '−' : '+' }}</button>
            <span v-else class="prayer-tree-row__spacer" />
            <button class="prayer-tree-row__main" type="button" @click="selectCategory(row.category)">
              <strong>{{ row.category.name }}</strong>
              <small>{{ statusLabel(row.category.status) }} · {{ row.category._count?.prayerTexts || 0 }} молитв</small>
            </button>
          </div>
        </div>
      </aside>

      <section class="prayer-admin__content">
        <div v-if="!selectedCategory" class="moderation-detail__placeholder">
          <span aria-hidden="true">☦</span><h3>Выберите категорию</h3><p>Здесь появятся настройки ветки и молитвы.</p>
        </div>
        <template v-else>
          <header class="prayer-category-header">
            <div>
              <span class="content-status" :data-status="selectedCategory.status">{{ statusLabel(selectedCategory.status) }}</span>
              <h3>{{ selectedCategory.name }}</h3>
              <p>{{ selectedCategory.description || 'Описание категории не добавлено.' }}</p>
            </div>
            <AppDropdown class="prayer-category-header__actions" label="Действия категории">
              <button type="button" @click="openCreateCategory(selectedCategory.id)">Подкатегория</button>
              <button type="button" @click="openEditCategory(selectedCategory)">Переименовать / переместить</button>
              <button type="button" @click="openImportPrayers(false)">Импортировать</button>
              <button type="button" @click="openCreatePrayer">Добавить молитву</button>
            </AppDropdown>
          </header>

          <AppDropdown class="content-workflow-actions" label="Статус и модерация категории">
            <button type="button" v-if="(selectedCategory.status === 'DRAFT' && canReview) || selectedCategory.status === 'REJECTED'" :disabled="Boolean(actionPendingId)" @click="transition('prayer-categories', selectedCategory, selectedCategory.status === 'DRAFT' ? 'submit' : 'restore')">
              {{ selectedCategory.status === 'DRAFT' ? 'Отправить на проверку' : 'Вернуть в черновик' }}
            </button>
            <button type="button" v-if="selectedCategory.status === 'IN_REVIEW' && canReview" :disabled="Boolean(actionPendingId)" @click="reject('prayer-categories', selectedCategory)">Отклонить</button>
            <button type="button" v-if="selectedCategory.status === 'IN_REVIEW' && canPublish" :disabled="Boolean(actionPendingId)" @click="transition('prayer-categories', selectedCategory, 'publish')">Опубликовать</button>
            <button type="button" v-if="selectedCategory.status === 'PUBLISHED' && canPublish" :disabled="Boolean(actionPendingId)" @click="transition('prayer-categories', selectedCategory, 'archive')">Убрать из молитвослова</button>
            <button type="button" v-if="selectedCategory.status === 'ARCHIVED'" :disabled="Boolean(actionPendingId)" @click="transition('prayer-categories', selectedCategory, 'restore')">Вернуть в черновик</button>
            <button v-if="['DRAFT', 'ARCHIVED'].includes(selectedCategory.status)" class="app-dropdown__danger" type="button" :disabled="Boolean(actionPendingId)" @click="removeCategory(selectedCategory)">{{ selectedCategory.parentId ? 'Удалить подкатегорию навсегда' : 'Удалить категорию навсегда' }}</button>
          </AppDropdown>

          <div v-if="prayersPending" class="product-state"><span class="product-spinner" /> Загружаем молитвы…</div>
          <div v-else-if="!prayers.length" class="prayer-list-empty"><span aria-hidden="true">☦</span><strong>В этой категории пока нет молитв</strong><p>Добавьте первую молитву или создайте дочернюю категорию.</p></div>
          <div v-else class="prayer-admin-list">
            <section class="prayer-bulk-toolbar" aria-label="Пакетная модерация молитв">
              <label class="prayer-bulk-toolbar__select-all">
                <input
                  type="checkbox"
                  :checked="allSelectablePrayersSelected"
                  :disabled="!selectablePrayerIds.length || bulkPending"
                  @change="toggleAllSelectablePrayers"
                >
                <span>Выбрать все</span>
              </label>
              <span class="prayer-bulk-toolbar__count">Выбрано: {{ selectedPrayerIds.length }}</span>
              <AppDropdown class="prayer-bulk-toolbar__actions" label="Действия с выбранными">
                <button type="button"
                  v-if="canReview"
                  :disabled="bulkPending || !selectedForReview.length"
                  @click="runBulkPrayerAction('submit')"
                >На проверку ({{ selectedForReview.length }})</button>
                <button type="button"
                  v-if="canPublish"
                  :disabled="bulkPending || !selectedForPublish.length"
                  @click="runBulkPrayerAction('publish')"
                >Опубликовать ({{ selectedForPublish.length }})</button>
                <button type="button"
                  v-if="canPublish"
                  :disabled="bulkPending || !selectedForArchive.length"
                  @click="runBulkPrayerAction('archive')"
                >В архив ({{ selectedForArchive.length }})</button>
                <button type="button"
                  :disabled="bulkPending || !selectedForRestore.length"
                  @click="runBulkPrayerAction('restore')"
                >В черновик ({{ selectedForRestore.length }})</button>
                <button type="button"
                  :disabled="bulkPending || !selectedPrayerIds.length || !bulkMoveDestinations.length"
                  @click="openBulkMove"
                >Переместить ({{ selectedPrayerIds.length }})</button>
              </AppDropdown>
            </section>
            <article v-for="prayer in prayers" :key="prayer.id" class="prayer-admin-card">
              <header>
                <label class="prayer-admin-card__select" :title="isPrayerSelectable(prayer) ? 'Выбрать молитву' : 'Для этого статуса пакетные действия недоступны'">
                  <input
                    v-model="selectedPrayerIds"
                    type="checkbox"
                    :value="prayer.id"
                    :disabled="!isPrayerSelectable(prayer) || bulkPending"
                  >
                  <span class="sr-only">Выбрать молитву «{{ prayer.name }}»</span>
                </label>
                <div class="prayer-admin-card__title"><span class="content-status" :data-status="prayer.status">{{ statusLabel(prayer.status) }}</span><h4>{{ prayer.name }}</h4><CatalogTagLabels :ids="prayer.tagIds" /></div>
                <AppDropdown class="prayer-admin-card__actions" label="Действия">
                  <button type="button" :disabled="Boolean(actionPendingId)" @click="openEditPrayer(prayer)">Изменить</button>
                  <button type="button" v-if="(prayer.status === 'DRAFT' && canReview) || prayer.status === 'REJECTED'" :disabled="Boolean(actionPendingId)" @click="transition('prayers', prayer, prayer.status === 'DRAFT' ? 'submit' : 'restore')">
                    {{ prayer.status === 'DRAFT' ? 'На проверку' : 'Вернуть' }}
                  </button>
                  <button type="button" v-if="prayer.status === 'IN_REVIEW' && canReview" :disabled="Boolean(actionPendingId)" @click="reject('prayers', prayer)">Отклонить</button>
                  <button type="button" v-if="prayer.status === 'IN_REVIEW' && canPublish" :disabled="Boolean(actionPendingId)" @click="transition('prayers', prayer, 'publish')">Опубликовать</button>
                  <button type="button" v-if="prayer.status === 'PUBLISHED' && canPublish" :disabled="Boolean(actionPendingId)" @click="transition('prayers', prayer, 'archive')">В архив</button>
                  <button type="button" v-if="prayer.status === 'ARCHIVED'" :disabled="Boolean(actionPendingId)" @click="transition('prayers', prayer, 'restore')">Вернуть</button>
                  <button v-if="prayer.status === 'DRAFT'" class="app-dropdown__danger" type="button" :disabled="Boolean(actionPendingId)" @click="removePrayer(prayer)">Удалить</button>
                </AppDropdown>
              </header>
              <div v-if="prayer.bodyHtml" class="prayer-admin-card__preview prayer-rich-text" v-html="prayer.bodyHtml" />
              <p v-else>{{ prayer.body }}</p>
            </article>
          </div>
        </template>
      </section>
    </div>

    <dialog ref="categoryDialog" class="product-dialog" aria-labelledby="category-dialog-title">
      <form class="product-form" @submit.prevent="saveCategory">
        <header><div><p>группа молитв</p><h2 id="category-dialog-title">{{ categoryMode === 'create' ? 'Новая группа' : 'Переименование и перемещение группы' }}</h2></div><button type="button" aria-label="Закрыть" @click="categoryDialog?.close()">×</button></header>
        <AppSelect v-model="categoryForm.parentId" label="Расположение группы" :options="parentOptions" />
        <label><span>Название группы</span><input v-model="categoryForm.name" required maxlength="150" placeholder="Например, Акафист Архангелу Михаилу"></label>
        <label><span>Адрес в ссылке</span><input v-model="categoryForm.slug" required maxlength="160" pattern="[a-z0-9]+(?:-[a-z0-9]+)*" placeholder="utrennie-molitvy" @input="slugEdited = true"></label>
        <label><span>Описание</span><textarea v-model="categoryForm.description" rows="3" maxlength="5000" /></label>
        <footer><AppButton type="button" variant="secondary" @click="categoryDialog?.close()">Отмена</AppButton><AppButton type="submit" :disabled="saving || !categoryForm.name.trim() || !categoryForm.slug.trim()">{{ saving ? 'Сохраняем…' : 'Сохранить' }}</AppButton></footer>
      </form>
    </dialog>

    <CatalogTagDialog ref="tagEditor" />
    <dialog ref="prayerDialog" class="product-dialog prayer-editor-dialog" aria-labelledby="prayer-dialog-title">
      <form class="product-form" @submit.prevent="savePrayer">
        <header><div><p>текст молитвы</p><h2 id="prayer-dialog-title">{{ prayerMode === 'create' ? 'Новая молитва' : 'Редактирование' }}</h2></div><button type="button" aria-label="Закрыть" @click="prayerDialog?.close()">×</button></header>
        <AppSelect
          v-model="prayerForm.categoryId" label="Категория"
          :options="categoryOptions" required placeholder="Выберите категорию"
        />
        <label><span>Название</span><input v-model="prayerForm.name" required maxlength="200"></label>
        <CatalogTagPicker v-model="prayerForm.tagIds" :disabled="saving" />
        <div class="product-form__field"><span>Текст молитвы</span><RichTextEditor v-model="prayerForm.bodyHtml" :disabled="saving" /></div>
        <footer><AppButton type="button" variant="secondary" @click="prayerDialog?.close()">Отмена</AppButton><AppButton type="submit" :disabled="saving || !validTags(prayerForm.tagIds) || !prayerForm.name.trim() || !prayerBodyText">{{ saving ? 'Сохраняем…' : 'Сохранить' }}</AppButton></footer>
      </form>
    </dialog>

    <dialog ref="bulkMoveDialog" class="product-dialog" aria-labelledby="bulk-move-dialog-title">
      <form class="product-form" @submit.prevent="moveSelectedPrayers">
        <header>
          <div><p>массовое перемещение</p><h2 id="bulk-move-dialog-title">Переместить выбранные записи</h2></div>
          <button type="button" aria-label="Закрыть" :disabled="bulkPending" @click="bulkMoveDialog?.close()">×</button>
        </header>
        <p>Будут перемещены молитвы и акафисты: {{ selectedPrayers.length }}.</p>
        <AppSelect
          v-model="bulkMoveDestinationId" label="Новая группа или подгруппа"
          :options="moveOptions" required :disabled="bulkPending" placeholder="Выберите место назначения"
        />
        <template v-if="movingUntagged">
          <span>Для выбранных записей без тегов</span>
          <CatalogTagPicker v-model="moveTags" :disabled="bulkPending" />
        </template>
        <p v-if="bulkMoveError" class="product-message product-message--error" role="alert">{{ bulkMoveError }}</p>
        <footer>
          <AppButton type="button" variant="secondary" :disabled="bulkPending" @click="bulkMoveDialog?.close()">Отмена</AppButton>
          <AppButton type="submit" :disabled="bulkPending || !bulkMoveDestinationId || (movingUntagged && !validTags(moveTags))">
            {{ bulkPending ? 'Перемещаем…' : `Переместить (${selectedPrayers.length})` }}
          </AppButton>
        </footer>
      </form>
    </dialog>

    <dialog ref="importDialog" class="product-dialog prayer-import-dialog" aria-labelledby="prayer-import-title">
      <form class="product-form prayer-import" @submit.prevent="importPrayers">
        <header>
          <div><p>массовое добавление</p><h2 id="prayer-import-title">Импорт молитв</h2></div>
          <button type="button" aria-label="Закрыть" @click="importDialog?.close()">×</button>
        </header>

        <div class="prayer-import__target">
          <span>Место импорта</span>
          <strong>{{ importAtRoot ? 'Корень молитвослова' : selectedCategoryPath }}</strong>
          <small v-if="importAtRoot">Категории и подкатегории из файла будут созданы автоматически.</small>
          <small v-else>Молитвы и вложенные категории будут созданы здесь как черновики.</small>
        </div>

        <div class="prayer-import__settings">
          <AppSelect
            v-model="importDocxMode" label="Как разобрать DOCX"
            :options="docxModeOptions" :disabled="importPending" @change="changeDocxSettings"
          />
          <div>
            <span>{{ importDocxMode === 'akathist' ? 'Цельный акафист' : 'Структурированный молитвослов' }}</span>
            <small v-if="importDocxMode === 'akathist'">Первый заголовок станет названием, остальной документ — единым форматированным текстом.</small>
            <small v-else>Уровни групп и молитв можно настроить после выбора файла.</small>
          </div>
        </div>

        <label class="prayer-import__file">
          <span>JSON или документ Word</span>
          <input type="file" accept=".json,application/json,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" :disabled="importPending" @change="chooseImportFile">
          <small>Для JSON используется готовая структура файла. Способ разбора DOCX задаётся выше.</small>
        </label>

        <p v-if="importError" class="product-message product-message--error" role="alert">{{ importError }}</p>
        <div v-if="importPending" class="product-state"><span class="product-spinner" /> Обрабатываем документ…</div>

        <div v-if="importSource && importDocxMode === 'prayerbook'" class="prayer-import__settings">
          <AppSelect
            v-model="importDocxGroupLevel" label="Заголовок — группа"
            :options="groupLevelOptions" :disabled="importPending" @change="changeDocxSettings"
          />
          <AppSelect
            v-model="importDocxPrayerLevel" label="Заголовок — отдельная молитва"
            :options="prayerLevelOptions" :disabled="importPending" @change="changeDocxSettings"
          />
          <div>
            <span>Внутренние подзаголовки</span>
            <small>Все остальные уровни остаются внутри молитвы и сохраняются как форматированные заголовки текста.</small>
          </div>
        </div>

        <ul v-if="importDocxResult?.warnings.length && !importPending" class="prayer-import__warnings">
          <li v-for="warning in importDocxResult.warnings" :key="warning">{{ warning }}</li>
        </ul>

        <template v-if="importJson && !importPending">
          <CatalogTagPicker v-model="importTags" />
          <div class="prayer-import__settings">
            <div>
              <span>Результат разбора файла</span>
              <strong>{{ importJsonPrayerCount }} молитв · {{ importJsonCategoryCount }} групп</strong>
              <small v-if="importSource && importDocxMode === 'akathist'">Акафист будет импортирован одной записью с сохранением частей, абзацев и переносов.</small>
              <small v-else>До импорта можно переименовать любую группу и любую молитву, а также выбрать их расположение.</small>
            </div>
          </div>

          <section v-if="importJson.prayers.length" class="prayer-import-root-items">
            <AppSelect
              v-model="importRootPrayerDestinationId" label="Категория для молитв верхнего уровня"
              :options="categoryOptions" required placeholder="Выберите категорию"
            />
            <div class="prayer-import-name-list">
              <label v-for="(prayer, index) in importJson.prayers" :key="index">
                <span>Название молитвы {{ index + 1 }}</span>
                <input v-model="prayer.name" required maxlength="200">
              </label>
            </div>
          </section>

          <div class="prayer-import-groups">
            <article
              v-for="row in importGroups"
              :key="row.key"
              class="prayer-import-group"
              :style="{ '--import-depth': row.depth }"
            >
              <header>
                <label>
                  <span>Название группы</span>
                  <input v-model="row.category.name" required maxlength="150">
                </label>
                <AppSelect
                  label="Расположение всей группы"
                  :model-value="importCategoryDestinations[row.key] ?? ''"
                  :options="row.locations"
                  @update:model-value="importCategoryDestinations[row.key] = $event"
                />
              </header>
              <details v-if="row.category.prayers.length">
                <summary>Молитвы внутри группы: {{ row.category.prayers.length }}</summary>
                <div class="prayer-import-name-list">
                  <label v-for="(prayer, index) in row.category.prayers" :key="index">
                    <span>Название {{ index + 1 }}</span>
                    <input v-model="prayer.name" required maxlength="200">
                  </label>
                </div>
              </details>
            </article>
          </div>
        </template>

        <footer>
          <AppButton type="button" variant="secondary" :disabled="importPending" @click="importDialog?.close()">Отмена</AppButton>
          <AppButton type="submit" :disabled="importPending || !validTags(importTags) || !importItemCount || importHasInvalidNames || importNeedsRootPrayerDestination">
            {{ importPending ? 'Импортируем…' : `Импортировать (${importItemCount})` }}
          </AppButton>
        </footer>
      </form>
    </dialog>
  </section>
</template>
