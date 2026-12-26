export const projectName = 'Молитва воина Христова'
export const epistle = '«Итак, станьте… облёкшись в броню праведности… а паче всего возьмите щит веры… и шлем спасения возьмите, и меч духовный, который есть Слово Божие»'
export const apostle = 'Апостол Павел'

// Stored CMS documents still carry the previous defaults. Do not rewrite custom copy or published revisions.
export function landingSection(key: string, fields: Record<string, unknown>) {
  const result = { ...fields }
  if ((key === 'header' || key === 'footer') && typeof fields.brand === 'string'
    && /^молитва\s*воина$/iu.test(fields.brand.trim())) result.brand = projectName
  if (key === 'hero' && fields.title === 'Место общей молитвы, единства и духовной поддержки') {
    result.title = epistle
    if (fields.subtitle === 'Объединяйтесь в вере, поддерживайте друг друга и обращайтесь к Господу в едином духовном делании — находясь в разных уголках мира.') {
      result.subtitle = apostle
    }
  }
  return result
}
