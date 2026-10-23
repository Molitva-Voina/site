import { execFile } from 'node:child_process'
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, resolve } from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const origin = 'https://xn----7sbahbba0chrecjllhdbcuymu3s.xn--p1ai'
const indexUrl = `${origin}/04_molebny/molebn/index.html`
const defaultOutput = '/home/ilyaz/Проекты/MolitvaVoinaText/молебны/Молебны.json'
const output = resolve(process.argv[2] || defaultOutput)
const cacheDirectory = resolve(dirname(output), '.source-cache')

const decodeHtml = value => String(value)
  .replace(/&#(\d+);?/g, (_, code) => String.fromCodePoint(Number(code)))
  .replace(/&#x([\da-f]+);?/gi, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)))
  .replace(/&(nbsp|amp|quot|apos|lt|gt);/gi, (_, name) => ({
    nbsp: ' ', amp: '&', quot: '"', apos: "'", lt: '<', gt: '>',
  })[name.toLowerCase()])

const textContent = value => decodeHtml(String(value)
  .replace(/<br\s*\/?>/gi, '\n')
  .replace(/<[^>]+>/g, ' '))
  .replace(/\s+/g, ' ')
  .trim()

const cleanInlineHtml = value => decodeHtml(String(value))
  .replace(/<!--[^]*?-->/g, '')
  .replace(/<\/?(?:font|span)[^>]*>/gi, '')
  .replace(/<strong\b[^>]*>/gi, '<strong>')
  .replace(/<em\b[^>]*>/gi, '<em>')
  .replace(/<br\s*\/?>/gi, '<br>')
  .replace(/<(?!\/?(?:strong|em|i|u|br)\b)[^>]+>/gi, '')
  .replace(/\s+/g, ' ')
  .trim()

const slug = value => value
  .toLowerCase()
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-zа-яё0-9]+/gi, '-')
  .replace(/^-+|-+$/g, '')
  .slice(0, 150)

async function download(url, destination) {
  await mkdir(dirname(destination), { recursive: true })
  await execFileAsync('curl', [
    '-4', '--fail', '--silent', '--show-error', '--location',
    '--retry', '7', '--retry-all-errors', '--retry-delay', '2',
    '--connect-timeout', '20', '--max-time', '120',
    '--user-agent', 'MolitvaVoinaContentImporter/1.0 (+https://molitvavoina.ru)',
    url, '--output', destination,
  ], { timeout: 900_000, maxBuffer: 1024 * 1024 })
}

