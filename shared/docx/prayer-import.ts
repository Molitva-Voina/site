import JSZip from 'jszip'
import type { PrayerCatalogJson, PrayerJsonCategory, PrayerJsonItem } from '~/shared/import/json-content'

const WORD_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const MAX_FILE_BYTES = 20 * 1024 * 1024
const MAX_XML_BYTES = 12 * 1024 * 1024
const SUPPORTED_SIZES = [14, 16, 18, 20, 24, 28, 32, 36]
const SUPPORTED_FONTS = new Map([
  ['eb garamond', 'EB Garamond'],
  ['georgia', 'Georgia'],
  ['inter', 'Inter'],
  ['arial', 'Arial'],
  ['times new roman', 'Times New Roman'],
])

type XmlElement = Element

interface StyleInfo {
  id: string
  name: string
  basedOn: string | null
  headingLevel: number | null
  run: RunFormatting
  alignment: string | null
}

interface RunFormatting {
  font?: string
  sizePx?: number
  bold?: boolean
  italic?: boolean
  underline?: boolean
}

interface ParagraphInfo {
  headingLevel: number | null
  html: string
  text: string
  listType: 'ol' | 'ul' | null
  listLevel: number
  styleAttribute?: string
}

export interface DocxPrayerImportItem {
  key: string
  name: string
  body: string
  bodyHtml: string
  sortOrder: number
}

export interface DocxPrayerImportResult {
  titleLevel: number
  availableHeadingLevels: number[]
  prayers: DocxPrayerImportItem[]
  warnings: string[]
  stats: {
    paragraphs: number
    skippedBeforeFirstPrayer: number
    hyperlinks: number
    unsupportedImages: number
    fallbackFonts: string[]
  }
}

export interface ParsePrayerDocxOptions {
  titleLevel?: number
  firstSortOrder?: number
}

export type DocxPrayerCatalogMode = 'prayerbook' | 'akathist'

export interface ParsePrayerCatalogDocxOptions {
  mode: DocxPrayerCatalogMode
  groupLevel?: number | null
  prayerLevel?: number
  fallbackTitle?: string
}

export interface DocxPrayerCatalogResult {
  catalog: PrayerCatalogJson
  mode: DocxPrayerCatalogMode
  groupLevel: number | null
  prayerLevel: number | null
  availableHeadingLevels: number[]
  warnings: string[]
  stats: {
    paragraphs: number
    skippedBeforeFirstPrayer: number
    hyperlinks: number
    unsupportedImages: number
    fallbackFonts: string[]
  }
}

export interface DocxMiracleImportItem {
  key: string
  title: string
  body: string
  section: string
}

const elementChildren = (node: ParentNode, localName?: string) => Array.from(node.childNodes)
  .filter((child): child is XmlElement => child.nodeType === 1 && (!localName || (child as XmlElement).localName === localName))

const descendants = (node: XmlElement | Document, localName: string) => Array.from(node.getElementsByTagNameNS('*', localName))

const firstDescendant = (node: XmlElement | Document | null, localName: string) => node
  ? node.getElementsByTagNameNS('*', localName)[0] as XmlElement | undefined
  : undefined

const wordAttribute = (node: XmlElement | null | undefined, name: string) => node?.getAttributeNS(WORD_NS, name)
  ?? node?.getAttribute(`w:${name}`)
  ?? node?.getAttribute(name)
  ?? null

const relationshipAttribute = (node: XmlElement | null | undefined, name: string) => node?.getAttributeNS(REL_NS, name)
  ?? node?.getAttribute(`r:${name}`)
  ?? null

const escapeHtml = (value: string) => value.replace(/[&<>'"]/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;',
}[character] || character))

const parseXml = (source: string, filename: string) => {
  const document = new DOMParser().parseFromString(source, 'application/xml')
  const parserError = document.getElementsByTagName('parsererror')[0]
  if (parserError) throw new Error(`Не удалось прочитать ${filename}: повреждён XML внутри DOCX`)
  return document
}

const xmlFromZip = async (zip: JSZip, path: string, required = false) => {
  const entry = zip.file(path)
  if (!entry) {
    if (required) throw new Error(`DOCX не содержит обязательный файл ${path}`)
    return null
  }
  const source = await entry.async('string')
  if (source.length > MAX_XML_BYTES) throw new Error(`Файл ${path} внутри DOCX слишком большой`)
  return parseXml(source, path)
}

const truthyWordValue = (node: XmlElement | undefined) => {
  if (!node) return undefined
  const value = wordAttribute(node, 'val')
  return value === null || !/^(0|false|off|none)$/i.test(value)
}

