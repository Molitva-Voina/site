export interface PrayerJsonItem {
  name: string
  body: string
  bodyHtml: string
  sortOrder: number
}

export interface PrayerJsonCategory {
  name: string
  slug: string
  description: string
  sortOrder: number
  prayers: PrayerJsonItem[]
  categories: PrayerJsonCategory[]
}

export interface PrayerCatalogJson {
  kind: 'prayer-catalog'
  schemaVersion: 1
  categories: PrayerJsonCategory[]
  prayers: PrayerJsonItem[]
}

export interface MiracleJsonItem {
  title: string
  body: string
}

export interface MiraclesJson {
  kind: 'miracles'
  schemaVersion: 1
  items: MiracleJsonItem[]
}

const object = (value: unknown, field: string): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${field}: ожидается объект.`)
  return value as Record<string, unknown>
}

const string = (value: unknown, field: string, max: number, min = 1) => {
  if (typeof value !== 'string') throw new Error(`${field}: ожидается строка.`)
  const result = value.trim()
  if (result.length < min || result.length > max) throw new Error(`${field}: длина должна быть от ${min} до ${max} символов.`)
  return result
}

const integer = (value: unknown, fallback: number, field: string) => {
  if (value === undefined) return fallback
  if (!Number.isInteger(value) || Number(value) < 0) throw new Error(`${field}: ожидается неотрицательное целое число.`)
  return Number(value)
}

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character] || character))

const bodyHtml = (value: string) => value.split(/\n{2,}/)
  .map(paragraph => `<p>${escapeHtml(paragraph).replace(/\n/g, '<br>')}</p>`)
  .join('')

const withoutAccents = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '')

const akathistSectionTitle = (paragraph: string) => {
  const title = paragraph.replace(/\s+/g, ' ').trim()
  const normalized = withoutAccents(title).replace(/[.:;]+$/g, '').trim()
  if (/^(Кондак|Икос)\s+\d+$/iu.test(normalized)) return title.replace(/[.:;]+$/g, '').trim()
  if (/^Предначинательные молитвы$/iu.test(normalized)) return title
  if (/^(Тропарь|Величание)(?:\s*,?\s*глас\s+\d+)?$/iu.test(normalized)) return title
  if (/^Молитв[аы](?:\s+(?:\d+(?:-я)?|первая|вторая|третья|иная|заключительная))?$/iu.test(normalized)) return title
  return null
}

const uniquePrayerNames = (items: PrayerJsonItem[]) => {
  const counts = new Map<string, number>()
  return items.map((item) => {
    const key = withoutAccents(item.name).toLocaleLowerCase('ru')
    const count = (counts.get(key) || 0) + 1
    counts.set(key, count)
    if (count === 1) return item
    const suffix = ` (повторение${count > 2 ? ` ${count - 1}` : ''})`
    return { ...item, name: `${item.name.slice(0, 200 - suffix.length).trimEnd()}${suffix}` }
  })
}

const splitAkathist = (item: PrayerJsonItem) => {
  if (!/^акафист(?:\s|$)/iu.test(withoutAccents(item.name))) return null
  const paragraphs = item.body.split(/\n{2,}/).map(paragraph => paragraph.trim()).filter(Boolean)
  const result: PrayerJsonItem[] = []
  let currentName = ''
  let currentParagraphs: string[] = []
  const flush = () => {
    const body = currentParagraphs.join('\n\n').trim()
    if (!currentName || !body) return
    result.push({
      name: currentName.slice(0, 200),
      body,
      bodyHtml: bodyHtml(body),
      sortOrder: (result.length + 1) * 10,
    })
  }
  for (const paragraph of paragraphs) {
    const title = akathistSectionTitle(paragraph)
    if (title) {
      flush()
      currentName = title
      currentParagraphs = []
      continue
    }
    if (!currentName) currentName = 'Вступление'
    currentParagraphs.push(paragraph)
  }
  flush()
  return result.length >= 8 ? uniquePrayerNames(result) : null
}

const nestedAkathistSlug = (parentSlug: string, prayerIndex: number) => {
  const suffix = `-akafist-${prayerIndex + 1}`
  return `${parentSlug.slice(0, Math.max(1, 160 - suffix.length))}${suffix}`
}

const expandAkathists = (category: PrayerJsonCategory): PrayerJsonCategory => {
  const originalChildren = category.categories.map(expandAkathists)
  const split = category.prayers.map((prayer, index) => ({ prayer, index, items: splitAkathist(prayer) }))
  const onlyPrayer = split.length === 1 && split[0]?.items && originalChildren.length === 0
  if (onlyPrayer) return { ...category, prayers: split[0]!.items!, categories: originalChildren }

  const generatedChildren: PrayerJsonCategory[] = []
  const prayers: PrayerJsonItem[] = []
  for (const entry of split) {
    if (!entry.items) {
      prayers.push(entry.prayer)
      continue
    }
    generatedChildren.push({
      name: entry.prayer.name,
      slug: nestedAkathistSlug(category.slug, entry.index),
      description: `Части акафиста из группы «${category.name}».`,
      sortOrder: entry.prayer.sortOrder,
      prayers: entry.items,
      categories: [],
    })
  }
  return { ...category, prayers: uniquePrayerNames(prayers), categories: [...originalChildren, ...generatedChildren] }
}

const parsePrayer = (value: unknown, path: string, index: number): PrayerJsonItem => {
  const item = object(value, path)
  const body = string(item.body, `${path}.body`, 200000)
  return {
    name: string(item.name, `${path}.name`, 200),
    body,
    bodyHtml: item.bodyHtml === undefined ? bodyHtml(body) : string(item.bodyHtml, `${path}.bodyHtml`, 500000),
    sortOrder: integer(item.sortOrder, (index + 1) * 10, `${path}.sortOrder`),
  }
}

const parseCategory = (value: unknown, path: string, index: number, depth: number): PrayerJsonCategory => {
  if (depth > 8) throw new Error(`${path}: вложенность категорий не должна превышать 8 уровней.`)
  const category = object(value, path)
  const name = string(category.name, `${path}.name`, 150)
  const slug = string(category.slug, `${path}.slug`, 160)
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new Error(`${path}.slug: допустимы латинские буквы, цифры и дефисы.`)
  const prayers = category.prayers === undefined ? [] : category.prayers
  const categories = category.categories ?? category.children ?? []
  if (!Array.isArray(prayers)) throw new Error(`${path}.prayers: ожидается массив.`)
  if (!Array.isArray(categories)) throw new Error(`${path}.categories: ожидается массив.`)
  return {
    name,
    slug,
    description: category.description === undefined ? '' : string(category.description, `${path}.description`, 10000, 0),
    sortOrder: integer(category.sortOrder, (index + 1) * 10, `${path}.sortOrder`),
    prayers: prayers.map((item, prayerIndex) => parsePrayer(item, `${path}.prayers[${prayerIndex}]`, prayerIndex)),
    categories: categories.map((item, categoryIndex) => parseCategory(item, `${path}.categories[${categoryIndex}]`, categoryIndex, depth + 1)),
  }
}

export const parsePrayerCatalogJson = (source: string): PrayerCatalogJson => {
  let decoded: unknown
  try { decoded = JSON.parse(source) }
  catch { throw new Error('JSON содержит синтаксическую ошибку.') }
  const root = object(decoded, 'JSON')
  if (root.kind !== undefined && root.kind !== 'prayer-catalog') throw new Error('Этот JSON предназначен не для раздела молитв.')
  if (root.schemaVersion !== undefined && root.schemaVersion !== 1) throw new Error('Версия схемы JSON не поддерживается.')
  const categories = root.categories ?? []
  const prayers = root.prayers ?? root.items ?? []
  if (!Array.isArray(categories)) throw new Error('categories: ожидается массив.')
  if (!Array.isArray(prayers)) throw new Error('prayers: ожидается массив.')
  const result: PrayerCatalogJson = {
    kind: 'prayer-catalog',
    schemaVersion: 1,
    categories: categories.map((item, index) => parseCategory(item, `categories[${index}]`, index, 1)).map(expandAkathists),
    prayers: prayers.map((item, index) => parsePrayer(item, `prayers[${index}]`, index)),
  }
  const remainingRootPrayers: PrayerJsonItem[] = []
  for (const [index, prayer] of result.prayers.entries()) {
    const items = splitAkathist(prayer)
    if (!items) {
      remainingRootPrayers.push(prayer)
      continue
    }
    result.categories.push({
      name: prayer.name,
      slug: `imported-akafist-${index + 1}`,
      description: 'Акафист автоматически разделён на части при импорте.',
      sortOrder: prayer.sortOrder,
      prayers: items,
      categories: [],
    })
  }
  result.prayers = uniquePrayerNames(remainingRootPrayers)
  const categoryCount = (items: PrayerJsonCategory[]): number => items.reduce((sum, item) => sum + 1 + categoryCount(item.categories), 0)
  const prayerCount = (items: PrayerJsonCategory[]): number => items.reduce((sum, item) => sum + item.prayers.length + prayerCount(item.categories), 0)
  if (!categoryCount(result.categories) && !result.prayers.length) throw new Error('JSON не содержит категорий или молитв.')
  if (categoryCount(result.categories) > 500 || prayerCount(result.categories) + result.prayers.length > 2000) {
    throw new Error('JSON превышает лимит: не более 500 категорий и 2000 молитв.')
  }
  return result
}

export const parseMiraclesJson = (source: string): MiraclesJson => {
  let decoded: unknown
  try { decoded = JSON.parse(source) }
  catch { throw new Error('JSON содержит синтаксическую ошибку.') }
  const root = object(decoded, 'JSON')
  if (root.kind !== undefined && root.kind !== 'miracles') throw new Error('Этот JSON предназначен не для раздела чудотворений.')
  if (root.schemaVersion !== undefined && root.schemaVersion !== 1) throw new Error('Версия схемы JSON не поддерживается.')
  const rawItems = root.items ?? root.miracles
  if (!Array.isArray(rawItems) || !rawItems.length) throw new Error('JSON должен содержать непустой массив items.')
  if (rawItems.length > 200) throw new Error('За один раз можно импортировать не более 200 чудотворений.')
  return {
    kind: 'miracles',
    schemaVersion: 1,
    items: rawItems.map((value, index) => {
      const item = object(value, `items[${index}]`)
      return {
        title: string(item.title, `items[${index}].title`, 180, 5),
        body: string(item.body, `items[${index}].body`, 10000, 30),
      }
    }),
  }
}
