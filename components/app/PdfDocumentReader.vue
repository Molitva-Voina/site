<script setup lang="ts">
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'

const props = defineProps<{
  src: string
  title: string
}>()

const emit = defineEmits<{ viewed: [] }>()
let viewed = false
const host = ref<HTMLElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const document = shallowRef<PDFDocumentProxy | null>(null)
const pageNumber = ref(1)
const pageCount = ref(0)
const zoom = ref(1)
const expanded = ref(false)
const pending = ref(true)
const rendering = ref(false)
const errorMessage = ref('')

let loadingTask: PDFDocumentProxy['loadingTask'] | null = null
let loadVersion = 0
let renderVersion = 0
let renderTask: RenderTask | null = null
let resizeObserver: ResizeObserver | null = null
let resizeTimer: ReturnType<typeof setTimeout> | null = null
let destroyed = false
let swipeStartX = 0
let swipeStartY = 0
let swipeStartedAt = 0

const pageLabel = computed(() => pageCount.value ? `${pageNumber.value} из ${pageCount.value}` : '—')

const renderPage = async () => {
  if (!document.value || !canvas.value || !host.value || destroyed) return
  const version = ++renderVersion
  renderTask?.cancel()
  rendering.value = true
  errorMessage.value = ''

  try {
    const page = await document.value.getPage(pageNumber.value)
    if (destroyed || version !== renderVersion || !canvas.value || !host.value) return

    const baseViewport = page.getViewport({ scale: 1 })
    const availableWidth = Math.max(280, host.value.clientWidth - 32)
    const fittedScale = Math.min(availableWidth / baseViewport.width, 2)
    const viewport = page.getViewport({ scale: fittedScale * zoom.value })
    // Avoid overflowing smaller tablet canvas buffers on high-DPI screens at 200%.
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2,
      4096 / Math.max(viewport.width, viewport.height), Math.sqrt(12_000_000 / (viewport.width * viewport.height)))
    const context = canvas.value.getContext('2d', { alpha: false })
    if (!context) throw new Error('Браузер не поддерживает отображение страниц PDF.')

    canvas.value.width = Math.floor(viewport.width * pixelRatio)
    canvas.value.height = Math.floor(viewport.height * pixelRatio)
    canvas.value.style.width = `${Math.floor(viewport.width)}px`
    canvas.value.style.height = `${Math.floor(viewport.height)}px`

    renderTask = page.render({
      canvas: canvas.value,
      canvasContext: context,
      viewport,
      transform: pixelRatio === 1 ? undefined : [pixelRatio, 0, 0, pixelRatio, 0, 0],
    })
    await renderTask.promise
    if (!destroyed && version === renderVersion && !viewed) {
      viewed = true
      emit('viewed')
    }
  }
  catch (error) {
    if (destroyed || version !== renderVersion || (error instanceof Error && error.name === 'RenderingCancelledException')) return
    errorMessage.value = 'Не удалось показать страницу. Повторите попытку или откройте файл отдельно.'
  }
  finally {
    if (version === renderVersion) {
      rendering.value = false
      renderTask = null
    }
  }
}

const openPage = async (nextPage: number) => {
  if (!pageCount.value || pending.value) return
  pageNumber.value = Math.max(1, Math.min(pageCount.value, nextPage))
  await nextTick()
  await renderPage()
  host.value?.scrollIntoView({ block: 'start', behavior: 'smooth' })
}

const changeZoom = async (delta: number) => {
  zoom.value = Math.max(.6, Math.min(2, Number((zoom.value + delta).toFixed(1))))
  await renderPage()
}

const setExpanded = async (value: boolean) => {
  expanded.value = value
  window.document.documentElement.classList.toggle('pdf-reader-expanded', value)
  await nextTick()
  await renderPage()
}

const toggleExpanded = () => void setExpanded(!expanded.value)

const loadDocument = async () => {
  if (import.meta.server) return
  const version = ++loadVersion
  ++renderVersion
  renderTask?.cancel()
  rendering.value = false
  pending.value = true
  pageCount.value = 0
  document.value = null
  errorMessage.value = ''
  const previous = loadingTask
  loadingTask = null
  try {
    await previous?.destroy()
    // Both contexts need PDF.js compatibility shims (including Uint8Array.toHex).
    await import('~/shared/pdf-compat')
    const [pdfjs, worker] = await Promise.all([
      import('pdfjs-dist/legacy/build/pdf.mjs'),
      import('~/shared/pdf.worker.mjs?worker&url'),
    ])
    if (destroyed || version !== loadVersion) return
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default
    loadingTask = pdfjs.getDocument({ url: props.src })
    const pdf = await loadingTask.promise
    if (destroyed || version !== loadVersion) return
    document.value = pdf
    pageCount.value = pdf.numPages
    pageNumber.value = 1
    await nextTick()
    await renderPage()
  }
  catch {
    if (!destroyed && version === loadVersion) {
      errorMessage.value = 'Повторите попытку или откройте файл в приложении для чтения PDF.'
    }
  }
  finally {
    if (version === loadVersion) pending.value = false
  }
}

