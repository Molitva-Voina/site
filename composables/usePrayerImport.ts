import {
  importAdminPrayers,
  importSummary,
  type PrayerImportResult,
  type AdminPrayerCategoryDto,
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
} from '~/shared/import/json-content'

export const usePrayerImport = (
  selectedCategory: Readonly<Ref<AdminPrayerCategoryDto | null>>,
  loadCategories: (id: string) => Promise<void>,
  showMessage: (message: string) => void,
) => {
  const { accessToken } = useAuth()
  const importRejections = ref<PrayerImportResult['report']>([])
  const importDialog = ref<HTMLDialogElement | null>(null)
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
  let version = 0
  let submission: AbortController | null = null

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

  const resetImport = (preserveDocxOptions = false) => {
    version++
    submission?.abort()
    submission = null
    importPending.value = false
    importRejections.value = []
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
    if (!importSource.value || submission) return
    const current = ++version
    importCategoryDestinations.value = {}
    importRejections.value = []
    importPending.value = true
    importError.value = ''
    try {
      const result = await parsePrayerCatalogDocx(importSource.value, {
        mode: importDocxMode.value,
        groupLevel: importDocxGroupLevel.value === '' ? null : importDocxGroupLevel.value,
        prayerLevel: importDocxPrayerLevel.value,
        fallbackTitle: importFilename.value,
      })
      if (current !== version) return
      importDocxResult.value = result
      importJson.value = result.catalog
      initializeImportCategoryDestinations()
    }
    catch (error) {
      if (current !== version) return
      importJson.value = null
      importDocxResult.value = null
      importError.value = error instanceof Error ? error.message : 'Не удалось разобрать DOCX'
    }
    finally {
      if (current === version) importPending.value = false
    }
  }

  const chooseImportFile = async (event: Event) => {
    const input = event.target as HTMLInputElement
    const file = input.files?.[0]
    if (!file) return
    input.value = ''
    resetImport(true)
    const current = version
    importRootPrayerDestinationId.value = importAtRoot.value ? '' : selectedCategory.value?.id || ''
    importFilename.value = file.name
    importPending.value = true
    try {
      if (/\.json$/i.test(file.name)) {
        if (file.size > 10 * 1024 * 1024) throw new Error('JSON должен быть не больше 10 МБ.')
        const text = await file.text()
        if (current !== version) return
        importJson.value = parsePrayerCatalogJson(text)
        initializeImportCategoryDestinations()
      }
      else if (/\.docx$/i.test(file.name)) {
        const buffer = await file.arrayBuffer()
        if (current !== version) return
        importSource.value = buffer
        await parseDocxImport()
      }
      else throw new Error('Выберите файл в формате .docx или .json')
    }
    catch (error) {
      if (current === version) importError.value = error instanceof Error ? error.message : 'Не удалось прочитать файл'
    }
    finally {
      if (current === version) importPending.value = false
    }
  }

  const changeDocxSettings = async () => { await parseDocxImport() }

  const closeImport = () => {
    resetImport()
    importDialog.value?.close()
  }

  onBeforeUnmount(() => resetImport())

  const importPrayers = async () => {
    if (!accessToken.value || !importItemCount.value || importPending.value) return
    if (importHasInvalidNames.value) {
      importError.value = 'Проверьте названия и тексты: молитва должна быть непустой и не превышать допустимый объём.'
      return
    }
    if (importNeedsRootPrayerDestination.value) {
      importError.value = 'Выберите категорию назначения для молитв верхнего уровня.'
      return
    }
    const current = version
    submission = new AbortController()
    importPending.value = true
    importError.value = ''
    try {
      if (importJson.value) {
        const result = await importAdminPrayers(accessToken.value, {
          planVersion: 1,
          sourceFilename: importFilename.value,
          rootCategoryId: importRootPrayerDestinationId.value || null,
          prayers: importJson.value.prayers,
          groups: importJsonGroupRows.value.map(({ key, category }) => {
            const destination = importCategoryDestinations.value[key] ?? '__inherit__'
            const parentKey = key.split('.').slice(0, -1).join('.')
            return {
              key,
              ...(destination === '__inherit__' && parentKey
                ? { parentKey }
                : { parentId: destination === '__inherit__' ? (importAtRoot.value ? null : selectedCategory.value?.id ?? null) : destination || null }),
              name: category.name, description: category.description, sortOrder: category.sortOrder, prayers: category.prayers,
            }
          }),
        }, submission.signal)
        if (current !== version) return
        importRejections.value = result.report.filter(row => row.action === 'rejected')
        if (result.partial) {
          importError.value = importSummary(result)
          return
        }
        importJson.value = null
        importSource.value = null
        importDocxResult.value = null
        importDialog.value?.close()
        await loadCategories(Object.values(result.bindings ?? {}).at(-1) || selectedCategory.value?.id || '')
        if (current === version) showMessage(importSummary(result))
        return
      }
    }
    catch (error) {
      if (current === version) importError.value = error instanceof Error ? error.message : 'Не удалось импортировать молитвы'
    }
    finally {
      if (current === version) {
        submission = null
        importPending.value = false
      }
    }
  }

  return {
    importDialog, importAtRoot, importDocxMode, importPending, importError, importSource,
    importFilename, importDocxGroupLevel, importDocxPrayerLevel, importDocxResult,
    importJson, importJsonPrayerCount, importJsonCategoryCount, importRootPrayerDestinationId,
    importJsonGroupRows, importCategoryDestinations, importItemCount, importHasInvalidNames,
    importNeedsRootPrayerDestination, importRejections, openImportPrayers, closeImport,
    changeDocxSettings, chooseImportFile, importPrayers,
  }
}
