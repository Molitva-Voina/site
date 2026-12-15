export const accountKindOptions = [
  { value: 'LAYPERSON', label: 'Мирянин' },
  { value: 'CLERGY', label: 'Священнослужитель' },
  { value: 'CHURCH', label: 'Храм' },
] as const

export const accountFilterOptions = [
  { value: '', label: 'Все типы' },
  { value: 'LAYPERSON', label: 'Пользователи' },
  { value: 'CLERGY', label: 'Священнослужители' },
  { value: 'CHURCH', label: 'Храмы' },
] as const

export const statusFilterOptions = [
  { value: '', label: 'Все статусы' },
  { value: 'ACTIVE', label: 'Активные' },
  { value: 'PENDING', label: 'Ожидают активации' },
  { value: 'BLOCKED', label: 'Заблокированные' },
  { value: 'DELETED', label: 'Удалённые' },
] as const

export const dioceseOptions = (dioceses: { id: string, name: string }[]) =>
  dioceses.map(({ id, name }) => ({ value: id, label: name }))
