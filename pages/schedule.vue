<script setup lang="ts">
import { getAllMyCommunities, getCommunitySchedule } from '~/shared/api/community'
import type { CommunityDto, CommunityScheduleDto, CommunityScheduleWindowDto } from '~/shared/api/types'

interface CommunityWeeklySchedule {
  community: CommunityDto
  schedule: CommunityScheduleDto
}

interface ScheduleDayEntry extends CommunityWeeklySchedule {
  windows: CommunityScheduleWindowDto[]
}

const weekdays = [
  { value: 1, label: 'Понедельник' },
  { value: 2, label: 'Вторник' },
  { value: 3, label: 'Среда' },
  { value: 4, label: 'Четверг' },
  { value: 5, label: 'Пятница' },
  { value: 6, label: 'Суббота' },
  { value: 7, label: 'Воскресенье' },
] as const

const { accessToken, authenticated, bootstrapped, bootstrapError, bootstrap } = useAuth()
const selectedCommunityId = ref('all')

const request = await useAsyncData(
  () => `weekly-schedule-${accessToken.value ? 'member' : 'guest'}`,
  async () => {
    if (!accessToken.value) return { communities: [], schedules: [], failedCommunities: 0 }

    const communities = (await getAllMyCommunities(accessToken.value))
      .filter(community => community.membership?.status === 'ACTIVE')
    const results = await Promise.allSettled(communities.map(async community => ({
      community,
      schedule: await getCommunitySchedule(community.id, accessToken.value),
    })))

    return {
      communities,
      schedules: results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []),
      failedCommunities: results.filter(result => result.status === 'rejected').length,
    }
  },
  {
    server: false,
    watch: [accessToken],
    default: () => ({ communities: [], schedules: [], failedCommunities: 0 }),
  },
)

const communities = computed(() => request.data.value.communities)
const visibleSchedules = computed(() => request.data.value.schedules
  .filter(item => selectedCommunityId.value === 'all' || item.community.id === selectedCommunityId.value))
const scheduleDays = computed(() => weekdays.map(day => ({
  ...day,
  entries: visibleSchedules.value.flatMap((item): ScheduleDayEntry[] => {
    const windows = item.schedule.windows.filter(window => window.weekday === day.value)
    return windows.length ? [{ ...item, windows }] : []
  }),
})))
const hasWindows = computed(() => scheduleDays.value.some(day => day.entries.length))

watch(communities, (items) => {
  if (selectedCommunityId.value !== 'all' && !items.some(item => item.id === selectedCommunityId.value)) {
    selectedCommunityId.value = 'all'
  }
})

const communityMark = (community: CommunityDto) => community.name.trim().slice(0, 1).toLocaleUpperCase('ru') || 'М'
const timeLabel = (minutes: number) => {
  const hours = Math.floor(minutes / 60).toString().padStart(2, '0')
  const rest = (minutes % 60).toString().padStart(2, '0')
  return `${hours}:${rest}`
}
const rangesLabel = (count: number) => {
  const mod100 = count % 100
  const mod10 = count % 10
  if (mod100 >= 11 && mod100 <= 14) return `${count} интервалов`
  if (mod10 === 1) return `${count} интервал`
  if (mod10 >= 2 && mod10 <= 4) return `${count} интервала`
  return `${count} интервалов`
}

useSeoMeta({
  title: 'Расписание ваших сообществ — Молитва Воина',
  description: 'Регулярные дни и часы молитвы во всех сообществах, на которые вы подписаны.',
})
</script>

