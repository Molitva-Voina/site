<script setup lang="ts">
import type { LandingQuote } from '~/shared/landing/brand'

const props = defineProps<{ quotes: LandingQuote[] }>()
const emit = defineEmits<{ change: [index: number] }>()
const current = ref(0)
const verse = computed(() => props.quotes[current.value] || props.quotes[0]!)
const multiple = computed(() => props.quotes.length > 1)
const top = ref<HTMLElement | null>(null)
let observer: IntersectionObserver | undefined
let visible = true
const direction = ref(1)
const paused = ref(false)
const moving = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
let gesture: { id: number, x: number, y: number } | null = null

function markerLabel(quote: LandingQuote, index: number) {
  const verseNumber = /^Еф\. 6:(\d+)$/.exec(quote.reference)?.[1]
  return verseNumber ? 'Стих ' + verseNumber : 'Цитата ' + (index + 1)
}
function restart() {
  clearTimeout(timer)
  if (multiple.value && visible && !paused.value && !document.hidden && !gesture) timer = setTimeout(() => step(1), 4000)
}
function step(delta: number) {
  if (delta && multiple.value) {
    direction.value = Math.sign(delta)
    moving.value = true
    current.value = (current.value + delta + props.quotes.length) % props.quotes.length
    emit('change', current.value)
  }
  restart()
}
function toggle() {
  paused.value = !paused.value
  restart()
}
function start(event: PointerEvent) {
  if (!multiple.value || !event.isPrimary || event.button !== 0) return
  gesture = { id: event.pointerId, x: event.clientX, y: event.clientY }
  const target = event.currentTarget as HTMLElement
  if (target.hasPointerCapture?.(event.pointerId) === false) {
    try { target.setPointerCapture(event.pointerId) }
    catch { /* The browser may already have taken over the gesture. */ }
  }
  clearTimeout(timer)
}
function finish(event: PointerEvent) {
  if (!gesture || event.pointerId !== gesture.id) return
  const dx = event.clientX - gesture.x
  const dy = event.clientY - gesture.y
  gesture = null
  if (event.type === 'pointerup' && Math.abs(dx) >= 36 && Math.abs(dx) > Math.abs(dy) * 1.3) step(dx < 0 ? 1 : -1)
  else restart()
}
watch(() => props.quotes, () => {
  current.value = 0
  emit('change', 0)
  restart()
})
onMounted(() => {
  // Do not move the page under a reader who has scrolled into a long passage or past the hero.
  if (top.value && typeof IntersectionObserver === 'function') {
    observer = new IntersectionObserver(([entry]) => {
      visible = Boolean(entry?.isIntersecting)
      restart()
    })
    observer.observe(top.value)
  }
  restart()
  document.addEventListener('visibilitychange', restart)
})
onBeforeUnmount(() => {
  observer?.disconnect()
  clearTimeout(timer)
  document.removeEventListener('visibilitychange', restart)
})
</script>

<template>
  <div class="scripture" role="region" aria-label="Цитаты"
    :aria-roledescription="multiple ? 'Карусель' : undefined" :tabindex="multiple ? 0 : undefined" @keydown.left.prevent="step(-1)" @keydown.right.prevent="step(1)">
    <div ref="top" class="verse-top" aria-hidden="true" />
    <div :aria-live="paused ? 'polite' : 'off'" aria-atomic="true">
      <h1 class="hero-title" :class="{ 'slide-back': direction < 0, moving }"
        @pointerdown="start" @pointerup="finish" @pointercancel="finish" @lostpointercapture="finish">
        <span :key="verse.id" class="active">{{ verse.text }}</span>
      </h1>
      <p v-if="verse.author || verse.reference" class="epistle-source">
        <span v-if="verse.author">{{ verse.author }}</span>
        <a v-if="verse.href && verse.reference" :href="verse.href" target="_blank" rel="noopener noreferrer">{{ verse.reference }}</a>
        <span v-else-if="verse.reference">{{ verse.reference }}</span>
      </p>
    </div>
    <div v-if="multiple" class="verse-controls">
      <button type="button" aria-label="Предыдущий стих" @click="step(-1)">
        <svg viewBox="0 0 24 24"><path d="m15 6-6 6 6 6"/></svg>
      </button>
      <template v-if="quotes.length <= 5">
        <button v-for="(item, index) in quotes" :key="item.id" class="verse-marker" type="button"
          :aria-current="index === current ? 'step' : undefined" :aria-label="markerLabel(item, index)" @click="step(index - current)" />
      </template>
      <span v-else class="verse-counter">{{ current + 1 }} из {{ quotes.length }}</span>
      <button type="button" aria-label="Следующий стих" @click="step(1)">
        <svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>
      </button>
      <button class="verse-pause" type="button" :aria-label="paused ? 'Продолжить смену стихов' : 'Приостановить смену стихов'" @click="toggle">
        <svg viewBox="0 0 24 24"><path v-if="paused" d="M7 5v14l11-7z"/><path v-else d="M8 6v12m8-12v12"/></svg>
      </button>
    </div>
  </div>
