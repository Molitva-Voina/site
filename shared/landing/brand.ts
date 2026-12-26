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