<template>
  <AppShell title="Расписание" active="prayers">
    <section class="product-page schedule-page" aria-labelledby="schedule-page-title">
      <header class="product-page__hero">
        <div>
          <p>ваша неделя</p>
          <h2 id="schedule-page-title">Расписание ваших сообществ</h2>
          <span>Постоянные дни и часы молитвы. Это недельная сетка, а не история прошедших трансляций.</span>
        </div>
      </header>

      <div v-if="request.pending.value" class="product-state" aria-live="polite">
        <span class="product-spinner" /> Собираем расписание…
      </div>
      <div v-else-if="request.error.value" class="product-state product-state--error">
        <strong>Не удалось загрузить расписание</strong>
        <span>{{ request.error.value.message }}</span>
        <AppButton variant="secondary" @click="request.refresh">Повторить</AppButton>
      </div>
      <div v-else-if="!bootstrapped" class="product-empty-state">
        <span class="product-spinner" />
        <h2>Восстанавливаем сессию</h2>
        <p>{{ bootstrapError || 'Проверяем сохранённый вход…' }}</p>
        <AppButton v-if="bootstrapError" variant="secondary" @click="bootstrap">Повторить</AppButton>
      </div>
      <div v-else-if="!authenticated" class="product-empty-state">
        <span aria-hidden="true">◷</span>
        <p>личное расписание</p>
        <h2>Войдите в аккаунт</h2>
        <p>После входа здесь появятся регулярные часы молитвы всех сообществ, в которых вы состоите.</p>
        <AppButton to="/login">Войти</AppButton>
      </div>
      <div v-else-if="!communities.length" class="product-empty-state">
        <span aria-hidden="true"><img src="/icons/logo-cross.svg" alt="" width="34" height="45"></span>
        <p>сообщества</p>
        <h2>Вы пока ни на кого не подписаны</h2>
        <p>Вступите в интересующие сообщества, и их недельное расписание автоматически появится здесь.</p>
        <AppButton to="/communities">Найти сообщество</AppButton>
      </div>
      <template v-else>
        <p v-if="request.data.value.failedCommunities" class="product-message product-message--error" role="status">
          Не удалось загрузить расписание {{ request.data.value.failedCommunities }} сообществ. Доступные расписания показаны ниже.
        </p>

        <div v-if="communities.length > 1" class="schedule-community-filter" aria-label="Фильтр по сообществу">
          <button type="button" :class="{ active: selectedCommunityId === 'all' }" @click="selectedCommunityId = 'all'">Все сообщества</button>
          <button
            v-for="community in communities"
            :key="community.id"
            type="button"
            :class="{ active: selectedCommunityId === community.id }"
            @click="selectedCommunityId = community.id"
          >
            <span aria-hidden="true">{{ communityMark(community) }}</span>{{ community.name }}
          </button>
        </div>

        <div v-if="!hasWindows" class="product-empty-state">
          <span aria-hidden="true">◷</span>
          <p>регулярные часы</p>
          <h2>Расписание пока не заполнено</h2>
          <p>{{ selectedCommunityId === 'all' ? 'Подписанные сообщества ещё не указали постоянные дни и часы молитвы.' : 'Владелец этого сообщества ещё не настроил недельное расписание.' }}</p>
        </div>

        <div v-else class="schedule-groups schedule-groups--weekly">
          <section v-for="day in scheduleDays" :key="day.value" class="schedule-day schedule-day--weekly">
            <header>
              <h3>{{ day.label }}</h3>
              <span v-if="day.entries.length">{{ rangesLabel(day.entries.reduce((sum, entry) => sum + entry.windows.length, 0)) }}</span>
              <span v-else>Нет молитв</span>
            </header>
            <div v-if="day.entries.length" class="schedule-day__list">
              <article v-for="entry in day.entries" :key="entry.community.id" class="weekly-schedule-entry">
                <NuxtLink :to="`/communities/${entry.community.id}`" class="weekly-schedule-entry__community">
                  <span aria-hidden="true">
                    <img v-if="entry.community.avatarUrl" :src="entry.community.avatarUrl" alt="">
                    <b v-else>{{ communityMark(entry.community) }}</b>
                  </span>
                  <strong>{{ entry.community.name }}</strong>
                </NuxtLink>
                <div class="weekly-schedule-entry__ranges">
                  <div v-for="window in entry.windows" :key="window.id">
                    <time>{{ timeLabel(window.startMinute) }}–{{ timeLabel(window.endMinute) }}</time>
                    <span>{{ window.label || window.prayerName || 'Общая молитва' }}</span>
                  </div>
                </div>
                <small>{{ entry.schedule.timezone }}</small>
              </article>
            </div>
            <p v-else class="schedule-day__empty">В этот день сообщества не указали постоянных часов молитвы.</p>
          </section>
        </div>
      </template>
    </section>
  </AppShell>
</template>
