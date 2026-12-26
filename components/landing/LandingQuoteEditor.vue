<script setup lang="ts">
import { defaultIcon, maxQuotes, maxQuoteLength, quoteError, readSlides } from '~/shared/landing/brand'

const props = defineProps<{ hero: Record<string, unknown>, assetUrl: (id: unknown) => string }>()
const editor = useLandingEditor()
const draft = reactive(readSlides(props.hero))
const uploading = ref(false)
const locked = computed(() => uploading.value || editor.saving.value || editor.publishing.value)
const sharedImage = computed(() => props.assetUrl(draft.iconAssetId) || defaultIcon)
const emit = defineEmits<{ uploading: [value: boolean] }>()
function setUploading(value: boolean) {
  uploading.value = value
  emit('uploading', value)
}
watch(draft, () => editor.setSlides(draft))
const fields = ref<HTMLElement | null>(null)
const grow = (field: HTMLTextAreaElement) => {
  field.style.height = 'auto'
  field.style.height = field.scrollHeight + 4 + 'px'
}
const vGrow = { mounted: grow }
function resize() {
  fields.value?.querySelectorAll('textarea').forEach(grow)
}
onMounted(() => window.addEventListener('resize', resize))
onBeforeUnmount(() => window.removeEventListener('resize', resize))
async function add() {
  if (draft.quotes.length >= maxQuotes) return
  draft.quotes.push({ id: 'slide-' + crypto.randomUUID(), text: '', author: '', reference: '', href: null, iconAssetId: null })
  await nextTick()
  fields.value?.querySelector('article:last-of-type textarea')?.scrollIntoView({ block: 'center' })
  fields.value?.querySelector<HTMLTextAreaElement>('article:last-of-type textarea')?.focus({ preventScroll: true })
}
function remove(index: number) {
  if (draft.quotes.length <= 1) return
  if (draft.quotes[index]?.text && !window.confirm('Удалить слайд ' + (index + 1) + '?')) return
  draft.quotes.splice(index, 1)
}
async function move(index: number, to: number) {
  if (to < 0 || to >= draft.quotes.length) return
  const moved = draft.quotes.splice(index, 1)[0]!
  draft.quotes.splice(to, 0, moved)
  await nextTick()
  fields.value?.querySelectorAll('article')[to]?.scrollIntoView({ block: 'nearest' })
}
</script>

<template>
  <fieldset ref="fields" class="quote-editor" data-editor-dynamic="quotes" :disabled="locked">
    <div class="quote-heading">
      <h1>Цитаты на лендинге</h1>
      <span>Слайдов {{ draft.quotes.length }}</span>
    </div>
    <div class="icon-settings">
      <div class="mode-options" role="radiogroup" aria-label="Иконы для цитат">
        <label><input v-model="draft.sharedIcon" type="radio" name="quote-icons" :value="true">Одна икона для всех</label>
        <label><input v-model="draft.sharedIcon" type="radio" name="quote-icons" :value="false">Своя для каждой цитаты</label>
      </div>
      <LandingIconPicker v-if="draft.sharedIcon" label="Общая икона" :src="sharedImage"
        :custom="Boolean(draft.iconAssetId)" reset="Вернуть исходную" @select="draft.iconAssetId = $event" @uploading="setUploading" />
      <p v-else>Пока для слайда не выбрана своя икона, на нём видна общая.</p>
    </div>
    <article v-for="(quote, index) in draft.quotes" :key="quote.id" :aria-label="'Слайд ' + (index + 1)">
      <header>
        <h2>Слайд {{ index + 1 }}</h2>
        <button type="button" :disabled="!index" :aria-label="'Переместить слайд ' + (index + 1) + ' вверх'" @click="move(index, index - 1)">↑</button>
        <button type="button" :disabled="index === draft.quotes.length - 1" :aria-label="'Переместить слайд ' + (index + 1) + ' вниз'" @click="move(index, index + 1)">↓</button>
        <button type="button" class="remove" :disabled="draft.quotes.length === 1" @click="remove(index)">Удалить</button>
      </header>
      <label>Текст цитаты
        <textarea v-model="quote.text" v-grow rows="2" required :aria-invalid="!quote.text.trim() || quote.text.length > maxQuoteLength"
          placeholder="Введите цитату полностью" @input="grow($event.target as HTMLTextAreaElement)" />
      </label>
      <div class="signature">
        <label>Автор<input v-model="quote.author" maxlength="1000" placeholder="Апостол Павел"></label>
        <label>Писание и стих<input v-model="quote.reference" maxlength="200" placeholder="Еф. 6:14"></label>
      </div>
      <label>Ссылка на источник (необязательно)
        <input v-model.trim="quote.href" type="url" maxlength="2048" placeholder="https://">
      </label>
      <LandingIconPicker v-if="!draft.sharedIcon" :label="'Икона слайда ' + (index + 1)"
        :src="assetUrl(quote.iconAssetId) || sharedImage" :custom="Boolean(quote.iconAssetId)" reset="Использовать общую"
        @select="quote.iconAssetId = $event" @uploading="setUploading" />
      <p v-if="quoteError(quote)" role="alert">{{ quoteError(quote) }}</p>
    </article>
    <button type="button" class="add" :disabled="draft.quotes.length >= maxQuotes" @click="add">+ Добавить слайд</button>
  </fieldset>
