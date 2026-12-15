<script setup lang="ts">
import type { CommunityDetail } from '~/shared/types/community'
import type { WeeklySchedulePayload } from '~/shared/api/types'
import { weekdays, timezoneOptions } from '~/shared/community-schedule'

const props = defineProps<{
  community: CommunityDetail
  schedulePending: boolean
  scheduleSaveVersion: number
  actionError: string
}>()
const emit = defineEmits<{
  close: []
  saveSchedule: [payload: WeeklySchedulePayload]
}>()
const scheduleDialog = ref<HTMLDialogElement | null>(null)
const close = () => {
  if (!props.schedulePending) emit('close')
}
watch(() => props.scheduleSaveVersion, () => emit('close'))
onBeforeUnmount(() => scheduleDialog.value?.close())

const scheduleFormError = ref('')
const scheduleForm = reactive<{
  timezone: string
  autoPrayerSchedule: boolean
  windows: Array<{ key: string, weekday: number, start: string, end: string, label: string, prayer: { id: string, name: string } | null }>
}>({ timezone: 'Europe/Moscow', autoPrayerSchedule: false, windows: [] })
let scheduleWindowSequence = 0

const minuteToTime = (minutes: number) => `${Math.floor(minutes / 60).toString().padStart(2, '0')}:${(minutes % 60).toString().padStart(2, '0')}`
const timeToMinute = (value: string) => {
  const [hours = 0, minutes = 0] = value.split(':').map(Number)
  return hours * 60 + minutes
}

const scheduleEditorDays = computed(() => weekdays.map(day => ({
  ...day,
  windows: scheduleForm.windows.filter(window => window.weekday === day.value),
})))

const intervalCountLabel = (count: number) => {
  const mod100 = count % 100
  const mod10 = count % 10
  if (mod100 >= 11 && mod100 <= 14) return `${count} интервалов`
  if (mod10 === 1) return `${count} интервал`
  if (mod10 >= 2 && mod10 <= 4) return `${count} интервала`
  return `${count} интервалов`
}

const createScheduleWindowKey = () => {
  scheduleWindowSequence += 1
  return `schedule-window-${Date.now()}-${scheduleWindowSequence}`
}

const addScheduleWindow = (weekday = 1) => {
  const windows = scheduleForm.windows
    .filter(window => window.weekday === weekday)
    .sort((left, right) => timeToMinute(left.start) - timeToMinute(right.start))
  const last = windows.at(-1)
  const nextStart = last ? Math.min(timeToMinute(last.end) + 30, 22 * 60) : 9 * 60
  scheduleForm.windows.push({
    key: createScheduleWindowKey(),
    weekday,
    start: minuteToTime(nextStart),
    end: minuteToTime(nextStart + 60),
    label: '',
    prayer: null,
  })
}

onMounted(() => {
  scheduleForm.autoPrayerSchedule = props.community.autoPrayerSchedule
  scheduleForm.timezone = props.community.scheduleTimezone || 'Europe/Moscow'
  scheduleForm.windows = props.community.scheduleWindows.map(window => ({
    key: window.id,
    weekday: window.weekday,
    start: minuteToTime(window.startMinute),
    end: minuteToTime(window.endMinute % 1440),
    label: window.label || '',
    prayer: window.prayerTextId ? { id: window.prayerTextId, name: window.prayerName || window.label || 'Молитва' } : null,
  }))
  scheduleFormError.value = ''
  scheduleDialog.value?.showModal()
})

const removeScheduleWindow = (key: string) => {
  scheduleForm.windows = scheduleForm.windows.filter(window => window.key !== key)
}

const submitSchedule = () => {
  if (props.schedulePending) return
  scheduleFormError.value = ''
  const windows = scheduleForm.windows.map(window => ({
    weekday: window.weekday,
    startMinute: timeToMinute(window.start),
    endMinute: timeToMinute(window.end) || 1440,
    prayerTextId: window.prayer?.id ?? null,
    label: window.label.trim() || null,
  })).sort((left, right) => left.weekday - right.weekday || left.startMinute - right.startMinute)
  for (let index = 0; index < windows.length; index += 1) {
    const window = windows[index]!
    if (window.endMinute <= window.startMinute) {
      scheduleFormError.value = 'В каждом диапазоне время окончания должно быть позже начала.'
      return
    }
    const previous = windows[index - 1]
    if (previous && previous.weekday === window.weekday && window.startMinute < previous.endMinute) {
      scheduleFormError.value = 'Диапазоны одного дня не должны пересекаться.'
      return
    }
  }
  emit('saveSchedule', { timezone: scheduleForm.timezone, autoPrayerSchedule: scheduleForm.autoPrayerSchedule && windows.length > 0, windows })
}
</script>

