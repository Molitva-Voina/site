import {
  createLandingDraft,
  ensureAdminLandingPage,
  getCmsAssetPublicUrl,
  getLandingEditor,
  getPublishedLandingPage,
  publishLandingRevision,
  saveLandingDraft,
  submitLandingRevision,
  uploadLandingImage,
} from '~/shared/api/cms'
import { landingSection, quoteError, type LandingSlides, type LandingQuote } from '~/shared/landing/brand'
import { ApiError } from '~/shared/api/types'
import type {
  CmsPageDto,
  LandingContentDocument,
  LandingContentDocumentV1,
  LandingContentDocumentV2,
  LandingContentEntry,
  LandingContentSection,
  LandingPageRevisionDto,
  PublishedCmsPageDto,
} from '~/shared/api/types'
import {
  applySemanticLandingEntries,
  applySemanticLandingImage,
  isSemanticLandingEntryKey,
  semanticEntriesFromDocument,
} from '~/shared/landing/editor-content.mjs'

const emptyLegacyContent = (): LandingContentDocumentV1 => ({
  schemaVersion: 1,
  entries: {},
  rolePoints: [],
})

const isRevisionContent = (value: LandingContentDocument): value is LandingContentDocumentV2 => value.schemaVersion === 2

const cleanEntry = (entry: unknown): LandingContentEntry | null => {
  if (!entry || typeof entry !== 'object') return null
  const value = entry as Partial<LandingContentEntry>
  if (value.kind !== 'text' && value.kind !== 'image') return null
  if (typeof value.value !== 'string' && typeof value.assetId !== 'string') return null
  return {
    kind: value.kind,
    ...(typeof value.value === 'string' ? { value: value.value } : {}),
    ...(typeof value.assetId === 'string' ? { assetId: value.assetId } : {}),
  }
}

const normalizeContent = (raw: unknown): LandingContentDocument => {
  if (!raw || typeof raw !== 'object') return emptyLegacyContent()
  const value = raw as Record<string, unknown>
  if (value.schemaVersion === 2 && Array.isArray(value.sections)) {
    const sections = value.sections.filter((section): section is LandingContentSection => Boolean(
      section
      && typeof section === 'object'
      && typeof (section as LandingContentSection).id === 'string'
      && typeof (section as LandingContentSection).type === 'string'
      && typeof (section as LandingContentSection).props === 'object',
    ))
    return {
      schemaVersion: 2,
      settings: value.settings && typeof value.settings === 'object'
        ? { ...(value.settings as Record<string, unknown>) }
        : {},
      content: value.content && typeof value.content === 'object'
        ? Object.fromEntries(Object.entries(value.content as Record<string, unknown>)
            .filter(([, section]) => section && typeof section === 'object')
            .map(([key, section]) => [key, landingSection(key, section as Record<string, unknown>)]))
        : {},
      sections: sections.map(section => ({ ...section, props: { ...section.props } })),
    }
  }

  if (value.schemaVersion !== 1 || !value.entries || typeof value.entries !== 'object') return emptyLegacyContent()
  const entries: Record<string, LandingContentEntry> = {}
  Object.entries(value.entries).forEach(([key, entry]) => {
    if (key.length > 400 || key === '__proto__') return
    const cleaned = cleanEntry(entry)
    if (cleaned) entries[key] = cleaned
  })
  const rolePoints = Array.isArray(value.rolePoints)
    ? value.rolePoints.map(points => Array.isArray(points)
        ? points
            .filter(point => point && typeof point.id === 'string' && typeof point.text === 'string')
            .map(point => ({ id: point.id, text: point.text }))
        : [])
    : []
  return { schemaVersion: 1, entries, rolePoints }
}

const parsePublishedContent = (page: PublishedCmsPageDto | null): LandingContentDocument => {
  if (!page) return emptyLegacyContent()
  if (page.document) return normalizeContent(page.document)
  if (!page.body) return emptyLegacyContent()
  try {
    return normalizeContent(JSON.parse(page.body))
  }
  catch {
    return emptyLegacyContent()
  }
}

const orderedSections = (document: LandingContentDocumentV2) => [...document.sections].sort((a, b) => a.order - b.order)

