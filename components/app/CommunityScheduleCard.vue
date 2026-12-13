<script setup lang="ts">
import type { CommunityScheduleWindowDto } from '~/shared/api/types'

defineProps<{
  day: { weekday: number, label: string, windows: CommunityScheduleWindowDto[] }
}>()

const timeLabel = (minutes: number) => {
  const hours = Math.floor(minutes / 60).toString().padStart(2, '0')
  const rest = (minutes % 60).toString().padStart(2, '0')
  return `${hours}:${rest}`
}
</script>

<template>
  <article class="community-event-card" :class="{ 'community-event-card--empty': !day.windows.length }">
    <p class="community-event-card__time">{{ day.label }}</p>
    <div v-if="day.windows.length" class="community-event-card__windows">
      <div v-for="window in day.windows" :key="window.id">
        <strong>{{ timeLabel(window.startMinute) }}–{{ timeLabel(window.endMinute) }}</strong>
        <span>{{ window.label || window.prayerName || 'Общая молитва' }}</span>
        <small v-if="window.label && window.prayerName && window.label !== window.prayerName">{{ window.prayerName }}</small>
      </div>
    </div>
    <p v-else>Молитва не запланирована</p>
  </article>
</template>
