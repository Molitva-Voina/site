export const projectName = 'Молитва воина Христова'
// Еф. 6:14–17, Синодальный перевод. Сохраняем исходную пунктуацию между стихами.
export const verses = [
  { number: 14, text: 'Итак, станьте, препоясав чресла ваши истиною и облёкшись в броню праведности,' },
  { number: 15, text: 'и обув ноги в готовность благовествовать мир;' },
  { number: 16, text: 'а паче всего возьмите щит веры, которым возможете угасить все раскалённые стрелы лукавого;' },
  { number: 17, text: 'и шлем спасения возьмите, и меч духовный, который есть Слово Божие.' },
] as const
export const epistle = verses.map(verse => verse.text).join(' ')
const formerExcerpt = '«Итак, станьте… облёкшись в броню праведности… а паче всего возьмите щит веры… и шлем спасения возьмите, и меч духовный, который есть Слово Божие»'
export const apostle = 'Апостол Павел'

// Stored CMS documents still carry the previous defaults. Do not rewrite custom copy or published revisions.
export function landingSection(key: string, fields: Record<string, unknown>) {
  const result = { ...fields }
  if ((key === 'header' || key === 'footer') && typeof fields.brand === 'string'
    && /^молитва\s*воина$/iu.test(fields.brand.trim())) result.brand = projectName
  if (key === 'hero' && (fields.title === 'Место общей молитвы, единства и духовной поддержки' || fields.title === formerExcerpt)) {
    result.title = epistle
    if (fields.subtitle === 'Объединяйтесь в вере, поддерживайте друг друга и обращайтесь к Господу в едином духовном делании — находясь в разных уголках мира.') {
      result.subtitle = apostle
    }
  }
  return result
}

export interface LandingQuote {
  id: string
  text: string
  author: string
  reference: string
  href: string | null
  iconAssetId: string | null
}

export interface LandingSlides {
  quotes: LandingQuote[]
  sharedIcon: boolean
  iconAssetId: string | null
}

export const defaultIcon = '/images/apostle-paul.jpeg'
export const maxQuotes = 500
export const maxQuoteLength = 10000

const assetId = (id: unknown) => typeof id === 'string' || typeof id === 'number' ? String(id) : null

export function isSourceUrl(value: unknown): value is string {
  if (typeof value !== 'string' || !/^https:\/\/[^\s]+$/i.test(value) || value.length > 2048) return false
  try { return new URL(value).protocol === 'https:' }
  catch { return false }
}

// Older documents have a single heading. Preserve any custom text as one slide.
export function readSlides(hero: Record<string, unknown> = {}): LandingSlides {
  const title = typeof hero.title === 'string' && hero.title.trim() ? hero.title.trim() : epistle
  const subtitle = typeof hero.subtitle === 'string' ? hero.subtitle.trim() : ''
  const quotes: LandingQuote[] = []
  if (Array.isArray(hero.quotes)) {
    for (const quote of hero.quotes) {
      if (!quote || typeof quote.text !== 'string' || typeof quote.id !== 'string') continue
      quotes.push({
        id: quote.id,
        text: quote.text,
        author: typeof quote.author === 'string' ? quote.author : '',
        reference: typeof quote.reference === 'string' ? quote.reference : '',
        href: isSourceUrl(quote.href) ? quote.href : null,
        iconAssetId: assetId(quote.iconAssetId),
      })
    }
  }
  if (!quotes.length) {
    if (title === epistle) {
      for (const verse of verses) {
        quotes.push({
          id: 'verse-' + verse.number, text: verse.text, author: subtitle || apostle,
          reference: 'Еф. 6:' + verse.number, href: 'https://bible.by/syn/56/6/#' + verse.number, iconAssetId: null,
        })
      }
    }
    else quotes.push({ id: 'original-heading', text: title, author: subtitle, reference: '', href: null, iconAssetId: null })
  }
  return { quotes, sharedIcon: hero.sharedIcon !== false, iconAssetId: assetId(hero.iconAssetId) }
}

export function quoteIcon(slides: LandingSlides, index: number) {
  return (!slides.sharedIcon && slides.quotes[index]?.iconAssetId) || slides.iconAssetId
}

export function quoteError(quote: LandingQuote) {
  if (!quote.text.trim()) return 'Укажите текст цитаты.'
  if (quote.text.length > maxQuoteLength) return 'Цитата длиннее 10 000 символов.'
  if (quote.href && !isSourceUrl(quote.href)) return 'Проверьте ссылку на источник. Она должна начинаться с https://'
  return ''
}