</template>

<style scoped>
.quote-editor { position: relative; z-index: 2; display: grid; width: min(940px,100%); min-width: 0; grid-template-columns: minmax(0,1fr); gap: 18px; border: 0; text-align: left; color: var(--primary-darkest); }
.quote-heading, .quote-editor header, .mode-options { display: flex; align-items: center; gap: 10px; }
.quote-heading { justify-content: space-between; flex-wrap: wrap; }
.quote-editor h1 { font: 600 clamp(28px,4vw,40px)/1.15 'Cormorant Garamond', Georgia, serif; }
.quote-heading span, .quote-editor p { font: 500 13px/1.5 'Inter', sans-serif; color: var(--text-medium); }
.icon-settings, .quote-editor article { padding: clamp(14px,3vw,26px); display: grid; gap: 14px; border: 1px solid #d5dced; border-radius: 16px; background: white; box-shadow: var(--shadow-sm); }
.quote-editor h2 { margin: 0 auto 0 0; font: 700 17px/1.3 'Inter', sans-serif; }
.quote-editor label { display: grid; gap: 6px; min-width: 0; font: 600 13px/1.4 'Inter', sans-serif; color: var(--primary-dark); }
.mode-options { flex-wrap: wrap; gap: 12px 26px; }
.mode-options label { display: flex; align-items: center; gap: 8px; cursor: pointer; }
.mode-options input { width: 18px; height: 18px; accent-color: var(--primary); }
.quote-editor input:not([type=radio]), .quote-editor textarea { width: 100%; min-width: 0; border-radius: 8px; padding: 10px 12px; background: #fbfcfe; border: 1px solid #c8d0e1; color: #1a2340; font: 400 16px/1.5 'Inter', sans-serif; }
.quote-editor textarea { min-height: 82px; resize: vertical; font: 500 20px/1.45 Georgia, serif; }
.quote-editor :focus-visible { outline: 2px solid var(--primary-light); outline-offset: 2px; }
.quote-editor article, .quote-editor textarea { scroll-margin-block: 100px 140px; }
.signature { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
.quote-editor header button, .add { padding: 0 12px; min-height: 38px; min-width: 38px; font: 600 18px/1 'Inter', sans-serif; background: #f0f3fb; border: 0; border-radius: 8px; color: var(--primary); cursor: pointer; }
.quote-editor .remove { font-size: 13px; color: #92281e; background: #fff3f1; }
.quote-editor p[role=alert] { color: #92281e; }
.quote-editor button:disabled { opacity: .44; cursor: default; }
.quote-editor button:enabled:hover { box-shadow: inset 0 0 0 1px currentColor; }
.add { font-size: 15px; min-height: 48px; color: #fff; background: var(--primary); }
@media (max-width: 600px) {
  .signature { grid-template-columns: 1fr; }
  .quote-editor header { gap: 4px; }
  .quote-editor h2 { font-size: 15px; }
  .quote-editor header button { padding: 0 8px; }
}
</style>