watch(() => props.src, () => {
  viewed = false
  zoom.value = 1
  void loadDocument()
})

const handleKeydown = (event: KeyboardEvent) => {
  if (event.key === 'ArrowLeft' || event.key === 'PageUp') void openPage(pageNumber.value - 1)
  if (event.key === 'ArrowRight' || event.key === 'PageDown') void openPage(pageNumber.value + 1)
}

const handleWindowKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Escape' && expanded.value) void setExpanded(false)
}

const handlePointerDown = (event: PointerEvent) => {
  if (event.pointerType !== 'touch') return
  swipeStartX = event.clientX
  swipeStartY = event.clientY
  swipeStartedAt = Date.now()
  try {
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  }
  catch {
    // Synthetic events and some embedded browsers do not expose pointer capture.
  }
}

const handlePointerUp = (event: PointerEvent) => {
  if (event.pointerType !== 'touch' || !swipeStartedAt || pending.value || rendering.value) return
  const deltaX = event.clientX - swipeStartX
  const deltaY = event.clientY - swipeStartY
  const duration = Date.now() - swipeStartedAt
  swipeStartedAt = 0
  try {
    ;(event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId)
  }
  catch {
    // The pointer may already be released by the browser.
  }

  if (duration > 800 || Math.abs(deltaX) < 54 || Math.abs(deltaX) < Math.abs(deltaY) * 1.2) return
  void openPage(deltaX < 0 ? pageNumber.value + 1 : pageNumber.value - 1)
}

const cancelSwipe = () => {
  swipeStartedAt = 0
}

let lastWidth = 0
const onResize = () => {
  const width = host.value?.clientWidth || 0
  if (width === lastWidth) return
  lastWidth = width
  if (resizeTimer) clearTimeout(resizeTimer)
  resizeTimer = setTimeout(() => void renderPage(), 160)
}

onMounted(() => {
  void loadDocument()
  window.addEventListener('keydown', handleWindowKeydown)
  if (typeof ResizeObserver === 'function' && host.value) {
    resizeObserver = new ResizeObserver(onResize)
    resizeObserver.observe(host.value)
  }
  else window.addEventListener('resize', onResize)
})

onBeforeUnmount(() => {
  destroyed = true
  window.removeEventListener('keydown', handleWindowKeydown)
  window.document.documentElement.classList.remove('pdf-reader-expanded')
  if (resizeTimer) clearTimeout(resizeTimer)
  resizeObserver?.disconnect()
  renderTask?.cancel()
  window.removeEventListener('resize', onResize)
  void loadingTask?.destroy()
})
</script>

<template>
  <section ref="host" class="pdf-reader" :class="{ 'pdf-reader--expanded': expanded }" tabindex="0" :aria-label="`Просмотр книги «${title}»`" @keydown="handleKeydown">
    <header class="pdf-reader__toolbar">
      <div class="pdf-reader__pagination">
        <button type="button" :disabled="pageNumber <= 1 || pending || rendering" aria-label="Предыдущая страница" @click="openPage(pageNumber - 1)">←</button>
        <strong>Страница {{ pageLabel }}</strong>
        <button type="button" :disabled="pageNumber >= pageCount || pending || rendering" aria-label="Следующая страница" @click="openPage(pageNumber + 1)">→</button>
      </div>
      <div class="pdf-reader__tools">
        <div class="pdf-reader__zoom">
          <button type="button" :disabled="!document || zoom <= .6 || pending || rendering" aria-label="Уменьшить масштаб" @click="changeZoom(-.2)">−</button>
          <span>{{ Math.round(zoom * 100) }}%</span>
          <button type="button" :disabled="!document || zoom >= 2 || pending || rendering" aria-label="Увеличить масштаб" @click="changeZoom(.2)">+</button>
        </div>
        <button type="button" class="pdf-reader__expand" :aria-pressed="expanded" @click="toggleExpanded">
          <span aria-hidden="true">{{ expanded ? '×' : '⛶' }}</span>{{ expanded ? 'Свернуть' : 'На весь экран' }}
        </button>
      </div>
    </header>

    <div
      class="pdf-reader__viewport"
      :aria-busy="pending || rendering"
      @pointerdown="handlePointerDown"
      @pointerup="handlePointerUp"
      @pointercancel="cancelSwipe"
    >
      <div v-if="pending" class="pdf-reader__state"><span class="product-spinner" /> Загружаем страницы книги…</div>
      <div v-else-if="errorMessage" class="pdf-reader__state pdf-reader__state--error">
        <strong>Не удалось открыть книгу</strong>
        <span>{{ errorMessage }}</span>
        <button type="button" @click="loadDocument">Повторить попытку</button>
        <a :href="src" target="_blank" rel="noopener">Открыть PDF отдельно</a>
      </div>
      <canvas v-show="!pending && !errorMessage" ref="canvas" />
      <span v-if="rendering && !pending" class="pdf-reader__rendering">Обновляем страницу…</span>
    </div>
  </section>
