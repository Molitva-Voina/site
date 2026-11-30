<script setup lang="ts">
import {
  getPrayerNotificationInbox,
  markAllPrayerNotificationsRead,
  markPrayerNotificationRead,
} from '~/shared/api/notifications'
import type { PrayerNotificationDto } from '~/shared/api/types'

const auth = useAuth()
const root = ref<HTMLElement | null>(null)
const open = ref(false)
const loading = ref(false)
const error = ref('')
const items = ref<PrayerNotificationDto[]>([])
const unreadCount = ref(0)
const toast = ref<PrayerNotificationDto | null>(null)
let pollTimer: ReturnType<typeof setInterval> | undefined
let toastTimer: ReturnType<typeof setTimeout> | undefined
let inboxInitialized = false

const relativeStart = (notification: PrayerNotificationDto) => {
  const raw = notification.payload?.plannedAt
  if (!raw) return notification.body
  const seconds = Math.round((new Date(raw).getTime() - Date.now()) / 1000)
  if (seconds <= -60) return notification.body.replace(/начнётся через 5 минут\.?$/, 'уже началась.')
  if (seconds <= 0) return notification.body.replace(/начнётся через 5 минут\.?$/, 'начинается сейчас.')
  const minutes = Math.max(1, Math.ceil(seconds / 60))
  return notification.body.replace(/через 5 минут/, `через ${minutes} ${minutes === 1 ? 'минуту' : minutes < 5 ? 'минуты' : 'минут'}`)
}

const createdLabel = (value: string) => new Intl.DateTimeFormat('ru-RU', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
}).format(new Date(value))

const refresh = async (showLoading = false) => {
  const token = auth.accessToken.value
  if (!token) return
  if (showLoading) loading.value = true
  try {
    const inbox = await getPrayerNotificationInbox(token)
    if (inboxInitialized) {
      const currentIds = new Set(items.value.map(item => item.id))
      const newest = inbox.items.find(item => !item.readAt && !currentIds.has(item.id))
      if (newest) {
        toast.value = newest
        if (toastTimer) clearTimeout(toastTimer)
        toastTimer = setTimeout(() => { toast.value = null }, 10_000)
      }
    }
    items.value = inbox.items
    unreadCount.value = inbox.unreadCount
    inboxInitialized = true
    error.value = ''
  }
  catch (value) {
    if (showLoading) error.value = value instanceof Error ? value.message : 'Не удалось загрузить уведомления'
  }
  finally {
    loading.value = false
  }
}

const toggle = async () => {
  open.value = !open.value
  if (open.value) await refresh(true)
}

const select = async (notification: PrayerNotificationDto) => {
  const token = auth.accessToken.value
  if (token && !notification.readAt) {
    try {
      const result = await markPrayerNotificationRead(token, notification.id)
      notification.readAt = result.readAt
      unreadCount.value = Math.max(0, unreadCount.value - 1)
    }
    catch {
      // Navigation remains available if acknowledging the notification fails.
    }
  }
  open.value = false
  if (toast.value?.id === notification.id) toast.value = null
  if (notification.actionUrl) await navigateTo(notification.actionUrl)
}

const markAll = async () => {
  const token = auth.accessToken.value
  if (!token || unreadCount.value === 0) return
  const result = await markAllPrayerNotificationsRead(token)
  items.value = items.value.map(item => item.readAt ? item : { ...item, readAt: result.readAt })
  unreadCount.value = 0
}

const handleOutside = (event: PointerEvent) => {
  if (open.value && root.value && !root.value.contains(event.target as Node)) open.value = false
}

watch(() => auth.accessToken.value, (token) => {
  if (pollTimer) clearInterval(pollTimer)
  pollTimer = undefined
  items.value = []
  unreadCount.value = 0
  toast.value = null
  inboxInitialized = false
  if (!token || !import.meta.client) return
  void refresh()
  pollTimer = setInterval(() => void refresh(), 10_000)
}, { immediate: true })

const refreshVisibleInbox = () => {
  if (!document.hidden) void refresh()
}

onMounted(() => {
  document.addEventListener('pointerdown', handleOutside)
  document.addEventListener('visibilitychange', refreshVisibleInbox)
  window.addEventListener('focus', refreshVisibleInbox)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', handleOutside)
  document.removeEventListener('visibilitychange', refreshVisibleInbox)
  window.removeEventListener('focus', refreshVisibleInbox)
  if (pollTimer) clearInterval(pollTimer)
  if (toastTimer) clearTimeout(toastTimer)
})
</script>

