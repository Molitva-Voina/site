import { apiRequest, authHeaders } from './client'
import type { PrayerNotificationDto } from './types'

export interface PrayerNotificationInboxDto {
  items: PrayerNotificationDto[]
  unreadCount: number
}

export const getPrayerNotificationInbox = async (accessToken: string, limit = 20) => {
  const response = await apiRequest<PrayerNotificationInboxDto>('/api/v1/sessions/notifications/inbox', {
    query: { limit },
    headers: authHeaders(accessToken),
  })
  return response.data
}

export const markPrayerNotificationRead = async (accessToken: string, notificationId: string) => {
  const response = await apiRequest<{ id: string, readAt: string }>(
    `/api/v1/sessions/notifications/${encodeURIComponent(notificationId)}/read`,
    { method: 'POST', headers: authHeaders(accessToken) },
  )
  return response.data
}

export const markAllPrayerNotificationsRead = async (accessToken: string) => {
  const response = await apiRequest<{ updatedCount: number, readAt: string }>(
    '/api/v1/sessions/notifications/read-all',
    { method: 'POST', headers: authHeaders(accessToken) },
  )
  return response.data
}
