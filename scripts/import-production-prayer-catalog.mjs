import { readFile } from 'node:fs/promises'

const apiBase = String(process.env.MOLITVA_API_BASE || 'https://api.molitvavoina.ru').replace(/\/$/, '')
const email = process.env.MOLITVA_ADMIN_EMAIL
const password = process.env.MOLITVA_ADMIN_PASSWORD
const library = process.env.MOLITVA_TEXT_LIBRARY || '/home/ilyaz/Проекты/MolitvaVoinaText'
if (!email || !password) throw new Error('Задайте MOLITVA_ADMIN_EMAIL и MOLITVA_ADMIN_PASSWORD')

const tagIds = String(process.env.MOLITVA_TAG_IDS || '').split(',').map(value => Number(value.trim()))
if (tagIds.length > 5 || new Set(tagIds).size !== tagIds.length
  || tagIds.some(id => !Number.isInteger(id) || id < 1 || id > 2147483647)) {
  throw new Error('В MOLITVA_TAG_IDS укажите через запятую от одного до пяти разных ID тегов из справочника')
}

const request = async (path, options = {}) => {
  let response
  for (let attempt = 1; attempt <= 6; attempt += 1) {
    try {
      response = await fetch(`${apiBase}${path}`, {
        ...options,
        headers: {
          accept: 'application/json',
          origin: 'https://molitvavoina.ru',
          ...(options.body ? { 'content-type': 'application/json' } : {}),
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...options.headers,
        },
        signal: AbortSignal.timeout(120_000),
      })
      break
    }
    catch (error) {
      const code = error?.cause?.code
      if (attempt === 6 || !['ENOTFOUND', 'EAI_AGAIN', 'UND_ERR_CONNECT_TIMEOUT'].includes(code)) throw error
      await new Promise(resolve => setTimeout(resolve, attempt * 1500))
    }
  }
  if (response.status === 204) return null
  const body = await response.json().catch(() => null)
  if (!response.ok) throw new Error(`${options.method || 'GET'} ${path}: ${response.status} ${body?.error?.message || response.statusText}`)
  return body
}

let token = null
const login = await request('/api/v1/auth/login', {
  method: 'POST',
  body: JSON.stringify({ email, password, clientType: 'web', deviceName: 'Catalog importer' }),
})
token = login.data.accessToken

const listAll = async (path, query = {}) => {
  const items = []
  let page = 1
  let pages = 1
  do {
    const pageLimit = path.includes('prayer-categories') ? '100' : '5'
    const search = new URLSearchParams({ ...query, page: String(page), limit: pageLimit })
    let response = null
    for (let attempt = 1; attempt <= 4 && !response?.data; attempt += 1) {
      response = await request(`${path}?${search}`)
      if (!response?.data && attempt < 4) await new Promise(resolve => setTimeout(resolve, attempt * 1000))
    }
    if (!response?.data) throw new Error(`GET ${path}: сервер вернул пустой ответ`)
    items.push(...response.data)
    pages = Number(response.meta?.totalPages || 1)
    page += 1
  } while (page <= pages)
  return items
}

const transition = (resource, id, action, comment) => request(`/api/v1/admin/${resource}/${id}/workflow`, {
  method: 'POST',
  body: JSON.stringify({ action, ...(comment ? { comment } : {}) }),
}).then(response => response.data)

const toDraft = async (resource, item) => {
  if (item.status === 'DRAFT') return item
  if (item.status === 'IN_REVIEW') item = await transition(resource, item.id, 'reject', 'Очистка прежних тестовых данных')
  if (item.status === 'PUBLISHED') item = await transition(resource, item.id, 'archive')
  if (item.status === 'ARCHIVED' || item.status === 'REJECTED') item = await transition(resource, item.id, 'restore')
  return item
}

