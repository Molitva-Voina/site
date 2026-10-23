import { readdir, readFile, writeFile } from 'node:fs/promises'
import { basename, resolve } from 'node:path'

const directory = resolve(process.argv[2] || '/home/ilyaz/Проекты/MolitvaVoinaText/акафисты')
const output = resolve(directory, 'Акафисты.json')
const files = (await readdir(directory))
  .filter(name => name.endsWith('.json') && name !== basename(output))
  .sort((left, right) => left.localeCompare(right, 'ru'))

const candidates = []
const collect = (category, source) => {
  for (const prayer of category.prayers || []) {
    if (/^акафист(?:\s|$)/iu.test(String(prayer.name || category.name || '').trim())) {
      candidates.push({
        name: String(prayer.name || category.name).trim().slice(0, 200),
        body: String(prayer.body || '').trim(),
        bodyHtml: String(prayer.bodyHtml || '').trim(),
        source,
      })
    }
  }
  for (const child of category.categories || []) collect(child, source)
}

for (const filename of files) {
  const document = JSON.parse(await readFile(resolve(directory, filename), 'utf8'))
  for (const category of document.categories || []) collect(category, filename)
}

const normalize = value => value.toLocaleLowerCase('ru')
  .replace(/ё/g, 'е')
  .replace(/[«»„“”"'’.,:;()]/g, '')
  .replace(/\s+/g, ' ')
  .trim()
const unique = new Map()
for (const prayer of candidates) {
  if (!prayer.body || !prayer.bodyHtml) throw new Error(`Пустой или неформатированный акафист: ${prayer.name} (${prayer.source})`)
  const key = normalize(prayer.name)
  const existing = unique.get(key)
  if (!existing || prayer.body.length > existing.body.length) unique.set(key, prayer)
}

const prayers = [...unique.values()]
  .sort((left, right) => left.name.localeCompare(right.name, 'ru'))
  .map(({ source, ...prayer }, index) => ({ ...prayer, sortOrder: (index + 1) * 10 }))
const document = {
  schemaVersion: 1,
  kind: 'prayer-catalog',
  source: { files, note: 'Каждый акафист сохранён одной цельной записью.' },
  categories: [{
    name: 'Акафисты',
    slug: 'akafisty',
    description: 'Полные тексты акафистов для непрерывного чтения.',
    sortOrder: 10,
    prayers,
    categories: [],
  }],
  prayers: [],
}
await writeFile(output, `${JSON.stringify(document, null, 2)}\n`)
console.log(`Создан ${output}: ${prayers.length} цельных акафистов из ${files.length} JSON-файлов`)
