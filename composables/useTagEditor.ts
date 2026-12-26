export type TagEdit = {
  title: string
  ids?: number[]
  save: (ids: number[]) => Promise<void>
}

export const useTagEditor = () => ref<{ open: (edit: TagEdit) => Promise<boolean> } | null>(null)

export function validTags(ids?: number[]): ids is number[] {
  return Array.isArray(ids) && ids.length >= 1 && ids.length <= 5 && new Set(ids).size === ids.length
    && ids.every(id => Number.isInteger(id) && id > 0 && id <= 2147483647)
}