</template>

<style scoped>
.pdf-reader { overflow: hidden; border: 1px solid var(--border-default); border-radius: 14px; background: var(--bg-interactive); box-shadow: 0 24px 70px rgba(0,0,0,.22); outline: none; }
.pdf-reader--expanded { position: fixed; z-index: 1200; inset: 12px; display: flex; flex-direction: column; border-color: var(--border-accent); background: var(--bg-surface); box-shadow: 0 0 0 100vmax rgba(0,0,0,.78), 0 30px 100px rgba(0,0,0,.68); }
.pdf-reader--expanded .pdf-reader__viewport { min-height: 0; flex: 1; }
:global(html.pdf-reader-expanded) { overflow: hidden; }
.pdf-reader:focus-visible { border-color: var(--accent); box-shadow: 0 0 0 3px rgba(197,165,90,.16), 0 24px 70px rgba(0,0,0,.22); }
.pdf-reader__toolbar { position: sticky; z-index: 2; top: 0; min-height: 64px; display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 10px 14px; border-bottom: 1px solid var(--border-default); background: color-mix(in srgb, var(--bg-raised) 94%, transparent); backdrop-filter: blur(12px); }
.pdf-reader__pagination, .pdf-reader__zoom, .pdf-reader__tools { display: flex; align-items: center; gap: 9px; }
.pdf-reader__toolbar button { width: 40px; height: 40px; display: grid; place-items: center; border: 1px solid var(--border-default); border-radius: 9px; background: var(--action-secondary); color: var(--text-primary); font-size: 18px; font-weight: 800; cursor: pointer; }
.pdf-reader__toolbar .pdf-reader__expand { width: auto; display: inline-flex; gap: 8px; padding: 0 14px; font-size: 12px; }
.pdf-reader__expand > span { color: var(--accent); font-size: 20px; line-height: 1; }
.pdf-reader__toolbar button:hover:not(:disabled) { border-color: var(--accent); color: var(--accent-soft); }
.pdf-reader__toolbar button:disabled { cursor: default; opacity: .4; }
.pdf-reader__pagination strong, .pdf-reader__zoom span { color: var(--text-secondary); font-size: 13px; font-weight: 700; white-space: nowrap; }
.pdf-reader__viewport { min-height: 72vh; position: relative; display: flex; align-items: flex-start; overflow: auto; padding: 16px; background: #25272b; }
.pdf-reader__viewport canvas { flex: none; margin-inline: auto; max-width: none; display: block; background: #fff; box-shadow: 0 10px 36px rgba(0,0,0,.4); }
.pdf-reader__state { margin-inline: auto; min-height: 68vh; display: flex; align-items: center; justify-content: center; gap: 10px; color: #e8ebee; }
.pdf-reader__state--error { flex-direction: column; text-align: center; }
.pdf-reader__state--error strong { color: #fff; font-size: 20px; }
.pdf-reader__state--error button { min-height: 42px; padding: 0 16px; color: #fff; border: 1px solid currentColor; border-radius: 8px; background: transparent; cursor: pointer; }
.pdf-reader__state--error a { min-height: 42px; display: inline-flex; align-items: center; margin-top: 8px; padding: 0 16px; border-radius: 8px; background: var(--accent); color: var(--accent-contrast); font-weight: 700; }
.pdf-reader__rendering { position: absolute; right: 20px; bottom: 20px; padding: 8px 11px; border-radius: 999px; background: rgba(12,13,15,.82); color: #fff; font-size: 11px; }
@media (max-width: 600px) {
  .pdf-reader { height: 76vh; display: flex; flex-direction: column; border-radius: 10px; }
  .pdf-reader--expanded { height: auto; inset: 0; border: 0; border-radius: 0; }
  .pdf-reader__toolbar { position: relative; top: auto; bottom: 0; order: 2; flex: none; align-items: stretch; flex-direction: column; border-top: 1px solid var(--border-default); border-bottom: 0; }
  .pdf-reader__pagination, .pdf-reader__tools { justify-content: space-between; }
  .pdf-reader__zoom { flex: 1; justify-content: space-between; }
  .pdf-reader__expand { flex: none; }
  .pdf-reader__viewport { min-height: 0; order: 1; flex: 1; padding: 10px; touch-action: pan-y pinch-zoom; }
  .pdf-reader__state { min-height: 100%; }
}
</style>