const entriesFromContent = (document: LandingContentDocument) => {
  if (!isRevisionContent(document)) return document.entries
  const entries: Record<string, LandingContentEntry> = semanticEntriesFromDocument(document)
  document.sections.forEach((section) => {
    const legacyEntries = section.props.legacyEntries
    if (!Array.isArray(legacyEntries)) return
    legacyEntries.forEach((item) => {
      if (!item || typeof item !== 'object' || typeof item.key !== 'string') return
      const cleaned = cleanEntry(item)
      if (cleaned) entries[item.key] = cleaned
    })
  })
  return entries
}

const rolePointsFromContent = (document: LandingContentDocument) => {
  if (!isRevisionContent(document)) return document.rolePoints
  const roles = document.sections.find(section => section.id === 'roles')?.props.items
  if (!Array.isArray(roles)) return []
  return roles.map((role) => {
    if (!role || typeof role !== 'object') return []
    const points = (role as { points?: unknown }).points
    if (!Array.isArray(points)) return []
    return points
      .filter((point: unknown): point is { id: string, text: string } => Boolean(
        point
        && typeof point === 'object'
        && typeof (point as { id?: unknown }).id === 'string'
        && typeof (point as { text?: unknown }).text === 'string',
      ))
      .map(point => ({ id: point.id, text: point.text }))
  })
}

const sectionNumberFromEntryKey = (key: string) => {
  const match = /section:nth-of-type\((\d+)\)/.exec(key)
  return match ? Number(match[1]) : 1
}

const entriesIntoRevision = (
  document: LandingContentDocumentV2,
  entries: Record<string, LandingContentEntry>,
) => {
  const semanticDocument = applySemanticLandingEntries(document, entries) as LandingContentDocumentV2
  const sections = orderedSections(semanticDocument).map(section => ({ ...section, props: { ...section.props } }))
  const grouped = new Map<number, Array<Record<string, unknown>>>()
  Object.entries(entries).forEach(([key, entry]) => {
    if (isSemanticLandingEntryKey(key)) return
    const number = sectionNumberFromEntryKey(key)
    if (!grouped.has(number)) grouped.set(number, [])
    grouped.get(number)!.push({ key, ...entry })
  })
  sections.forEach((section, index) => {
    section.props.legacyEntries = grouped.get(index + 1) ?? []
  })
  return { ...semanticDocument, sections }
}

