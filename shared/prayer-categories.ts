import type { PrayerCategoryDto } from './api/types'

// Keep catalog order, but only offer categories with prayers of their own.
export function prayerCategoryOptions(categories: PrayerCategoryDto[]) {
  const ids = new Set(categories.map(item => item.id))
  const children = new Map<string, PrayerCategoryDto[]>()
  for (const item of categories) {
    const parent = item.parentId && ids.has(item.parentId) ? item.parentId : ''
    if (!children.has(parent)) children.set(parent, [])
    children.get(parent)!.push(item)
  }
  for (const group of children.values()) {
    group.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'ru'))
  }

  const visited = new Set<string>()
  const options: { value: string, label: string }[] = []
  const visit = (item: PrayerCategoryDto) => {
    if (visited.has(item.id)) return
    visited.add(item.id)
    if (item.prayersCount > 0) options.push({ value: item.slug, label: item.name })
    for (const child of children.get(item.id) ?? []) visit(child)
  }

  for (const root of children.get('') ?? []) visit(root)
  for (const item of categories) visit(item)
  return options
}
