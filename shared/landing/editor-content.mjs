const TEXT_FIELDS = new Set([
  'header.brand',
  'hero.title',
  'hero.subtitle',
  'about.title',
  'about.eyebrow',
  'about.body',
  'about.bodySupplement',
  'about.quote',
  'about.reference',
  'features.eyebrow',
  'features.title',
  'features.subtitle',
  'broadcasts.eyebrow',
  'broadcasts.title',
  'broadcasts.subtitle',
  'broadcasts.emptyState',
  'miracles.eyebrow',
  'miracles.title',
  'miracles.subtitle',
  'miracles.emptyState',
  'community.eyebrow',
  'community.title',
  'community.body',
  'spiritual.eyebrow',
  'spiritual.title',
  'spiritual.body',
  'spiritual.supplement',
  'cta.title',
  'cta.reference',
  'cta.body',
  'contacts.eyebrow',
  'contacts.title',
  'contacts.body',
  'footer.brand',
  'footer.tagline',
  'footer.copyright',
])

const IMAGE_FIELDS = new Set([
  'header.logoAssetId',
  'hero.backgroundAssetId',
  'about.imageAssetId',
  'community.imageAssetId',
  'cta.backgroundAssetId',
])

const FEATURE_SECTIONS = new Set(['features', 'community', 'spiritual'])
const FEATURE_TEXT_FIELDS = new Set(['icon', 'title', 'body'])
const CONTACT_TEXT_FIELDS = new Set(['label', 'value', 'note'])

const parseKey = (key) => {
  const featureMatch = /^text:content\.([a-z]+)\.items\.([a-z][a-z0-9-]{1,79})\.([A-Za-z][A-Za-z0-9]*)$/.exec(key)
  if (featureMatch) {
    const [, section, itemId, field] = featureMatch
    const allowed = section === 'contacts' ? CONTACT_TEXT_FIELDS : FEATURE_TEXT_FIELDS
    if ((section !== 'contacts' && !FEATURE_SECTIONS.has(section)) || !allowed.has(field)) return null
    return { kind: 'text', section, field, itemId }
  }
  const featureImageMatch = /^image:content\.([a-z]+)\.items\.([a-z][a-z0-9-]{1,79})\.iconAssetId$/.exec(key)
  if (featureImageMatch) {
    const [, section, itemId] = featureImageMatch
    if (!FEATURE_SECTIONS.has(section)) return null
    return { kind: 'image', section, field: 'iconAssetId', itemId }
  }
  const match = /^(text|image):content\.([a-z]+)\.([A-Za-z][A-Za-z0-9]*)$/.exec(key)
  if (!match) return null
  const [, kind, section, field] = match
  const path = `${section}.${field}`
  if (kind === 'text' && !TEXT_FIELDS.has(path)) return null
  if (kind === 'image' && !IMAGE_FIELDS.has(path)) return null
  return { kind, section, field }
}

const clone = value => JSON.parse(JSON.stringify(value))

export const isSemanticLandingEntryKey = key => Boolean(parseKey(key))

export const semanticEntriesFromDocument = (document) => {
  if (document?.schemaVersion !== 2 || !document.content || typeof document.content !== 'object') return {}
  const entries = {}
  for (const path of TEXT_FIELDS) {
    const [section, field] = path.split('.')
    const value = document.content[section]?.[field]
    if (typeof value === 'string') entries[`text:content.${path}`] = { kind: 'text', value }
  }
  for (const path of IMAGE_FIELDS) {
    const [section, field] = path.split('.')
    const assetId = document.content[section]?.[field]
    if (typeof assetId === 'string') entries[`image:content.${path}`] = { kind: 'image', assetId }
  }
  for (const section of FEATURE_SECTIONS) {
    const items = document.content[section]?.items
    if (!Array.isArray(items)) continue
    for (const item of items) {
      if (!item || typeof item !== 'object' || typeof item.id !== 'string') continue
      for (const field of FEATURE_TEXT_FIELDS) {
        const value = item[field]
        if (typeof value === 'string') entries[`text:content.${section}.items.${item.id}.${field}`] = { kind: 'text', value }
      }
      if (typeof item.iconAssetId === 'string') {
        entries[`image:content.${section}.items.${item.id}.iconAssetId`] = { kind: 'image', assetId: item.iconAssetId }
      }
    }
  }
  const contacts = document.content.contacts?.items
  if (Array.isArray(contacts)) {
    for (const item of contacts) {
      if (!item || typeof item !== 'object' || typeof item.id !== 'string') continue
      for (const field of CONTACT_TEXT_FIELDS) {
        const value = item[field]
        if (typeof value === 'string') entries[`text:content.contacts.items.${item.id}.${field}`] = { kind: 'text', value }
      }
    }
  }
  return entries
}

export const applySemanticLandingEntries = (document, entries) => {
  if (document?.schemaVersion !== 2) return document
  const next = clone(document)
  for (const [key, entry] of Object.entries(entries)) {
    const binding = parseKey(key)
    if (!binding || !entry || typeof entry !== 'object') continue
    const section = next.content?.[binding.section]
    if (!section || typeof section !== 'object') continue
    const target = binding.itemId
      ? (Array.isArray(section.items) ? section.items.find(item => item && typeof item === 'object' && item.id === binding.itemId) : null)
      : section
    if (!target || typeof target !== 'object') continue
    if (binding.kind === 'text' && entry.kind === 'text' && typeof entry.value === 'string') {
      target[binding.field] = entry.value
    } else if (binding.kind === 'image' && entry.kind === 'image' && typeof entry.assetId === 'string') {
      target[binding.field] = entry.assetId
    }
  }
  return next
}

export const applySemanticLandingImage = (document, entryKey, assetId) => {
  const binding = parseKey(entryKey)
  if (!binding || binding.kind !== 'image') return null
  return applySemanticLandingEntries(document, {
    [entryKey]: { kind: 'image', assetId },
  })
}
