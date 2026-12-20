import type { CommunityScheduleWindowDto } from '~/shared/api/types'

export interface CommunitySummary {
  id: string
  title: string
  description: string
  membersLabel: string
  city: string
  isLive: boolean
}

export interface CommunityDetail extends CommunitySummary {
  tagIds?: number[]
  coverUrl: string | null
  live: null | {
    id: string
    title: string
    time: string
    participants: number
  }
  scheduleTimezone: string
  scheduleWindows: CommunityScheduleWindowDto[]
  allowComments: boolean
  autoPrayerSchedule: boolean
}
