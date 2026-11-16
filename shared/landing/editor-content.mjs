const TEXT_FIELDS = new Set([
  'header.brand',
  'hero.title',
  'hero.subtitle',
  'about.title',
  'about.body',
  'features.title',
  'community.title',
  'community.body',
  'spiritual.title',
  'spiritual.body',
  'cta.title',
  'cta.body',
  'contacts.title',
  'contacts.body',
  'footer.brand',
  'footer.copyright',
])

const IMAGE_FIELDS = new Set([
  'header.logoAssetId',
  'hero.backgroundAssetId',
  'about.imageAssetId',
  'community.imageAssetId',
  'cta.backgroundAssetId',
])

const parseKey = (key) => {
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
    if (binding.kind === 'text' && entry.kind === 'text' && typeof entry.value === 'string') {
      section[binding.field] = entry.value
    } else if (binding.kind === 'image' && entry.kind === 'image' && typeof entry.assetId === 'string') {
      section[binding.field] = entry.assetId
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