function parseIndex(html) {
  const main = html.match(/<main\b[^>]*>([^]*?)<\/main>/i)?.[1] || html
  const tokens = main.match(/<(?:p\b[^>]*class=["'][^"']*(?:title_links|alfavit)[^"']*["'][^>]*|h3\b[^>]*)>[^]*?<\/(?:p|h3)>|<a\b[^>]*href=["'][^"']+["'][^>]*>[^]*?<\/a>/gi) || []
  const sections = []
  let section = null
  for (const token of tokens) {
    const heading = token.match(/^<(p|h3)\b/i)
    if (heading) {
      const name = textContent(token)
      if (name.length > 2 && !/^[А-ЯЁ]$/u.test(name)) {
        section = { name, entries: [] }
        sections.push(section)
      }
      continue
    }
    const href = token.match(/\bhref=["']([^"']+)["']/i)?.[1]
    const name = textContent(token)
    if (!section || !href || !name || /^(?:javascript:|#)/i.test(href)) continue
    section.entries.push({ name, url: new URL(href, indexUrl).href })
  }
  return sections.filter(item => item.entries.length)
}

function parsePrayer(html, fallbackName) {
  const main = html.match(/<main\b[^>]*>([^]*?)<\/main>/i)?.[1] || html
  const title = textContent(main.match(/<h1\b[^>]*>([^]*?)<\/h1>/i)?.[1] || fallbackName)
  const afterNavigation = main.split(/<div\b[^>]*class=["'][^"']*knopki[^"']*["'][^>]*>[^]*?<\/div>/i).at(-1)
  const bodySource = afterNavigation.split(/<script\b[^>]*src=["'][^"']*script4\.js/i)[0]
  const blocks = []
  const blockPattern = /<(h[2-5]|p)\b[^>]*>([^]*?)(?=<(?:h[2-5]|p|div|script)\b|<\/main>|$)/gi
  for (const match of bodySource.matchAll(blockPattern)) {
    const tag = match[1].toLowerCase()
    const content = cleanInlineHtml(match[2])
    const plain = textContent(content)
    if (!plain || /^(?:Шрифт|В оглавление)$/i.test(plain)) continue
    blocks.push({ tag: tag === 'p' ? 'p' : 'h3', html: content, text: plain })
  }
  const body = blocks.map(block => block.text).join('\n\n').trim()
  const bodyHtml = blocks.map(block => `<${block.tag}>${block.html}</${block.tag}>`).join('')
  if (!title || body.length < 100) throw new Error(`Не удалось извлечь текст «${fallbackName}»`)
  if (body.length > 200_000 || bodyHtml.length > 500_000) throw new Error(`Текст «${title}» превышает лимит импорта`)
  return { name: title.slice(0, 200), body, bodyHtml }
}

await mkdir(cacheDirectory, { recursive: true })
const indexPath = resolve(cacheDirectory, 'index.html')
await download(indexUrl, indexPath)
const sections = parseIndex(await readFile(indexPath, 'utf8'))
const entries = sections.flatMap(section => section.entries.map((entry) => {
  entry.section = section
  return entry
}))
if (!entries.length) throw new Error('В оглавлении не найдены молебны')

const failures = []
const curlArguments = [
  '-4', '--fail', '--silent', '--show-error', '--location', '--parallel', '--parallel-max', '12',
  '--retry', '7', '--retry-all-errors', '--retry-delay', '2', '--connect-timeout', '20', '--max-time', '120',
  '--user-agent', 'MolitvaVoinaContentImporter/1.0 (+https://molitvavoina.ru)',
]
const missingEntries = []
for (const [index, entry] of entries.entries()) {
  entry.destination = resolve(cacheDirectory, `${String(index + 1).padStart(3, '0')}-${basename(new URL(entry.url).pathname)}`)
  const cached = await stat(entry.destination).catch(() => null)
  if (!cached?.size) missingEntries.push(entry)
}
for (const entry of missingEntries) curlArguments.push('--url', entry.url, '--output', entry.destination)
if (missingEntries.length) await execFileAsync('curl', curlArguments, { timeout: 1_800_000, maxBuffer: 4 * 1024 * 1024 })
for (const entry of entries) {
  try { entry.prayer = parsePrayer(await readFile(entry.destination, 'utf8'), entry.name) }
  catch (error) { failures.push({ name: entry.name, url: entry.url, error: error instanceof Error ? error.message : String(error) }) }
}
if (failures.length) {
  await writeFile(resolve(dirname(output), 'Ошибки-загрузки.json'), `${JSON.stringify(failures, null, 2)}\n`)
  throw new Error(`Не загружено страниц: ${failures.length}. Повторите запуск; список сохранён рядом с результатом.`)
}

const categories = sections.map((section, sectionIndex) => ({
  name: section.name,
  slug: slug(section.name),
  description: `Источник: ${indexUrl}`,
  sortOrder: (sectionIndex + 1) * 10,
  prayers: section.entries.map((entry, prayerIndex) => ({ ...entry.prayer, sortOrder: (prayerIndex + 1) * 10 })),
  categories: [],
}))
const document = {
  schemaVersion: 1,
  kind: 'prayer-catalog',
  source: { url: indexUrl, title: 'Молебны и последования из книги молебных пений' },
  categories: [{
    name: 'Молебны',
    slug: 'molebny',
    description: 'Молебны и последования для богослужебного и домашнего чтения.',
    sortOrder: 20,
    prayers: [],
    categories,
  }],
  prayers: [],
}
await mkdir(dirname(output), { recursive: true })
await writeFile(output, `${JSON.stringify(document, null, 2)}\n`)
await rm(resolve(dirname(output), 'Ошибки-загрузки.json'), { force: true })
await rm(cacheDirectory, { recursive: true, force: true })
console.log(`Создан ${output}: ${entries.length} текстов, ${sections.length} подразделов`)
