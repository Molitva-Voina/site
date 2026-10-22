export const PRAYER_NAME_MAX_LENGTH = 120

const namePattern = /^\p{L}+(?:[-'’]\p{L}+)*(?: \p{L}+(?:[-'’]\p{L}+)*){0,3}$/u
const nonNameWords = new Set([
  'болен', 'болеет', 'больна', 'выздоровление', 'за', 'здравие', 'здравии', 'и',
  'исцеление', 'молитесь', 'молитва', 'об', 'пожалуйста', 'помолитесь', 'помолиться',
  'про', 'упокоение', 'упокоении',
])

export const normalizePrayerName = (value: string) => value.normalize('NFKC').trim().replace(/\s+/gu, ' ')

export const validatePrayerName = (value: string) => {
  const normalized = normalizePrayerName(value)
  const words = normalized.toLocaleLowerCase('ru-RU').split(' ')
  const valid = Boolean(
    normalized
    && [...normalized].length <= PRAYER_NAME_MAX_LENGTH
    && namePattern.test(normalized)
    && !words.some(word => nonNameWords.has(word)),
  )
  return {
    valid,
    normalized,
    message: valid ? '' : 'Введите только имя одного человека — без просьб, символов и комментариев.',
  }
}
