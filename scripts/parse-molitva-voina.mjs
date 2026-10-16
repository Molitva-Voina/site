import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import JSZip from 'jszip'

const source = process.argv[2]
if (!source) {
  console.error('Usage: node scripts/parse-molitva-voina.mjs /path/to/source.docx')
  process.exit(1)
}

const decodeXml = value => value
  .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)))
  .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  .replace(/&apos;/g, "'").replace(/&amp;/g, '&')

const zip = await JSZip.loadAsync(readFileSync(source), { checkCRC32: true })
const xml = await zip.file('word/document.xml')?.async('string')
if (!xml) throw new Error('DOCX does not contain word/document.xml')
const paragraphs = []
for (const match of xml.matchAll(/<w:p(?=[ >])([\s\S]*?)<\/w:p>/g)) {
  const fragment = match[1]
  const text = [...fragment.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)]
    .map(item => decodeXml(item[1])).join('').replace(/\s+/g, ' ').trim()
  if (!text) continue
  const style = fragment.match(/<w:pStyle[^>]*w:val="([^"]+)"/)?.[1] || null
  paragraphs.push({ number: paragraphs.length + 1, style, text })
}

const transliteration = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y',
  к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f',
  х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
}
const slugify = value => value.toLocaleLowerCase('ru').split('').map(char => transliteration[char] ?? char).join('')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 150)
const escapeHtml = value => value.replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]))

const sectionPattern = /^Приложение\s+([АБВГД])\.\s*(.+)$/u
const itemPattern = /^([АБВГД])(\d+)\.\s*(.+)$/u
const subgroupNames = new Set([
  'Псалмы, читаемые в смертельной опасности и перед боем',
  'Во время бедствия и при нападении врагов',
  'Молитвы о даровании мужества',
  'Молитвы о даровании победы на море',
  'Молитвы о сохранении жизни на поле брани',
  'Молитвы о раненых',
  'Молитвы об избавлении от плена',
  'Молитвы о воинах, без вести пропавших',
  'Молитвы об успехе в ратном деле',
  'Молитвы о мире',
])

const categories = []
let section = null
let subgroup = null
let prayer = null
let insideAppendix = false
const flushPrayer = () => {
  if (!prayer) return
  const body = prayer.paragraphs.join('\n\n').trim()
  if (body) {
    const target = subgroup || section
    target.prayers.push({
      name: prayer.name,
      body,
      bodyHtml: prayer.paragraphs.map(text => `<p>${escapeHtml(text)}</p>`).join(''),
      sortOrder: (target.prayers.length + 1) * 10,
    })
  }
  prayer = null
}

for (const paragraph of paragraphs) {
  if (paragraph.text === 'ПРИЛОЖЕНИЕ') {
    insideAppendix = true
    continue
  }
  if (!insideAppendix) continue
  if (/^Приложение\s+[ЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЭЮЯ]\./u.test(paragraph.text)) {
    flushPrayer()
    break
  }
  const sectionMatch = paragraph.text.match(sectionPattern)
  if (sectionMatch) {
    flushPrayer()
    const letter = sectionMatch[1]
    if (!'АБВГД'.includes(letter)) continue
    section = {
      name: sectionMatch[2].trim(),
      slug: `prilozhenie-${slugify(letter)}-${slugify(sectionMatch[2])}`,
      description: `Материалы приложения ${letter} из документа «${basename(source)}».`,
      sortOrder: (categories.length + 1) * 10,
      prayers: [],
      categories: [],
      letter,
    }
    categories.push(section)
    subgroup = null
    continue
  }
  if (!section) continue
  if (subgroupNames.has(paragraph.text)) {
    flushPrayer()
    subgroup = {
      name: paragraph.text,
      slug: slugify(`${section.letter}-${paragraph.text}`),
      description: '',
      sortOrder: (section.categories.length + 1) * 10,
      prayers: [],
      categories: [],
    }
    section.categories.push(subgroup)
    continue
  }
  const itemMatch = paragraph.text.match(itemPattern)
  if (itemMatch && itemMatch[1] === section.letter) {
    flushPrayer()
    prayer = { name: itemMatch[3].trim(), paragraphs: [] }
    continue
  }
  if (prayer) prayer.paragraphs.push(paragraph.text)
}
flushPrayer()