</template>

<style scoped>
.scripture { min-width: 0; --shift: 42px; }
.scripture:focus-visible { outline: 2px solid var(--primary); outline-offset: 6px; border-radius: 6px; }
.scripture .hero-title {
  display: grid;
  align-items: center;
  min-height: 3.48em;
  white-space: pre-line;
  padding: .08em 0;
  margin: 0;
  font: 600 clamp(29px, 3vw, 42px)/1.16 'Cormorant Garamond', Georgia, serif;
  color: var(--primary-darkest);
  text-wrap: pretty;
  overflow-wrap: anywhere;
  cursor: grab;
  user-select: none;
  touch-action: pan-y pinch-zoom;
}
.hero-title:active { cursor: grabbing; }
.hero-title.slide-back { --shift: -42px; }
.verse-top { height: 1px; }
.verse-counter { padding-inline: 8px; font-size: 14px; color: var(--primary-dark); font-variant-numeric: tabular-nums; }
.hero-title span { display: block; min-width: 0; }
.hero-title.moving .active { animation: verse-arrive .42s ease both; }
@keyframes verse-arrive { from { opacity: 0; transform: translateX(var(--shift)); } to { opacity: 1; transform: none; } }
.epistle-source { overflow-wrap: anywhere; display: flex; align-items: center; flex-wrap: wrap; gap: 8px 14px; margin: 18px 0 0; color: var(--primary-dark); font-size: 15px; font-weight: 600; }
.epistle-source::before { content: ''; width: 42px; height: 1px; background: var(--accent); }
.epistle-source a { color: var(--primary); font-weight: 500; text-decoration: underline; text-decoration-color: var(--border-nav); text-underline-offset: 4px; }
.epistle-source a:hover { text-decoration-color: currentColor; }
.verse-controls { display: flex; align-items: center; margin: 10px 0 0 -7px; gap: 2px; }
.verse-controls button { display: grid; place-items: center; width: 38px; height: 40px; padding: 0; border: 0; background: transparent; color: var(--primary); cursor: pointer; border-radius: 10px; }
.verse-controls button:hover { background: #4051890d; }
.verse-controls svg { width: 20px; height: 20px; stroke: currentColor; stroke-width: 2; fill: none; stroke-linecap: round; stroke-linejoin: round; }
.verse-controls .verse-marker { width: 28px; }
.verse-marker::after { content: ''; width: 20px; height: 4px; border-radius: 4px; background: var(--border-nav); }
.verse-marker[aria-current]::after { background: var(--primary); }
.verse-pause { margin-left: 6px; }
@media (max-width: 690px) {
  .scripture .hero-title { min-height: 4.72em; font-size: clamp(22px,5.6vw,28px); line-height: 1.18; text-wrap: balance; }
  .epistle-source, .verse-controls { justify-content: center; margin: 10px 0 0; }
  .epistle-source { font-size: 14px; }
  .epistle-source::before { display: none; }
  .verse-controls { margin-top: 5px; }
}
@media (prefers-reduced-motion: reduce) {
  .hero-title.moving span { animation: none; transition: none; transform: none; }
}
</style>
