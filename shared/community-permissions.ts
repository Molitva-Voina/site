import type { CommunityPermissions } from './api/types'

export const memberRights = [
  { key: 'canPublish', title: 'Разрешить публикации', yes: 'Публикации', no: 'Без публикаций' },
  { key: 'canCreatePrayer', title: 'Разрешить проведение молитв', yes: 'Молитвы', no: 'Без молитв' },
  { key: 'canEditSchedule', title: 'Доверить расписание', yes: 'Расписание', no: 'Без расписания' },
  { key: 'canManageSettings', title: 'Доверить настройки', yes: 'Настройки', no: 'Без настроек' },
  { key: 'canFulfillPrayerRequests', title: 'Доверить подтверждение молитв', yes: 'Подтверждение молитв', no: 'Без подтверждения молитв' },
] as const

export function permissionChanges(member: CommunityPermissions, draft: Partial<CommunityPermissions>) {
  const changes: Partial<CommunityPermissions> = {}
  for (const { key } of memberRights) {
    if (draft[key] != null && member[key] !== draft[key]) changes[key] = draft[key]
  }
  return changes
}
