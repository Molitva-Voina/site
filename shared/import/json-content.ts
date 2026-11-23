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
    categories: categories.map((item, index) => parseCategory(item, `categories[${index}]`, index, 1)),
    prayers: prayers.map((item, index) => parsePrayer(item, `prayers[${index}]`, index)),
  }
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
  if (rawItems.length > 500) throw new Error('За один раз можно импортировать не более 500 чудотворений.')
  return {
    kind: 'miracles',
    schemaVersion: 1,
    items: rawItems.map((value, index) => {
      const item = object(value, `items[${index}]`)
      return {
        title: string(item.title, `items[${index}].title`, 180, 5),
        body: string(item.body, `items[${index}].body`, 50000, 30),
      }
    }),
  }
}