for (const category of categories) delete category.letter
const prayerCatalog = {
  schemaVersion: 1,
  kind: 'prayer-catalog',
  source: { filename: basename(source), section: 'Приложения А–Д' },
  categories,
  prayers: [],
}

const miracleDefinitions = [
  ['Невская битва и молитва князя Александра Невского', [347]],
  ['Молитвы преподобного Сергия перед Куликовской битвой', [348]],
  ['Спасение Москвы от войск Тамерлана', [352]],
  ['Освобождение Тихвинского монастыря', [353]],
  ['Смоленская икона перед Бородинским сражением', [354]],
  ['Казанская икона Божией Матери в Сталинградской битве', [355]],
  ['Чудесное спасение жителей деревни Рожковка', [356]],
  ['Осада Троице-Сергиевой лавры', [357, 358]],
  ['Молитва друга во время чеченской войны', [359]],
  ['Современные свидетельства воинов СВО', [360]],
  ['Помощь Божия при обороне крепости Кинбурн', [364]],
  ['Молитва Суворова в сражении при Треббии', [366]],
  ['Молитвенная подготовка к штурму Измаила', [367]],
  ['Молитва адмирала Нахимова перед Синопским сражением', [369]],
  ['Два подразделения и сила молитвы командира', [375]],
  ['Материнская молитва об архимандрите Кирилле', [387]],
  ['Материнская молитва о Николае Тихонове', [388]],
  ['Помощь погибшего сына своей матери', [389]],
  ['Спасение воина-афганца Виктора Чередниченко', [390, 391]],
  ['Спасение раненого бойца в Курской области', [393]],
  ['Чудесное возвращение к жизни Дьулустана Иванова', [394, 395]],
  ['Спасение Василия Чичагова при переправе через Днепр', [401]],
  ['Спасение Олега Киселёва под Ленинградом', [402]],
  ['Молитвенные свидетельства танкистов', [403]],
  ['Явление Божией Матери при осаде Почаевской лавры', [407]],
  ['Выход Иоанна Букоткина из окружения', [408]],
  ['Помощь святителя Николая разведчице', [409]],
  ['Помощь Богородицы группе архимандрита Алипия', [410]],
  ['Спасение группы священника Димитрия Василенкова', [411]],
  ['Нательный крест спас пленного красноармейца', [415]],
  ['Спасение 125 греческих юношей на острове Парос', [416]],
  ['Успешная операция по молитве фронтового врача', [420]],
  ['Исцеление семьи по молитве святителю Луке Крымскому', [422]],
]
const byNumber = new Map(paragraphs.map(paragraph => [paragraph.number, paragraph.text]))
const miracles = {
  schemaVersion: 1,
  kind: 'miracles',
  source: { filename: basename(source), section: 'Глава 3. Свидетельства о чудотворениях по молитвам во время войны' },
  items: miracleDefinitions.map(([title, numbers]) => ({
    title,
    body: numbers.map(number => byNumber.get(number)).filter(Boolean).join('\n\n'),
  })).filter(item => item.body.length >= 30),
}

const here = dirname(fileURLToPath(import.meta.url))
const prayerOutput = resolve(here, '../../content/data/molitva-voina-prayers.json')
const miracleOutput = resolve(here, '../../community/data/molitva-voina-miracles.json')
mkdirSync(dirname(prayerOutput), { recursive: true })
mkdirSync(dirname(miracleOutput), { recursive: true })
writeFileSync(prayerOutput, `${JSON.stringify(prayerCatalog, null, 2)}\n`)
writeFileSync(miracleOutput, `${JSON.stringify(miracles, null, 2)}\n`)

const countPrayers = items => items.reduce((sum, item) => sum + item.prayers.length + countPrayers(item.categories), 0)
console.log(`Created ${prayerOutput}: ${countPrayers(categories)} prayers, ${categories.length} root categories`)
console.log(`Created ${miracleOutput}: ${miracles.items.length} miracles`)