<template>
  <div ref="root" class="notification-center">
    <button
      type="button"
      class="notification-center__trigger"
      aria-label="Уведомления"
      :aria-expanded="open"
      @click="toggle"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></svg>
      <span v-if="unreadCount" class="notification-center__badge">{{ unreadCount > 99 ? '99+' : unreadCount }}</span>
    </button>
    <section v-if="open" class="notification-center__panel" aria-label="Центр уведомлений">
      <header>
        <div><strong>Уведомления</strong><small v-if="unreadCount">Новых: {{ unreadCount }}</small></div>
        <button v-if="unreadCount" type="button" @click="markAll">Прочитать все</button>
      </header>
      <p v-if="loading && !items.length" class="notification-center__state">Загружаем…</p>
      <p v-else-if="error" class="notification-center__state notification-center__state--error">{{ error }}</p>
      <p v-else-if="!items.length" class="notification-center__state">Новых уведомлений пока нет.</p>
      <div v-else class="notification-center__list">
        <button
          v-for="notification in items"
          :key="notification.id"
          type="button"
          class="notification-center__item"
          :class="{ 'notification-center__item--unread': !notification.readAt }"
          @click="select(notification)"
        >
          <span class="notification-center__dot" aria-hidden="true" />
          <span><strong>{{ notification.title }}</strong><span>{{ relativeStart(notification) }}</span><small>{{ createdLabel(notification.createdAt) }}</small></span>
        </button>
      </div>
    </section>
    <Transition name="notification-toast">
      <button
        v-if="toast"
        type="button"
        class="notification-center__toast"
        aria-live="polite"
        @click="select(toast)"
      >
        <span class="notification-center__toast-icon" aria-hidden="true">☦</span>
        <span><strong>{{ toast.title }}</strong><small>{{ relativeStart(toast) }}</small></span>
        <span aria-hidden="true">→</span>
      </button>
    </Transition>
  </div>
</template>

<style scoped>
.notification-center { position: relative; }
.notification-center__trigger { position: relative; width: 44px; height: 44px; display: grid; place-items: center; border: 1px solid #e9ebec; border-radius: 50%; background: #fff; color: #405189; cursor: pointer; }
.notification-center__trigger:hover { background: #f3f6f9; }
.notification-center__trigger svg { width: 21px; height: 21px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.notification-center__badge { position: absolute; top: -4px; right: -5px; min-width: 19px; height: 19px; display: grid; place-items: center; padding: 0 5px; border: 2px solid #fff; border-radius: 999px; background: #f06548; color: #fff; font-size: 10px; font-weight: 800; }
.notification-center__panel { position: absolute; z-index: 20; top: calc(100% + 10px); right: 0; width: min(390px, calc(100vw - 24px)); overflow: hidden; border: 1px solid #e9ebec; border-radius: 14px; background: #fff; box-shadow: 0 18px 48px rgba(30, 32, 55, .2); }
.notification-center__panel > header { min-height: 64px; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 16px; border-bottom: 1px solid #e9ebec; }
.notification-center__panel > header div { display: grid; gap: 2px; }
.notification-center__panel > header strong { color: #344054; font-size: 15px; }
.notification-center__panel > header small { color: #878a99; font-size: 11px; }
.notification-center__panel > header button { padding: 6px 0; border: 0; background: transparent; color: #405189; font-size: 12px; font-weight: 700; cursor: pointer; }
.notification-center__list { max-height: min(430px, 62dvh); overflow-y: auto; }
.notification-center__item { position: relative; width: 100%; display: grid; grid-template-columns: 10px minmax(0, 1fr); gap: 10px; padding: 14px 16px; border: 0; border-bottom: 1px solid #f0f1f3; background: #fff; color: #495057; font: inherit; text-align: left; cursor: pointer; }
.notification-center__item:hover { background: #f8f9fa; }
.notification-center__item--unread { background: #f1f3fa; }
.notification-center__dot { width: 7px; height: 7px; margin-top: 6px; border-radius: 50%; background: transparent; }
.notification-center__item--unread .notification-center__dot { background: #405189; }
.notification-center__item > span:last-child { min-width: 0; display: grid; gap: 4px; }
.notification-center__item strong { overflow-wrap: anywhere; color: #344054; font-size: 13px; }
.notification-center__item span span { overflow-wrap: anywhere; font-size: 12px; line-height: 1.45; }
.notification-center__item small { color: #878a99; font-size: 10px; }
.notification-center__state { margin: 0; padding: 28px 18px; color: #878a99; font-size: 13px; text-align: center; }
.notification-center__state--error { color: #b42318; }
.notification-center__toast { position: fixed; z-index: 1250; right: 24px; bottom: 24px; width: min(390px, calc(100vw - 32px)); display: grid; grid-template-columns: 42px minmax(0, 1fr) auto; align-items: center; gap: 12px; padding: 14px 16px; border: 1px solid rgba(64, 81, 137, .16); border-radius: 16px; background: #fff; color: #405189; box-shadow: 0 18px 48px rgba(30, 32, 55, .22); font: inherit; text-align: left; cursor: pointer; }
.notification-center__toast-icon { width: 42px; height: 42px; display: grid; place-items: center; border-radius: 50%; background: #405189; color: #fff; font-size: 21px; }
.notification-center__toast > span:nth-child(2) { min-width: 0; display: grid; gap: 4px; }
.notification-center__toast strong { overflow-wrap: anywhere; color: #344054; font-size: 14px; }
.notification-center__toast small { overflow-wrap: anywhere; color: #667085; font-size: 12px; line-height: 1.4; }
.notification-toast-enter-active, .notification-toast-leave-active { transition: opacity .22s ease, transform .22s ease; }
.notification-toast-enter-from, .notification-toast-leave-to { opacity: 0; transform: translateY(14px); }
@media (max-width: 991px) {
  .notification-center__trigger { width: 48px; height: 48px; border-color: rgba(64, 81, 137, .14); background: rgba(255, 255, 255, .94); box-shadow: 0 8px 24px rgba(56, 65, 74, .14); backdrop-filter: blur(16px); }
  .notification-center__panel { position: fixed; top: 70px; right: 12px; left: 12px; width: auto; max-height: calc(100dvh - 166px); }
  .notification-center__toast { right: 12px; bottom: 104px; width: calc(100vw - 24px); }
}
</style>
