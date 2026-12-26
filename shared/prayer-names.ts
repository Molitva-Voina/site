export const MAX_PRAYER_NAMES = 10

// Check the whole addition before changing the queue. The service validates each name on submission.
export function queuePrayerNames(current: string[], input: string) {
  const incoming = input.split(/[\n\r,;]+/u)
    .map(value => value.normalize('NFKC').trim().replace(/\s+/gu, ' ')).filter(Boolean)
  const names = [...current, ...incoming]
  if (!incoming.length) return { error: 'Введите имя', names: current }
  if (names.length > MAX_PRAYER_NAMES) return { error: 'За один раз можно передать до 10 имён. Сократите список.', names: current }
  if (incoming.some(value => [...value].length > 120)) return { error: 'В одном имени допускается до 120 символов.', names: current }
  if (new Set(names.map(value => value.toLocaleLowerCase('ru-RU'))).size !== names.length) {
    return { error: 'Это имя уже есть в списке. Уберите повтор.', names: current }
  }
  return { names, error: '' }
}