const normalizeFont = (font: string | undefined, fallbackFonts: Set<string>) => {
  if (!font) return undefined
  const cleaned = font.replace(/["']/g, '').trim()
  const supported = SUPPORTED_FONTS.get(cleaned.toLocaleLowerCase('en'))
  if (supported) return supported
  fallbackFonts.add(cleaned)
  return 'Times New Roman'
}

const nearestSize = (points: number) => SUPPORTED_SIZES.reduce((nearest, size) => (
  Math.abs(size - points * 4 / 3) < Math.abs(nearest - points * 4 / 3) ? size : nearest
), SUPPORTED_SIZES[0]!)

const parseRunFormatting = (runProperties: XmlElement | undefined, fallbackFonts: Set<string>): RunFormatting => {
  if (!runProperties) return {}
  const fonts = firstDescendant(runProperties, 'rFonts')
  const rawFont = wordAttribute(fonts, 'ascii')
    || wordAttribute(fonts, 'hAnsi')
    || wordAttribute(fonts, 'eastAsia')
    || wordAttribute(fonts, 'cs')
    || wordAttribute(fonts, 'asciiTheme')
    || wordAttribute(fonts, 'hAnsiTheme')
    || wordAttribute(fonts, 'eastAsiaTheme')
    || wordAttribute(fonts, 'cstheme')
    || undefined
  const sizeValue = wordAttribute(firstDescendant(runProperties, 'sz'), 'val')
  const halfPoints = sizeValue ? Number(sizeValue) : Number.NaN
  return {
    font: normalizeFont(rawFont, fallbackFonts),
    sizePx: Number.isFinite(halfPoints) && halfPoints > 0 ? nearestSize(halfPoints / 2) : undefined,
    bold: truthyWordValue(firstDescendant(runProperties, 'b')),
    italic: truthyWordValue(firstDescendant(runProperties, 'i')),
    underline: (() => {
      const underline = firstDescendant(runProperties, 'u')
      return underline ? !/^(none|0|false)$/i.test(wordAttribute(underline, 'val') || 'single') : undefined
    })(),
  }
}

const mergeFormatting = (...values: RunFormatting[]): RunFormatting => Object.assign({}, ...values)

const headingLevelFromName = (name: string) => {
  const match = name.match(/(?:heading|заголовок)\s*([1-9])/i)
  return match ? Number(match[1]) : null
}

const readStyles = (document: Document | null, fallbackFonts: Set<string>) => {
  const styles = new Map<string, StyleInfo>()
  if (!document) return styles
  const defaults = firstDescendant(document, 'docDefaults')
  styles.set('__default__', {
    id: '__default__',
    name: 'Default',
    basedOn: null,
    headingLevel: null,
    run: parseRunFormatting(firstDescendant(firstDescendant(defaults || null, 'rPrDefault') || null, 'rPr'), fallbackFonts),
    alignment: wordAttribute(firstDescendant(firstDescendant(defaults || null, 'pPrDefault') || null, 'jc'), 'val'),
  })
  for (const styleNode of descendants(document, 'style')) {
    if ((wordAttribute(styleNode, 'type') || 'paragraph') !== 'paragraph' && wordAttribute(styleNode, 'type') !== 'character') continue
    const id = wordAttribute(styleNode, 'styleId') || ''
    if (!id) continue
    const name = wordAttribute(firstDescendant(styleNode, 'name'), 'val') || id
    const outlineValue = wordAttribute(firstDescendant(styleNode, 'outlineLvl'), 'val')
    const outline = outlineValue !== null && /^\d+$/.test(outlineValue) ? Number(outlineValue) + 1 : null
    styles.set(id, {
      id,
      name,
      basedOn: wordAttribute(firstDescendant(styleNode, 'basedOn'), 'val'),
      headingLevel: outline || headingLevelFromName(name),
      run: parseRunFormatting(firstDescendant(styleNode, 'rPr'), fallbackFonts),
      alignment: wordAttribute(firstDescendant(styleNode, 'jc'), 'val'),
    })
  }
  return styles
}

const resolveStyle = (styles: Map<string, StyleInfo>, styleId: string | null, visited = new Set<string>()): StyleInfo | null => {
  if (!styleId) return styles.get('__default__') || null
  if (visited.has(styleId)) return null
  const style = styles.get(styleId)
  if (!style) return null
  visited.add(styleId)
  const base = style.id === '__default__' ? null : resolveStyle(styles, style.basedOn, visited)
  return {
    ...style,
    headingLevel: style.headingLevel ?? base?.headingLevel ?? null,
    alignment: style.alignment ?? base?.alignment ?? null,
    run: mergeFormatting(base?.run || {}, style.run),
  }
}

const readRelationships = (document: Document | null) => {
  const relationships = new Map<string, string>()
  if (!document) return relationships
  for (const relationship of descendants(document, 'Relationship')) {
    const id = relationship.getAttribute('Id')
    const target = relationship.getAttribute('Target')
    if (id && target) relationships.set(id, target)
  }
  return relationships
}

const readNumbering = (document: Document | null) => {
  const abstractFormats = new Map<string, Map<number, string>>()
  const numbering = new Map<string, Map<number, string>>()
  if (!document) return numbering
  for (const abstract of descendants(document, 'abstractNum')) {
    const id = wordAttribute(abstract, 'abstractNumId')
    if (!id) continue
    const levels = new Map<number, string>()
    for (const level of elementChildren(abstract, 'lvl')) {
      const index = Number(wordAttribute(level, 'ilvl') || 0)
      levels.set(index, wordAttribute(firstDescendant(level, 'numFmt'), 'val') || 'decimal')
    }
    abstractFormats.set(id, levels)
  }
  for (const number of descendants(document, 'num')) {
    const id = wordAttribute(number, 'numId')
    const abstractId = wordAttribute(firstDescendant(number, 'abstractNumId'), 'val')
    if (id && abstractId && abstractFormats.has(abstractId)) numbering.set(id, abstractFormats.get(abstractId)!)
  }
  return numbering
}

const safeHref = (href: string | undefined) => href && /^(https?:\/\/|mailto:|\/|#)/i.test(href) ? href : null

const renderRun = (
  run: XmlElement,
  paragraphStyle: StyleInfo | null,
  styles: Map<string, StyleInfo>,
  fallbackFonts: Set<string>,
) => {
  const readText = (node: XmlElement): string => {
    let value = ''
    for (const child of elementChildren(node)) {
      if (child.localName === 't') value += child.textContent || ''
      else if (child.localName === 'tab') value += '\t'
      else if (child.localName === 'br' || child.localName === 'cr') value += '\n'
      else if (!['instrText', 'fldChar', 'rPr'].includes(child.localName)) value += readText(child)
    }
    return value
  }
  const text = readText(run)
  if (!text) return { html: '', text: '' }
  const properties = firstDescendant(run, 'rPr')
  const characterStyleId = wordAttribute(firstDescendant(properties || null, 'rStyle'), 'val')
  const characterStyle = resolveStyle(styles, characterStyleId)
  const direct = parseRunFormatting(properties, fallbackFonts)
  const formatting = mergeFormatting(paragraphStyle?.run || {}, characterStyle?.run || {}, direct)
  let html = escapeHtml(text).replace(/\n/g, '<br>').replace(/\t/g, '&emsp;')
  const stylesList: string[] = []
  if (formatting.font) stylesList.push(`font-family: '${formatting.font}'`)
  if (formatting.sizePx) stylesList.push(`font-size: ${formatting.sizePx}px`)
  if (stylesList.length) html = `<span style="${stylesList.join('; ')}">${html}</span>`
  if (formatting.underline) html = `<u>${html}</u>`
  if (formatting.italic) html = `<em>${html}</em>`
  if (formatting.bold) html = `<strong>${html}</strong>`
  return { html, text }
}

const renderInlineChildren = (
  container: XmlElement,
  paragraphStyle: StyleInfo | null,
  styles: Map<string, StyleInfo>,
  relationships: Map<string, string>,
  fallbackFonts: Set<string>,
) => {
  let html = ''
  let text = ''
  let hyperlinks = 0
  let fieldHref: string | null = null
  let fieldLabelHtml = ''
  let fieldLabelText = ''
  let inFieldResult = false

  const append = (fragment: { html: string, text: string }) => {
    if (fieldHref && inFieldResult) {
      fieldLabelHtml += fragment.html
      fieldLabelText += fragment.text
    }
    else {
      html += fragment.html
      text += fragment.text
    }
  }

  const visit = (node: XmlElement) => {
    if (node.localName === 'hyperlink') {
      let linkHtml = ''
      let linkText = ''
      for (const child of elementChildren(node)) {
        if (child.localName !== 'r') continue
        const fragment = renderRun(child, paragraphStyle, styles, fallbackFonts)
        linkHtml += fragment.html
        linkText += fragment.text
      }
      const relationshipId = relationshipAttribute(node, 'id')
      const anchor = wordAttribute(node, 'anchor')
      const href = safeHref((relationshipId && relationships.get(relationshipId)) || (anchor ? `#${anchor}` : undefined))
      append({ html: href ? `<a href="${escapeHtml(href)}">${linkHtml}</a>` : linkHtml, text: linkText })
      if (href) hyperlinks += 1
      return
    }
    if (node.localName === 'r') {
      const fieldChar = firstDescendant(node, 'fldChar')
      const fieldType = wordAttribute(fieldChar, 'fldCharType')
      if (fieldType === 'begin') {
        fieldHref = null
        fieldLabelHtml = ''
        fieldLabelText = ''
        inFieldResult = false
        return
      }
      const instruction = descendants(node, 'instrText').map(item => item.textContent || '').join('')
      if (instruction) {
        const match = instruction.match(/HYPERLINK\s+(?:"([^"]+)"|(\S+))/i)
        fieldHref = safeHref(match?.[1] || match?.[2])
        return
      }
      if (fieldType === 'separate') {
        inFieldResult = true
        return
      }
      if (fieldType === 'end') {
        if (fieldHref && fieldLabelHtml) {
          html += `<a href="${escapeHtml(fieldHref)}">${fieldLabelHtml}</a>`
          text += fieldLabelText
          hyperlinks += 1
        }
        else {
          html += fieldLabelHtml
          text += fieldLabelText
        }
        fieldHref = null
        fieldLabelHtml = ''
        fieldLabelText = ''
        inFieldResult = false
        return
      }
      if (descendants(node, 'instrText').length) return
      append(renderRun(node, paragraphStyle, styles, fallbackFonts))
      return
    }
    for (const child of elementChildren(node)) visit(child)
  }
  for (const child of elementChildren(container)) visit(child)
  if (fieldLabelHtml) {
    html += fieldLabelHtml
    text += fieldLabelText
  }
  return { html, text, hyperlinks }
}

const paragraphInfo = (
  paragraph: XmlElement,
  styles: Map<string, StyleInfo>,
  relationships: Map<string, string>,
  numbering: Map<string, Map<number, string>>,
  fallbackFonts: Set<string>,
): ParagraphInfo & { hyperlinks: number } => {
  const properties = elementChildren(paragraph, 'pPr')[0]
  const styleId = wordAttribute(firstDescendant(properties || null, 'pStyle'), 'val')
  const style = resolveStyle(styles, styleId)
  const directOutline = wordAttribute(firstDescendant(properties || null, 'outlineLvl'), 'val')
  const headingLevel = directOutline !== null && /^\d+$/.test(directOutline)
    ? Number(directOutline) + 1
    : style?.headingLevel ?? null
  const alignment = wordAttribute(firstDescendant(properties || null, 'jc'), 'val') || style?.alignment
  const inline = renderInlineChildren(paragraph, style, styles, relationships, fallbackFonts)
  const numProperties = firstDescendant(properties || null, 'numPr')
  const numberId = wordAttribute(firstDescendant(numProperties || null, 'numId'), 'val')
  const listLevel = Number(wordAttribute(firstDescendant(numProperties || null, 'ilvl'), 'val') || 0)
  const numberFormat = numberId ? numbering.get(numberId)?.get(listLevel) : null
  const listType = numberId ? (numberFormat === 'bullet' ? 'ul' : 'ol') : null
  const styleParts: string[] = []
  if (/^(left|center|right)$/i.test(alignment || '')) styleParts.push(`text-align: ${alignment!.toLowerCase()}`)
  const styleAttribute = styleParts.length ? ` style="${styleParts.join('; ')}"` : ''
  return {
    headingLevel,
    html: inline.html,
    text: inline.text.replace(/\u00a0/g, ' ').trim(),
    listType,
    listLevel,
    hyperlinks: inline.hyperlinks,
    ...(styleAttribute ? { styleAttribute } : {}),
  }
}

const bodyHtmlFromParagraphs = (paragraphs: ParagraphInfo[], titleLevel: number) => {
  const parts: string[] = []
  const listStack: Array<{ type: 'ol' | 'ul', itemOpen: boolean }> = []
  let baseListLevel: number | null = null
  const closeLists = (depth = 0) => {
    while (listStack.length > depth) {
      const list = listStack.pop()!
      if (list.itemOpen) parts.push('</li>')
      parts.push(`</${list.type}>`)
    }
    if (!listStack.length) baseListLevel = null
  }
  for (const paragraph of paragraphs) {
    if (paragraph.listType) {
      if (baseListLevel === null || paragraph.listLevel < baseListLevel) {
        closeLists()
        baseListLevel = paragraph.listLevel
      }
      const desiredDepth = paragraph.listLevel - baseListLevel + 1
      closeLists(desiredDepth)
      while (listStack.length < desiredDepth) {
        const parent = listStack.at(-1)
        if (parent && !parent.itemOpen) {
          parts.push('<li>')
          parent.itemOpen = true
        }
        parts.push(`<${paragraph.listType}>`)
        listStack.push({ type: paragraph.listType, itemOpen: false })
      }
      let active = listStack.at(-1)!
      if (active.type !== paragraph.listType) {
        const preservedBaseLevel: number | null = baseListLevel
        closeLists(listStack.length - 1)
        baseListLevel = preservedBaseLevel
        parts.push(`<${paragraph.listType}>`)
        listStack.push({ type: paragraph.listType, itemOpen: false })
        active = listStack.at(-1)!
      }
      if (active.itemOpen) parts.push('</li>')
      parts.push(`<li>${paragraph.html || '<br>'}`)
      active.itemOpen = true
      continue
    }
    closeLists()
    const tag = paragraph.headingLevel
      ? (paragraph.headingLevel === titleLevel + 1 ? 'h2' : 'h3')
      : 'p'
    const styleAttribute = paragraph.styleAttribute || ''
    parts.push(`<${tag}${styleAttribute}>${paragraph.html || '<br>'}</${tag}>`)
  }
  closeLists()
  return parts.join('')
}

export const parsePrayerDocx = async (
  source: ArrayBuffer,
  options: ParsePrayerDocxOptions = {},
): Promise<DocxPrayerImportResult> => {
  if (source.byteLength > MAX_FILE_BYTES) throw new Error('DOCX должен быть не больше 20 МБ')
  const zip = await JSZip.loadAsync(source, { checkCRC32: true })
  if (Object.keys(zip.files).length > 2500) throw new Error('В DOCX слишком много внутренних файлов')
  const [documentXml, stylesXml, relationshipsXml, numberingXml] = await Promise.all([
    xmlFromZip(zip, 'word/document.xml', true),
    xmlFromZip(zip, 'word/styles.xml'),
    xmlFromZip(zip, 'word/_rels/document.xml.rels'),
    xmlFromZip(zip, 'word/numbering.xml'),
  ])
  const fallbackFonts = new Set<string>()
  const styles = readStyles(stylesXml, fallbackFonts)
  const relationships = readRelationships(relationshipsXml)
  const numbering = readNumbering(numberingXml)
  const paragraphs = descendants(documentXml!, 'body').flatMap(body => elementChildren(body, 'p'))
    .map(paragraph => paragraphInfo(paragraph, styles, relationships, numbering, fallbackFonts))
  const availableHeadingLevels = Array.from(new Set(paragraphs
    .map(paragraph => paragraph.headingLevel)
    .filter((level): level is number => Boolean(level))))
    .sort((a, b) => a - b)
  const detectedTitleLevel = availableHeadingLevels.includes(1) ? 1 : (availableHeadingLevels[0] || 1)
  const titleLevel = options.titleLevel || detectedTitleLevel
  const warnings: string[] = []
  if (!availableHeadingLevels.includes(1)) {
    warnings.push(`В документе нет заголовков уровня 1. Для предпросмотра выбран верхний найденный уровень ${detectedTitleLevel}; его можно изменить перед импортом.`)
  }
  if (!availableHeadingLevels.includes(titleLevel)) warnings.push(`В документе нет заголовков выбранного уровня ${titleLevel}. Молитвы не найдены.`)

  const prayers: DocxPrayerImportItem[] = []
  let current: { name: string, paragraphs: ParagraphInfo[] } | null = null
  let skippedBeforeFirstPrayer = 0
  let hyperlinks = 0
  for (const paragraph of paragraphs) {
    hyperlinks += paragraph.hyperlinks
    if (paragraph.headingLevel === titleLevel && paragraph.text) {
      if (current) {
        const bodyHtml = bodyHtmlFromParagraphs(current.paragraphs, titleLevel)
        const body = current.paragraphs.map(item => item.text).filter(Boolean).join('\n\n')
        prayers.push({
          key: `docx-${prayers.length + 1}`,
          name: current.name.length <= 200 ? current.name : `${current.name.slice(0, 199).trimEnd()}…`,
          body,
          bodyHtml,
          sortOrder: (options.firstSortOrder || 0) + prayers.length * 10,
        })
        if (current.name.length > 200) warnings.push(`Название «${current.name.slice(0, 80)}…» сокращено до 200 символов.`)
      }
      current = { name: paragraph.text, paragraphs: [] }
      continue
    }
    if (!current) {
      if (paragraph.text) skippedBeforeFirstPrayer += 1
      continue
    }
    current.paragraphs.push(paragraph)
  }
  if (current) {
    const bodyHtml = bodyHtmlFromParagraphs(current.paragraphs, titleLevel)
    const body = current.paragraphs.map(item => item.text).filter(Boolean).join('\n\n')
    prayers.push({
      key: `docx-${prayers.length + 1}`,
      name: current.name.length <= 200 ? current.name : `${current.name.slice(0, 199).trimEnd()}…`,
      body,
      bodyHtml,
      sortOrder: (options.firstSortOrder || 0) + prayers.length * 10,
    })
    if (current.name.length > 200) warnings.push(`Название «${current.name.slice(0, 80)}…» сокращено до 200 символов.`)
  }
  const emptyCount = prayers.filter(prayer => !prayer.body.trim()).length
  if (emptyCount) warnings.push(`${emptyCount} молитв не содержат текста и не могут быть импортированы.`)
  if (skippedBeforeFirstPrayer) warnings.push(`До первого заголовка молитвы пропущено абзацев: ${skippedBeforeFirstPrayer}.`)
  const unsupportedImages = Object.keys(zip.files).filter(path => path.startsWith('word/media/') && !zip.files[path]?.dir).length
  if (unsupportedImages) warnings.push(`Изображения (${unsupportedImages}) не переносятся: редактор молитв поддерживает только текст и ссылки.`)
  if (zip.file('word/footnotes.xml') || zip.file('word/endnotes.xml')) warnings.push('Сноски и концевые сноски не переносятся: редактор не поддерживает отдельный блок примечаний.')
  if (fallbackFonts.size) warnings.push(`Неподдерживаемые шрифты заменены на Times New Roman: ${Array.from(fallbackFonts).sort().join(', ')}.`)
  warnings.push('Цвет, подсветка, зачёркивание, верхний и нижний индекс удаляются, поскольку редактор их не поддерживает.')
  return {
    titleLevel,
    availableHeadingLevels,
    prayers,
    warnings: Array.from(new Set(warnings)),
    stats: {
      paragraphs: paragraphs.length,
      skippedBeforeFirstPrayer,
      hyperlinks,
      unsupportedImages,
      fallbackFonts: Array.from(fallbackFonts).sort(),
    },
  }
}

export const parseMiraclesDocx = async (source: ArrayBuffer): Promise<DocxMiracleImportItem[]> => {
  if (source.byteLength > MAX_FILE_BYTES) throw new Error('DOCX должен быть не больше 20 МБ')
  const zip = await JSZip.loadAsync(source, { checkCRC32: true })
  if (Object.keys(zip.files).length > 2500) throw new Error('В DOCX слишком много внутренних файлов')
  const [documentXml, stylesXml, relationshipsXml, numberingXml] = await Promise.all([
    xmlFromZip(zip, 'word/document.xml', true),
    xmlFromZip(zip, 'word/styles.xml'),
    xmlFromZip(zip, 'word/_rels/document.xml.rels'),
    xmlFromZip(zip, 'word/numbering.xml'),
  ])
  const fallbackFonts = new Set<string>()
  const styles = readStyles(stylesXml, fallbackFonts)
  const relationships = readRelationships(relationshipsXml)
  const numbering = readNumbering(numberingXml)
  const paragraphs = descendants(documentXml!, 'body').flatMap(body => elementChildren(body, 'p'))
    .map(paragraph => paragraphInfo(paragraph, styles, relationships, numbering, fallbackFonts))

  let insideChapter = false
  let section = 'Свидетельства о чудотворениях по молитвам во время войны'
  const result: DocxMiracleImportItem[] = []
  for (const paragraph of paragraphs) {
    if (paragraph.headingLevel === 1) {
      if (/глава\s*3\b/i.test(paragraph.text)) {
        insideChapter = true
        continue
      }
      if (insideChapter) break
    }
    if (!insideChapter) continue
    if (paragraph.headingLevel === 2 || paragraph.headingLevel === 3) {
      if (/вывод/i.test(paragraph.text)) break
      section = paragraph.text.replace(/^3(?:\.\d+)+\.?\s*/, '').trim() || section
      continue
    }
    const body = paragraph.text.trim()
    if (body.length < 80) continue
    const hasOutcome = /(чуд|спас|выжил|побед|избав|исцел|освобожд|удалось|помощ)/iu.test(body)
    const hasPrayer = /(молит|бог|господ|богородиц|свят)/iu.test(body)
    if (!hasOutcome || !hasPrayer) continue
    const firstSentence = body.match(/^(.{20,170}?[.!?])(?:\s|$)/u)?.[1] || body.slice(0, 160)
    const title = firstSentence.length <= 180 ? firstSentence : `${firstSentence.slice(0, 179).trimEnd()}…`
    result.push({ key: `docx-miracle-${result.length + 1}`, title, body, section })
  }
  if (!insideChapter) throw new Error('В DOCX не найдена глава 3 со свидетельствами о чудотворениях.')
  if (!result.length) throw new Error('В главе 3 не найдены подходящие свидетельства.')
  return result
}

const catalogTransliteration: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y',
  к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f',
  х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
}

const catalogSlug = (value: string) => value.toLocaleLowerCase('ru')
  .split('').map(character => catalogTransliteration[character] ?? character).join('')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 150)

const truncatedName = (value: string, max: number, warnings: string[]) => {
  if (value.length <= max) return value
  warnings.push(`Название «${value.slice(0, 80)}…» сокращено до ${max} символов.`)
  return `${value.slice(0, max - 1).trimEnd()}…`
}

export const parsePrayerCatalogDocx = async (
  source: ArrayBuffer,
  options: ParsePrayerCatalogDocxOptions,
): Promise<DocxPrayerCatalogResult> => {
  if (source.byteLength > MAX_FILE_BYTES) throw new Error('DOCX должен быть не больше 20 МБ')
  const zip = await JSZip.loadAsync(source, { checkCRC32: true })
  if (Object.keys(zip.files).length > 2500) throw new Error('В DOCX слишком много внутренних файлов')
  const [documentXml, stylesXml, relationshipsXml, numberingXml] = await Promise.all([
    xmlFromZip(zip, 'word/document.xml', true),
    xmlFromZip(zip, 'word/styles.xml'),
    xmlFromZip(zip, 'word/_rels/document.xml.rels'),
    xmlFromZip(zip, 'word/numbering.xml'),
  ])
  const fallbackFonts = new Set<string>()
  const styles = readStyles(stylesXml, fallbackFonts)
  const relationships = readRelationships(relationshipsXml)
  const numbering = readNumbering(numberingXml)
  const paragraphs = descendants(documentXml!, 'body').flatMap(body => elementChildren(body, 'p'))
    .map(paragraph => paragraphInfo(paragraph, styles, relationships, numbering, fallbackFonts))
  const availableHeadingLevels = Array.from(new Set(paragraphs
    .map(paragraph => paragraph.headingLevel)
    .filter((level): level is number => Boolean(level))))
    .sort((a, b) => a - b)
  const warnings: string[] = []
  const hyperlinks = paragraphs.reduce((sum, paragraph) => sum + paragraph.hyperlinks, 0)
  const unsupportedImages = Object.keys(zip.files).filter(path => path.startsWith('word/media/') && !zip.files[path]?.dir).length
  if (unsupportedImages) warnings.push(`Изображения (${unsupportedImages}) не переносятся: редактор молитв поддерживает только текст и ссылки.`)
  if (zip.file('word/footnotes.xml') || zip.file('word/endnotes.xml')) warnings.push('Сноски и концевые сноски не переносятся: редактор не поддерживает отдельный блок примечаний.')
  if (fallbackFonts.size) warnings.push(`Неподдерживаемые шрифты заменены на Times New Roman: ${Array.from(fallbackFonts).sort().join(', ')}.`)
  warnings.push('Цвет, подсветка, зачёркивание, верхний и нижний индекс удаляются, поскольку редактор их не поддерживает.')

  const finish = (
    catalog: PrayerCatalogJson,
    groupLevel: number | null,
    prayerLevel: number | null,
    skippedBeforeFirstPrayer: number,
  ): DocxPrayerCatalogResult => ({
    catalog,
    mode: options.mode,
    groupLevel,
    prayerLevel,
    availableHeadingLevels,
    warnings: Array.from(new Set(warnings)),
    stats: {
      paragraphs: paragraphs.length,
      skippedBeforeFirstPrayer,
      hyperlinks,
      unsupportedImages,
      fallbackFonts: Array.from(fallbackFonts).sort(),
    },
  })

  if (options.mode === 'akathist') {
    const firstHeadingIndex = paragraphs.findIndex(paragraph => Boolean(paragraph.headingLevel && paragraph.text))
    const titleIndex = firstHeadingIndex
    const rawTitle = titleIndex >= 0 ? paragraphs[titleIndex]!.text : ''
    const fallbackTitle = (options.fallbackTitle || 'Акафист').replace(/\.docx$/i, '').trim()
    const name = truncatedName(rawTitle || fallbackTitle, 200, warnings)
    const bodyParagraphs = titleIndex >= 0 ? paragraphs.filter((_, index) => index !== titleIndex) : paragraphs
    const body = bodyParagraphs.map(paragraph => paragraph.text).filter(Boolean).join('\n\n')
    const titleLevel = titleIndex >= 0 ? paragraphs[titleIndex]!.headingLevel || 1 : 1
    const prayer: PrayerJsonItem = {
      name,
      body,
      bodyHtml: bodyHtmlFromParagraphs(bodyParagraphs, titleLevel),
      sortOrder: 10,
    }
    if (!body.trim()) warnings.push('В документе не найден текст акафиста после заголовка.')
    return finish({ kind: 'prayer-catalog', schemaVersion: 1, categories: [], prayers: [prayer] }, null, null, 0)
  }

  const prayerLevel = options.prayerLevel
    || (availableHeadingLevels.includes(2) ? 2 : availableHeadingLevels[0] || 1)
  const groupLevel = options.groupLevel === undefined
    ? (availableHeadingLevels.includes(1) && prayerLevel !== 1 ? 1 : null)
    : options.groupLevel
  if (groupLevel !== null && groupLevel >= prayerLevel) {
    throw new Error('Уровень заголовка группы должен быть выше уровня заголовка молитвы.')
  }
  if (!availableHeadingLevels.includes(prayerLevel)) warnings.push(`В документе нет заголовков уровня ${prayerLevel}: молитвы не найдены.`)
  if (groupLevel !== null && !availableHeadingLevels.includes(groupLevel)) warnings.push(`В документе нет заголовков уровня ${groupLevel}: группы не найдены.`)

  const categories: PrayerJsonCategory[] = []
  const rootPrayers: PrayerJsonItem[] = []
  const reservedSlugs = new Set<string>()
  let group: PrayerJsonCategory | null = null
  let currentPrayer: { name: string, paragraphs: ParagraphInfo[] } | null = null
  let skippedBeforeFirstPrayer = 0
  const flushPrayer = () => {
    if (!currentPrayer) return
    const target = group?.prayers || rootPrayers
    const body = currentPrayer.paragraphs.map(paragraph => paragraph.text).filter(Boolean).join('\n\n')
    if (body.trim()) target.push({
      name: truncatedName(currentPrayer.name, 200, warnings),
      body,
      bodyHtml: bodyHtmlFromParagraphs(currentPrayer.paragraphs, prayerLevel),
      sortOrder: (target.length + 1) * 10,
    })
    else warnings.push(`Молитва «${currentPrayer.name}» не содержит текста и не может быть импортирована.`)
    currentPrayer = null
  }

  for (const paragraph of paragraphs) {
    if (groupLevel !== null && paragraph.headingLevel === groupLevel && paragraph.text) {
      flushPrayer()
      const name = truncatedName(paragraph.text, 150, warnings)
      const baseSlug = catalogSlug(name) || `group-${categories.length + 1}`
      let slug = baseSlug
      let suffix = 2
      while (reservedSlugs.has(slug)) slug = `${baseSlug.slice(0, 145)}-${suffix++}`
      reservedSlugs.add(slug)
      group = {
        name,
        slug,
        description: 'Импортировано из структурированного DOCX.',
        sortOrder: (categories.length + 1) * 10,
        prayers: [],
        categories: [],
      }
      categories.push(group)
      continue
    }
    if (paragraph.headingLevel === prayerLevel && paragraph.text) {
      flushPrayer()
      currentPrayer = { name: paragraph.text, paragraphs: [] }
      continue
    }
    if (currentPrayer) currentPrayer.paragraphs.push(paragraph)
    else if (paragraph.text) skippedBeforeFirstPrayer += 1
  }
  flushPrayer()
  if (skippedBeforeFirstPrayer) warnings.push(`Вне молитв пропущено абзацев: ${skippedBeforeFirstPrayer}.`)
  return finish({ kind: 'prayer-catalog', schemaVersion: 1, categories, prayers: rootPrayers }, groupLevel, prayerLevel, skippedBeforeFirstPrayer)
}
