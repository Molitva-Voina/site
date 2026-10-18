import { readdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const directory = resolve(process.argv[2] || '')
if (!process.argv[2]) throw new Error('Укажите папку с JSON-файлами акафистов.')

const escapeHtml = value => value.replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character] || character))

const plainBodyHtml = body => body.split(/\n{2,}/)
  .map(paragraph => `<p>${escapeHtml(paragraph).replace(/\n/g, '<br>')}</p>`)
  .join('')

const normalized = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const isAkathist = value => /^акафист(?:\s|$)/iu.test(normalized(String(value || '')).trim())

let mergedAkathists = 0
let mergedParts = 0
let totalCategories = 0
let totalPrayers = 0
let totalAkathists = 0

const mergeCategory = category => {
  if (isAkathist(category.name) && Array.isArray(category.prayers) && category.prayers.length > 1) {
    const parts = category.prayers.filter(part => part?.name && part?.body)
    if (parts.length !== category.prayers.length) {
      throw new Error(`В группе «${category.name}» найдена пустая часть.`)
    }
    category.prayers = [{
      name: String(category.name).trim().slice(0, 200),
      body: parts.map(part => `${String(part.name).trim()}\n\n${String(part.body).trim()}`).join('\n\n'),
      bodyHtml: parts.map((part) => {
        const title = `<h2>${escapeHtml(String(part.name).trim())}</h2>`
        return `${title}${part.bodyHtml || plainBodyHtml(String(part.body).trim())}`
      }).join(''),
      sortOrder: Number.isInteger(parts[0]?.sortOrder) ? parts[0].sortOrder : 10,
    }]
    mergedAkathists += 1
    mergedParts += parts.length
  }
  for (const child of category.categories || []) mergeCategory(child)
}

const validateCategory = (category, path) => {
  totalCategories += 1
  if (!Array.isArray(category.prayers) || !Array.isArray(category.categories)) {
    throw new Error(`${path}: prayers и categories должны быть массивами.`)
  }
  if (isAkathist(category.name)) {
    totalAkathists += 1
    if (category.prayers.length !== 1) {
      throw new Error(`${path}: акафист должен содержать одну цельную запись.`)
    }
  }
  for (const [index, prayer] of category.prayers.entries()) {
    totalPrayers += 1
    if (!String(prayer?.name || '').trim() || !String(prayer?.body || '').trim()) {
      throw new Error(`${path}.prayers[${index}]: название и текст обязательны.`)
    }
    if (isAkathist(category.name) && !String(prayer.bodyHtml || '').trim()) {
      throw new Error(`${path}.prayers[${index}]: у акафиста отсутствует форматированный текст.`)
    }
  }
  category.categories.forEach((child, index) => validateCategory(child, `${path}.categories[${index}]`))
}

const filenames = (await readdir(directory)).filter(filename => filename.endsWith('.json')).sort()
for (const filename of filenames) {
  const path = resolve(directory, filename)
  const document = JSON.parse(await readFile(path, 'utf8'))
  for (const category of document.categories || []) mergeCategory(category)
  for (const [index, category] of (document.categories || []).entries()) {
    validateCategory(category, `${filename}.categories[${index}]`)
  }
  totalPrayers += (document.prayers || []).length
  await writeFile(path, `${JSON.stringify(document, null, 2)}\n`, 'utf8')
}

console.log(JSON.stringify({
  files: filenames.length,
  totalCategories,
  totalPrayers,
  totalAkathists,
  mergedAkathists,
  mergedParts,
}, null, 2))