<template>
  <dialog ref="scheduleDialog" @cancel.prevent="close" class="product-dialog schedule-dialog" aria-labelledby="schedule-dialog-title">
    <form class="product-form schedule-form" @submit.prevent="submitSchedule">
      <header class="schedule-form__header">
        <div>
          <p>регулярные часы молитвы</p>
          <h2 id="schedule-dialog-title">Редактировать расписание</h2>
          <span>Укажите привычное время молитвы. Посетители увидят эту недельную сетку на странице сообщества.</span>
        </div>
        <button type="button" aria-label="Закрыть" :disabled="props.schedulePending" @click="close">×</button>
      </header>
      <div class="schedule-form__body">
        <label class="schedule-timezone">
          <span>Часовой пояс сообщества</span>
          <select v-model="scheduleForm.timezone" required>
            <option v-if="!timezoneOptions.some(zone => zone.value === scheduleForm.timezone)" :value="scheduleForm.timezone">{{ scheduleForm.timezone }}</option>
            <option v-for="timezone in timezoneOptions" :key="timezone.value" :value="timezone.value">{{ timezone.label }}</option>
          </select>
          <small>Все интервалы будут показаны посетителям в этом часовом поясе.</small>
        </label>

        <label class="community-setting-row">
          <input :checked="scheduleForm.autoPrayerSchedule && !!scheduleForm.windows.length" @change="scheduleForm.autoPrayerSchedule = ($event.target as HTMLInputElement).checked" type="checkbox" role="switch" :disabled="!scheduleForm.windows.length">
          <span><strong>Следовать расписанию</strong><small>Автоматически начинать эфиры каждую неделю по указанному времени.</small></span>
        </label>
        <div class="weekly-schedule-editor">
          <section
            v-for="day in scheduleEditorDays"
            :key="day.value"
            class="weekly-day-editor"
            :class="{ 'weekly-day-editor--active': day.windows.length }"
          >
            <header>
              <div>
                <strong>{{ day.label }}</strong>
                <span>{{ day.windows.length ? intervalCountLabel(day.windows.length) : 'В этот день молитвы нет' }}</span>
              </div>
              <button type="button" @click="addScheduleWindow(day.value)"><span aria-hidden="true">+</span> Добавить время</button>
            </header>

            <div v-if="day.windows.length" class="weekly-day-editor__windows">
              <div v-for="window in day.windows" :key="window.key" class="weekly-window-editor">
                <div class="weekly-window-editor__time">
                  <label><span>Начало</span><input v-model="window.start" type="time" required></label>
                  <i aria-hidden="true">—</i>
                  <label><span>Окончание</span><input v-model="window.end" type="time" required></label>
                </div>
                <div class="weekly-window-editor__details">
                  <SchedulePrayerPicker v-model="window.prayer" />
                  <label class="weekly-window-editor__label">
                    <span>Название эфира <small>необязательно</small></span>
                    <input v-model="window.label" maxlength="100" placeholder="Например, утренняя">
                  </label>
                </div>
                <button
                  class="weekly-window-editor__remove"
                  type="button"
                  :aria-label="`Удалить время в ${day.label.toLocaleLowerCase('ru')}`"
                  title="Удалить интервал"
                  @click="removeScheduleWindow(window.key)"
                >×</button>
              </div>
            </div>
            <button v-else class="weekly-day-editor__empty" type="button" @click="addScheduleWindow(day.value)">
              <span aria-hidden="true">＋</span>
              <span><strong>Добавить молитву</strong><small>Выберите время начала и окончания</small></span>
            </button>
          </section>
        </div>
      </div>
      <div v-if="scheduleFormError || props.actionError" class="schedule-form__messages">
        <p v-if="scheduleFormError" class="product-message product-message--error" role="alert">{{ scheduleFormError }}</p>
        <p v-if="props.actionError" class="product-message product-message--error" role="alert">{{ props.actionError }}</p>
      </div>
      <footer class="schedule-form__footer">
        <span>{{ scheduleForm.windows.length ? intervalCountLabel(scheduleForm.windows.length) : 'Расписание пока пустое' }}</span>
        <AppButton variant="secondary" :disabled="props.schedulePending" @click="close">Отмена</AppButton>
        <AppButton
          type="submit"
          :disabled="props.schedulePending"
        >{{ props.schedulePending ? 'Сохраняем…' : 'Сохранить' }}</AppButton>
      </footer>
    </form>
  </dialog>
</template>
