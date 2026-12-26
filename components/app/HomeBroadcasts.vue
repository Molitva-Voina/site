<script setup lang="ts">
import { setPrayerSessionInterest } from '~/shared/api/prayer'
import { online, plural, when, type HomeSession, type HomeCard } from '~/shared/home-discovery'

const props = defineProps<{
  broadcasts: { live: HomeSession[], next: HomeSession[] }
  pending: boolean
  failed: boolean
  requesting: HomeCard | undefined
  popular: boolean
  exact: boolean
  guided: boolean
  now: number
}>()
const emit = defineEmits<{ retry: [], clear: [], interested: [id: string, value: boolean] }>()
const { accessToken, authenticated } = useAuth()
const { requireAuth } = useAuthRequired()
const { canCreateBroadcasts } = useProductAccess()
const { requestPrayerText, openPrayerRequest } = usePrayerRequestDialog()
const changing = ref('')
const error = ref('')
const period = ref(0)
const periods = [
  { value: 0, label: 'В любое время' }, { value: 1, label: 'Утром · 6–12' },
  { value: 2, label: 'Днём · 12–18' }, { value: 3, label: 'Вечером · 18–24' },
  { value: 4, label: 'Ночью · 0–6' },
]
const live = computed(() => props.broadcasts.live.length > 0)
const timed = computed(() => props.broadcasts.next.filter(item => Math.floor(new Date(item.plannedAt!).getHours() / 6) === period.value % 4))
const preferred = computed(() => Boolean(props.guided && period.value && !live.value))
const rows = computed(() => live.value ? props.broadcasts.live.slice(0, 6)
  : (preferred.value && timed.value.length ? timed.value : props.broadcasts.next).slice(0, props.popular ? 3 : 1))
const heading = computed(() => live.value ? 'Сейчас в эфире' : rows.value.length ? (props.popular ? 'Ближайшие трансляции' : 'Ближайшая трансляция') : 'Совместная молитва')

async function interest(session: HomeSession) {
  if (!accessToken.value) {
    requireAuth({ reason: 'Войдите, чтобы отметить участие в трансляции.', action: 'session-interest' })
    return
  }
  if (changing.value) return
  changing.value = session.id
  error.value = ''
  try {
    const result = await setPrayerSessionInterest(accessToken.value, session.id, !session.interested)
    emit('interested', session.id, result.interested)
  }
  catch { error.value = 'Не удалось изменить участие. Попробуйте ещё раз.' }
  finally { changing.value = '' }
}
function request() {
  if (!authenticated.value) {
    requireAuth({ reason: 'Войдите, чтобы запросить совместную молитву.', action: 'prayer-session-create' })
    return
  }
  if (props.requesting) requestPrayerText(props.requesting, props.requesting.category)
  else openPrayerRequest()
}
</script>

<template>
  <section class="home-section home-broadcasts" aria-label="Совместная молитва">
    <div class="home-row-head">
      <h3>{{ heading }}</h3>
      <div class="home-row-controls">
        <button v-if="exact" class="home-reset" type="button" @click="emit('clear')">Убрать выбор <HomeIcon name="close"/></button>
        <NuxtLink v-else to="/broadcasts" aria-label="Все трансляции">Все <HomeIcon name="right"/></NuxtLink>
      </div>
    </div>
    <div v-if="pending" role="status" class="home-placeholder">Проверяем расписание…</div>
    <div v-else-if="failed" class="home-warning" role="alert">Не удалось проверить расписание. <button type="button" @click="emit('retry')">Повторить</button></div>
    <template v-else-if="rows.length">
      <div v-if="guided && !live" class="home-time">
        <AppSelect v-model="period" :options="periods" label="Удобное время" />
        <p v-if="preferred && !timed.length">В выбранное время эфиров нет. Показываем ближайший.</p>
      </div>
      <div class="home-track">
        <article v-for="session in rows" :key="session.id" class="home-session">
          <span class="home-emblem" :data-tint="live ? 'rose' : 'sky'"><HomeIcon :name="live ? 'live' : 'clock'"/></span>
          <div class="home-session-info">
            <small v-if="live" class="home-live">В эфире · {{ plural(online(session), 'участник', 'участника', 'участников') }}</small>
            <small v-else>{{ when(session.plannedAt!, now) }}</small>
            <NuxtLink :to="'/sessions/' + session.id">{{ session.name }}</NuxtLink>
            <CatalogTagLabels :ids="session.tagIds" />
            <span v-if="session.prayer?.name && session.name !== session.prayer.name">{{ session.prayer.name }}</span>
          </div>
          <NuxtLink v-if="live" class="home-action" :to="'/translations?id=' + session.id">Присоединиться</NuxtLink>
          <button v-else class="home-action" type="button" :disabled="Boolean(changing)" :aria-pressed="session.interested === true" @click="interest(session)">
            <HomeIcon v-if="session.interested" name="check"/>{{ session.interested ? 'Вы участвуете' : 'Буду участвовать' }}
          </button>
        </article>
      </div>
      <p v-if="error" role="alert" class="home-warning">{{ error }}</p>
    </template>
    <div v-else class="home-session home-no-live">
      <span class="home-emblem" data-tint="sky"><HomeIcon name="live" /></span>
      <div class="home-session-info">
        <strong>{{ requesting?.name || 'Сейчас нет подходящих трансляций' }}</strong>
        <span>{{ requesting ? 'По этой молитве пока нет прямых и запланированных эфиров.' : popular ? 'Расписание появится, когда будет назначена следующая молитва.' : 'По вашему запросу нет и предстоящих эфиров.' }}</span>
      </div>
      <button v-if="!authenticated || canCreateBroadcasts" type="button" class="home-action" @click="request"><HomeIcon name="plus"/>Запросить молитву</button>
    </div>
  </section>
</template>