let categories = await listAll('/api/v1/admin/prayer-categories', { sort: 'sortOrder', order: 'asc' })
const cleanupNames = new Set(['тест', 'акафист святому мученику иоанну воину'])
for (const category of categories.filter(item => cleanupNames.has(item.name.trim().toLocaleLowerCase('ru')))) {
  const prayers = await listAll('/api/v1/admin/prayers', { categoryId: category.id, sort: 'sortOrder', order: 'asc' })
  for (const prayer of prayers) {
    await toDraft('prayers', prayer)
    await request(`/api/v1/admin/prayers/${prayer.id}`, { method: 'DELETE' })
  }
  await toDraft('prayer-categories', category)
  await request(`/api/v1/admin/prayer-categories/${category.id}`, { method: 'DELETE' })
  console.log(`Удалена прежняя группа «${category.name}» (${prayers.length} записей)`)
}
categories = await listAll('/api/v1/admin/prayer-categories', { sort: 'sortOrder', order: 'asc' })
const publishedCatalog = await request('/api/v1/prayer-categories')
const publishedPrayerCounts = new Map(publishedCatalog.data.map(item => [item.id, Number(item.prayersCount || 0)]))

const slugify = value => value.toLocaleLowerCase('ru')
  .replace(/ё/g, 'e')
  .replace(/[а-я]/g, letter => ({ а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya' })[letter])
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '')
  .slice(0, 145) || 'group'
const reservedSlugs = new Set(categories.map(item => item.slug))
const uniqueSlug = value => {
  const base = slugify(value)
  let result = base
  let suffix = 2
  while (reservedSlugs.has(result)) result = `${base.slice(0, 154 - String(suffix).length)}-${suffix++}`
  reservedSlugs.add(result)
  return result
}

const ensurePublishedCategory = async (category) => {
  if (category.status === 'PUBLISHED') return category
  if (category.status === 'IN_REVIEW') return await transition('prayer-categories', category.id, 'publish')
  if (category.status === 'ARCHIVED' || category.status === 'REJECTED') category = await transition('prayer-categories', category.id, 'restore')
  category = await transition('prayer-categories', category.id, 'submit')
  return await transition('prayer-categories', category.id, 'publish')
}

const ensureCategory = async (input, parentId = null) => {
  const normalized = input.name.trim().toLocaleLowerCase('ru')
  let category = categories.find(item => item.parentId === parentId && item.name.trim().toLocaleLowerCase('ru') === normalized)
  if (!category) {
    const createCategory = () => request('/api/v1/admin/prayer-categories', {
      method: 'POST',
      body: JSON.stringify({
        parentId,
        name: input.name.trim(),
        slug: uniqueSlug(input.slug || input.name),
        description: input.description || undefined,
        sortOrder: Number(input.sortOrder || 0),
      }),
    })
    try { category = (await createCategory()).data }
    catch (error) {
      if (!/\b409\b/.test(error.message)) throw error
      categories = await listAll('/api/v1/admin/prayer-categories', { sort: 'sortOrder', order: 'asc' })
      for (const existing of categories) reservedSlugs.add(existing.slug)
      category = categories.find(item => item.parentId === parentId && item.name.trim().toLocaleLowerCase('ru') === normalized)
      if (!category) category = (await createCategory()).data
    }
    if (!categories.some(item => item.id === category.id)) categories.push(category)
  }
  const published = await ensurePublishedCategory(category)
  Object.assign(category, published)
  return category
}

const publishPrayers = async categoryId => {
  let prayers = await listAll('/api/v1/admin/prayers', { categoryId, sort: 'sortOrder', order: 'asc' })
  for (const action of ['restore', 'submit', 'publish']) {
    const statuses = action === 'restore' ? new Set(['ARCHIVED', 'REJECTED']) : action === 'submit' ? new Set(['DRAFT']) : new Set(['IN_REVIEW'])
    const ids = prayers.filter(item => statuses.has(item.status)).map(item => item.id)
    for (let offset = 0; offset < ids.length; offset += 25) {
      await request('/api/v1/admin/prayers/workflow', {
        method: 'POST',
        body: JSON.stringify({ ids: ids.slice(offset, offset + 25), action }),
      })
    }
    if (ids.length) prayers = await listAll('/api/v1/admin/prayers', { categoryId, sort: 'sortOrder', order: 'asc' })
  }
}

const importItems = async (category, items, sourceFilename) => {
  const managedSnapshot = sourceFilename === 'Акафисты.json' || sourceFilename === 'Молебны.json'
  if (managedSnapshot && items.length && publishedPrayerCounts.get(category.id) === items.length) {
    console.log(`«${category.name}»: уже опубликовано ${items.length}`)
    return
  }
  const current = await listAll('/api/v1/admin/prayers', { categoryId: category.id, sort: 'sortOrder', order: 'asc' })
  const names = new Set(current.map(item => item.name.trim().toLocaleLowerCase('ru')))
  const pending = items.filter((item) => {
    const key = item.name.trim().toLocaleLowerCase('ru')
    if (names.has(key)) return false
    names.add(key)
    return true
  })
  let batch = []
  let size = 0
  const flush = async () => {
    if (!batch.length) return
    await request('/api/v1/admin/prayers/import', {
      method: 'POST',
      body: JSON.stringify({ categoryId: category.id, sourceFilename, tagIds, items: batch }),
    })
    batch = []
    size = 0
  }
  for (const item of pending) {
    const normalized = {
      name: String(item.name).trim().slice(0, 200),
      body: String(item.body).trim(),
      bodyHtml: String(item.bodyHtml || '').trim() || `<p>${String(item.body).trim().replace(/[&<>]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[char]).replace(/\n\n+/g, '</p><p>').replace(/\n/g, '<br>')}</p>`,
      sortOrder: Number(item.sortOrder || 0),
    }
    const itemSize = normalized.name.length + normalized.body.length + normalized.bodyHtml.length
    if (batch.length >= 190 || size + itemSize > 1_800_000) await flush()
    batch.push(normalized)
    size += itemSize
  }
  await flush()
  await publishPrayers(category.id)
  publishedPrayerCounts.set(category.id, current.length + pending.length)
  console.log(`«${category.name}»: добавлено ${pending.length}, всего ${current.length + pending.length}`)
}

const importCategoryTree = async (items, parentId, sourceFilename) => {
  for (const item of items || []) {
    const category = await ensureCategory(item, parentId)
    await importItems(category, item.prayers || [], sourceFilename)
    await importCategoryTree(item.categories || [], category.id, sourceFilename)
  }
}

const readJson = async path => JSON.parse(await readFile(path, 'utf8'))
const akathists = await readJson(`${library}/акафисты/Акафисты.json`)
await importCategoryTree(akathists.categories, null, 'Акафисты.json')

const molebny = await readJson(`${library}/молебны/Молебны.json`)
await importCategoryTree(molebny.categories, null, 'Молебны.json')

const generalPrayers = await readJson(`${library}/акафисты/Молитва воина ред.13.json`)
await importCategoryTree(generalPrayers.categories, null, 'Молитва воина ред.13.json')

const everyday = await ensureCategory({ name: 'На разные случаи жизни', slug: 'na-raznye-sluchai-zhizni', sortOrder: 30 }, null)
for (const filename of [
  'kanon-za-boljashhego_15864.json',
  'molitvennoe-pravilo-prepodobnogo-amvrosiya-optinskogo-chitaemoe-vo-vremya-iskushenij_240.json',
]) {
  const document = await readJson(`${library}/акафисты/${filename}`)
  const items = document.categories.flatMap(category => category.prayers || [])
  await importItems(everyday, items, filename)
}

const victory = await readJson(`${library}/акафисты/posledovanie-blagodarstvennago-i-molebnago-peniya-ko-gospodu-bogu-pevaemago-v-den-pobedy-v-velikoj-otechestvennoj-vojne_4785.json`)
const molebnyRoot = categories.find(item => item.parentId === null && item.name === 'Молебны')
await importItems(molebnyRoot, victory.categories.flatMap(category => category.prayers || []), 'molebnoe-penie-ko-dnyu-pobedy.json')

console.log('Каталог молитв успешно синхронизирован и опубликован.')