export const useLandingEditor = () => {
  const route = useRoute()
  const requestUrl = useRequestURL()
  const auth = useAuth()
  const page = useState<CmsPageDto | null>('landing-cms-page', () => null)
  const publishedPage = useState<PublishedCmsPageDto | null>('landing-cms-published-page', () => null)
  const revision = useState<LandingPageRevisionDto | null>('landing-cms-revision', () => null)
  const content = useState<LandingContentDocument>('landing-cms-content', emptyLegacyContent)
  const ready = useState('landing-cms-ready', () => false)
  const loading = useState('landing-cms-loading', () => false)
  const saving = useState('landing-cms-saving', () => false)
  const publishing = useState('landing-cms-publishing', () => false)
  const error = useState<string | null>('landing-cms-error', () => null)
  const savedAt = useState<string | null>('landing-cms-saved-at', () => null)
  const dirtyKeys = useState<string[]>('landing-cms-dirty-keys', () => [])
  const publishedChecksum = useState<string | null>('landing-cms-published-checksum', () => null)
  const hasDraftChanges = useState('landing-cms-has-draft-changes', () => false)

  const { canManageLanding: canManage } = useProductAccess()
  const canPublish = canManage
  const canEdit = computed(() => canManage.value)
  const enabled = computed(() => canEdit.value && route.query.edit === '1')
  const pendingChanges = computed(() => dirtyKeys.value.length)

  const markChanged = (key: string) => {
    if (!dirtyKeys.value.includes(key)) dirtyKeys.value = [...dirtyKeys.value, key]
    hasDraftChanges.value = true
  }

  const markSaved = () => {
    savedAt.value = new Intl.DateTimeFormat('ru-RU', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(new Date())
  }

  const closeEditor = () => {
    if (!revision.value && !page.value) return
    page.value = null
    revision.value = null
    content.value = parsePublishedContent(publishedPage.value)
    dirtyKeys.value = []
    error.value = null
    savedAt.value = null
    publishedChecksum.value = null
    hasDraftChanges.value = false
    ready.value = false
  }

  const loadPublicContent = async () => {
    publishedPage.value = await getPublishedLandingPage(requestUrl.hostname).catch((requestError) => {
      if (requestError instanceof ApiError && requestError.status === 404) return null
      throw requestError
    })
    content.value = parsePublishedContent(publishedPage.value)
    revision.value = null
    dirtyKeys.value = []
    publishedChecksum.value = null
    hasDraftChanges.value = false
  }

  const acquireEditableRevision = async () => {
    if (!auth.accessToken.value) throw new Error('Сессия администратора недоступна.')
    page.value ??= await ensureAdminLandingPage(auth.accessToken.value)
    const editor = await getLandingEditor(auth.accessToken.value, page.value.id)
    if (editor.draftRevision) {
      if (['DRAFT', 'REJECTED'].includes(editor.draftRevision.status)) return editor.draftRevision
      throw new Error('Ревизия уже отправлена на проверку и недоступна для изменений.')
    }
    try {
      return await createLandingDraft(auth.accessToken.value, page.value.id)
    }
    catch (requestError) {
      const draftCreatedConcurrently = requestError instanceof ApiError
        && requestError.status === 409
        && requestError.code === 'PAGE_DRAFT_EXISTS'
      if (!draftCreatedConcurrently) throw requestError
      const refreshed = await getLandingEditor(auth.accessToken.value, page.value.id)
      if (!refreshed.draftRevision) throw requestError
      return refreshed.draftRevision
    }
  }

  const loadEditorContent = async () => {
    if (!auth.accessToken.value) throw new Error('Сессия администратора недоступна.')
    page.value = await ensureAdminLandingPage(auth.accessToken.value)
    const editor = await getLandingEditor(auth.accessToken.value, page.value.id)
    publishedChecksum.value = editor.publishedRevision?.checksum ?? null
    revision.value = editor.draftRevision
      ?? editor.publishedRevision
      ?? await createLandingDraft(auth.accessToken.value, page.value.id)
    content.value = normalizeContent(revision.value.document)
    dirtyKeys.value = []
    hasDraftChanges.value = Boolean(editor.draftRevision) && (
      publishedChecksum.value === null
      || revision.value.checksum !== publishedChecksum.value
    )
  }

  const bootstrap = async (force = false) => {
    if (loading.value || (ready.value && !force && Boolean(revision.value) === enabled.value)) return
    if (!enabled.value) closeEditor()
    const editorModeRequested = enabled.value
    loading.value = true
    error.value = null
    try {
      if (editorModeRequested) await loadEditorContent()
      else await loadPublicContent()
      ready.value = true
    }
    catch (requestError) {
      error.value = requestError instanceof Error ? requestError.message : 'Не удалось загрузить настройки лендинга.'
      ready.value = true
    }
    finally {
      loading.value = false
      if (editorModeRequested !== enabled.value) void bootstrap(true)
    }
  }

  const save = async () => {
    if (!auth.accessToken.value) {
      throw new Error('Сессия администратора недоступна. Обновите страницу и войдите снова.')
    }
    if (!canEdit.value) {
      throw new Error('Недостаточно прав для редактирования лендинга.')
    }
    saving.value = true
    error.value = null
    const desiredContent = JSON.parse(JSON.stringify(content.value)) as LandingContentDocument
    try {
      const quotes = isRevisionContent(desiredContent) && desiredContent.content?.hero?.quotes
      if (Array.isArray(quotes)) {
        for (const [index, quote] of quotes.entries()) {
          const message = quoteError(quote as LandingQuote)
          if (message) throw new Error('Слайд ' + (index + 1) + '. ' + message)
        }
      }
      if (!revision.value || !['DRAFT', 'REJECTED'].includes(revision.value.status)) {
        revision.value = await acquireEditableRevision()
      }
      try {
        revision.value = await saveLandingDraft(auth.accessToken.value, revision.value, desiredContent)
      }
      catch (requestError) {
        const revisionMissing = requestError instanceof ApiError
          && requestError.status === 404
          && requestError.code === 'PAGE_REVISION_NOT_FOUND'
        if (!revisionMissing) throw requestError

        revision.value = await acquireEditableRevision()
        revision.value = await saveLandingDraft(auth.accessToken.value, revision.value, desiredContent)
      }
      content.value = normalizeContent(revision.value.document)
      dirtyKeys.value = []
      hasDraftChanges.value = publishedChecksum.value === null
        || revision.value.checksum !== publishedChecksum.value
      markSaved()
      return revision.value
    }
    catch (requestError) {
      error.value = requestError instanceof Error ? requestError.message : 'Не удалось сохранить черновик лендинга.'
      throw requestError
    }
    finally {
      saving.value = false
    }
  }

  const publish = async () => {
    if (!auth.accessToken.value) {
      throw new Error('Сессия администратора недоступна. Обновите страницу и войдите снова.')
    }
    if (!canPublish.value) {
      throw new Error('Недостаточно прав для публикации лендинга.')
    }
    const changedCount = pendingChanges.value
    publishing.value = true
    error.value = null
    try {
      let current = revision.value
      if (!current || changedCount > 0 || ['DRAFT', 'REJECTED'].includes(current.status)) current = await save()
      if (current.status === 'DRAFT') current = await submitLandingRevision(auth.accessToken.value, current.id)
      if (current.status !== 'IN_REVIEW') {
        throw new Error(`Ревизия в статусе ${current.status} не может быть опубликована.`)
      }
      current = await publishLandingRevision(auth.accessToken.value, current.id)
      revision.value = current
      content.value = normalizeContent(current.document)
      publishedChecksum.value = current.checksum
      dirtyKeys.value = []
      hasDraftChanges.value = false
      markSaved()
      return { revision: current, changedCount }
    }
    catch (requestError) {
      error.value = requestError instanceof Error ? requestError.message : 'Не удалось опубликовать лендинг.'
      throw requestError
    }
    finally {
      publishing.value = false
    }
  }

  const setEntries = (entries: Record<string, LandingContentEntry>) => {
    if (isRevisionContent(content.value)) {
      content.value = entriesIntoRevision(content.value, entries)
      return
    }
    content.value = {
      ...content.value,
      entries: Object.fromEntries(Object.entries(entries).map(([key, entry]) => [key, { ...entry }])),
    }
  }

  const setRolePoints = (rolePoints: Array<Array<{ id: string, text: string }>>) => {
    if (!isRevisionContent(content.value)) {
      content.value = { ...content.value, rolePoints: rolePoints.map(points => points.map(point => ({ ...point }))) }
      return
    }
    const sections = content.value.sections.map((section) => {
      if (section.id !== 'roles') return section
      const existing = Array.isArray(section.props.items) ? section.props.items : []
      const items = rolePoints.map((points, index) => ({
        ...(existing[index] && typeof existing[index] === 'object' ? existing[index] : {}),
        id: (existing[index] && typeof existing[index] === 'object' && typeof existing[index].id === 'string')
          ? existing[index].id
          : `role-${index + 1}`,
        points: points.map(point => ({ ...point })),
      }))
      return { ...section, props: { ...section.props, items } }
    })
    content.value = { ...content.value, sections }
  }

  const setSlides = (slides: LandingSlides) => {
    if (!enabled.value || !isRevisionContent(content.value) || !content.value.content?.hero) return
    const hero = content.value.content.hero
    content.value.content.hero = {
      ...hero,
      sharedIcon: slides.sharedIcon,
      iconAssetId: slides.iconAssetId,
      quotes: slides.quotes.map(quote => ({ ...quote, href: quote.href?.trim() || null })),
    }
    error.value = null
    markChanged('content.hero.quotes')
  }

  const setContentItems = (section: 'features' | 'community', items: Array<Record<string, unknown>>) => {
    if (!isRevisionContent(content.value)) throw new Error('Редактирование плиток поддерживается только схемой лендинга v2.')
    const current = content.value.content?.[section]
    if (!current || typeof current !== 'object') throw new Error('Раздел лендинга недоступен для редактирования.')
    content.value = {
      ...content.value,
      content: {
        ...content.value.content,
        [section]: {
          ...current,
          items: items.map(item => JSON.parse(JSON.stringify(item)) as Record<string, unknown>),
        },
      },
    }
    markChanged(`content.${section}.items`)
  }

  const setItemEmoji = (imageEntryKey: string, emoji: string) => {
    if (!isRevisionContent(content.value)) throw new Error('Выбор эмодзи поддерживается только схемой лендинга v2.')
    const match = /^image:content\.(features|community|spiritual)\.items\.([a-z][a-z0-9-]{1,79})\.iconAssetId$/.exec(imageEntryKey)
    if (!match) throw new Error('Эта иконка не поддерживает выбор эмодзи.')
    const [, section, itemId] = match
    const current = content.value.content?.[section!]
    const items = current && typeof current === 'object' && Array.isArray(current.items) ? current.items : null
    if (!items) throw new Error('Раздел лендинга недоступен для редактирования.')
    content.value = {
      ...content.value,
      content: {
        ...content.value.content,
        [section!]: {
          ...current,
          items: items.map((item) => {
            if (!item || typeof item !== 'object' || item.id !== itemId) return item
            return { ...item, icon: emoji, iconAssetId: null }
          }),
        },
      },
    }
    markChanged(`content.${section}.items.${itemId}.icon`)
  }

  const setImageAsset = (entryKey: string, assetId: string) => {
    if (!isRevisionContent(content.value)) throw new Error('CMS asset поддерживается только схемой лендинга v2.')
    const semanticDocument = applySemanticLandingImage(content.value, entryKey, assetId)
    if (semanticDocument) {
      content.value = semanticDocument as LandingContentDocumentV2
      return
    }
    const ordered = orderedSections(content.value)
    const targetIndex = Math.max(0, sectionNumberFromEntryKey(entryKey) - 1)
    const targetId = ordered[targetIndex]?.id ?? 'hero-main'
    const sections = content.value.sections.map((section) => {
      if (section.id !== targetId) return section
      const legacyEntries = Array.isArray(section.props.legacyEntries)
        ? section.props.legacyEntries.filter(item => !item || typeof item !== 'object' || item.key !== entryKey)
        : []
      if (section.type === 'hero') {
        return {
          ...section,
          props: { ...section.props, backgroundAssetId: assetId, legacyEntries },
        }
      }
      return {
        ...section,
        props: { ...section.props, legacyEntries: [...legacyEntries, { key: entryKey, kind: 'image', assetId }] },
      }
    })
    content.value = { ...content.value, sections }
  }

  const heroBackgroundAssetId = computed(() => {
    if (!isRevisionContent(content.value)) return null
    const semanticAssetId = content.value.content?.hero?.backgroundAssetId
    if (typeof semanticAssetId === 'string') return semanticAssetId
    const assetId = content.value.sections.find(section => section.id === 'hero-main')?.props.backgroundAssetId
    return typeof assetId === 'string' ? assetId : null
  })

  const uploadImage = async (file: File) => {
    if (!auth.accessToken.value) throw new Error('Сессия администратора недоступна.')
    return await uploadLandingImage(auth.accessToken.value, file)
  }

  return {
    canManage,
    canPublish,
    canEdit,
    enabled,
    ready: readonly(ready),
    loading: readonly(loading),
    saving: readonly(saving),
    publishing: readonly(publishing),
    error: readonly(error),
    savedAt: readonly(savedAt),
    pendingChanges,
    hasDraftChanges: readonly(hasDraftChanges),
    revision: readonly(revision),
    document: readonly(content),
    entries: computed(() => entriesFromContent(content.value)),
    rolePoints: computed(() => rolePointsFromContent(content.value)),
    heroBackgroundAssetId,
    bootstrap,
    save,
    publish,
    setEntries,
    setRolePoints,
    setContentItems,
    setSlides,
    closeEditor,
    setItemEmoji,
    setImageAsset,
    uploadImage,
    getAssetPublicUrl: getCmsAssetPublicUrl,
    markChanged,
    markSaved,
  }
}
