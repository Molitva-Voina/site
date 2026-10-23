<script setup lang="ts">
import {
  createPersonalPrayer,
  deletePersonalPrayer,
  getPersonalPrayers,
  updatePersonalPrayer,
  type PersonalPrayerInput,
} from '~/shared/api/prayer-catalog'
import type { PersonalPrayerDto, PersonalPrayerKind } from '~/shared/api/types'

const { accessToken, user } = useAuth()
const items = ref<PersonalPrayerDto[]>([])
const pending = ref(false)
const saving = ref(false)
const errorMessage = ref('')
const notice = ref('')
const openId = ref<string | null>(null)
const dialog = ref<HTMLDialogElement | null>(null)
const editingId = ref<string | null>(null)
const form = reactive<PersonalPrayerInput>({ kind: 'PRAYER', name: '', body: '' })

const allowed = computed(() => Boolean(accessToken.value)
  && (user.value?.accountKind === 'LAYPERSON' || user.value?.accountKind === 'CHURCH'))
const kindLabels: Record<PersonalPrayerKind, string> = {
  PRAYER: 'Молитва',
  AKATHIST: 'Акафист',
  MOLEBEN: 'Молебен',
}
const grouped = computed(() => (Object.keys(kindLabels) as PersonalPrayerKind[]).map(kind => ({
  kind,
  name: kind === 'PRAYER' ? 'Мои молитвы' : kind === 'AKATHIST' ? 'Мои акафисты' : 'Мои молебны',
  items: items.value.filter(item => item.kind === kind),
})).filter(group => group.items.length))

const load = async () => {
  if (!accessToken.value || !allowed.value) {
    items.value = []
    return
  }
  pending.value = true
  errorMessage.value = ''
  try { items.value = await getPersonalPrayers(accessToken.value) }
  catch (error) { errorMessage.value = error instanceof Error ? error.message : 'Не удалось загрузить личный молитвослов' }
  finally { pending.value = false }
}

const openCreate = (kind: PersonalPrayerKind = 'PRAYER') => {
  editingId.value = null
  Object.assign(form, { kind, name: '', body: '' })
  dialog.value?.showModal()
}

const openEdit = (item: PersonalPrayerDto) => {
  editingId.value = item.id
  Object.assign(form, { kind: item.kind, name: item.name, body: item.body })
  dialog.value?.showModal()
}

const save = async () => {
  if (!accessToken.value || saving.value) return
  saving.value = true
  errorMessage.value = ''
  notice.value = ''
  try {
    const payload = { kind: form.kind, name: form.name.trim(), body: form.body.trim() }
    const saved = editingId.value
      ? await updatePersonalPrayer(accessToken.value, editingId.value, payload)
      : await createPersonalPrayer(accessToken.value, payload)
    const existing = items.value.findIndex(item => item.id === saved.id)
    if (existing === -1) items.value.push(saved)
    else items.value.splice(existing, 1, saved)
    notice.value = editingId.value ? 'Текст обновлён.' : 'Текст добавлен в личный молитвослов.'
    dialog.value?.close()
  }
  catch (error) { errorMessage.value = error instanceof Error ? error.message : 'Не удалось сохранить текст' }
  finally { saving.value = false }
}

const remove = async (item: PersonalPrayerDto) => {
  if (!accessToken.value || !window.confirm(`Удалить «${item.name}» из личного молитвослова?`)) return
  errorMessage.value = ''
  try {
    await deletePersonalPrayer(accessToken.value, item.id)
    items.value = items.value.filter(value => value.id !== item.id)
    if (openId.value === item.id) openId.value = null
    notice.value = 'Текст удалён.'
  }
  catch (error) { errorMessage.value = error instanceof Error ? error.message : 'Не удалось удалить текст' }
}

watch([accessToken, allowed], load, { immediate: true })
</script>

<template>
  <section v-if="allowed" class="personal-prayers" aria-labelledby="personal-prayers-title">
    <header>
      <div><p>только для вас</p><h2 id="personal-prayers-title">Личный молитвослов</h2><span>Добавляйте свои молитвы, акафисты и молебны. Они видны только в вашем аккаунте.</span></div>
      <AppButton @click="openCreate()">Добавить текст</AppButton>
    </header>
    <p v-if="notice" class="product-message product-message--success" role="status">{{ notice }}</p>
    <p v-if="errorMessage" class="product-message product-message--error" role="alert">{{ errorMessage }}</p>
    <div v-if="pending" class="product-state"><span class="product-spinner" /> Загружаем личные тексты…</div>
    <div v-else-if="!items.length" class="personal-prayers__empty">Здесь пока пусто. Добавьте текст вручную — например, приходской молебен или свой акафист.</div>
    <div v-else class="personal-prayers__groups">
      <section v-for="group in grouped" :key="group.kind">
        <h3>{{ group.name }} <span>{{ group.items.length }}</span></h3>
        <article v-for="item in group.items" :key="item.id" class="personal-prayers__item">
          <button type="button" class="personal-prayers__title" @click="openId = openId === item.id ? null : item.id"><span>{{ item.name }}</span><strong>{{ openId === item.id ? '×' : 'Читать' }}</strong></button>
          <div v-if="openId === item.id" class="personal-prayers__body">
            <div v-if="item.bodyHtml" class="prayer-rich-text" v-html="item.bodyHtml" />
            <div v-else>{{ item.body }}</div>
            <footer><AppButton variant="secondary" @click="openEdit(item)">Изменить</AppButton><AppButton variant="danger" @click="remove(item)">Удалить</AppButton></footer>
          </div>
        </article>
      </section>
    </div>
  </section>

  <dialog ref="dialog" class="personal-prayers__dialog" aria-labelledby="personal-prayer-dialog-title">
    <form @submit.prevent="save">
      <header><div><p>личный молитвослов</p><h2 id="personal-prayer-dialog-title">{{ editingId ? 'Изменить текст' : 'Добавить текст' }}</h2></div><button type="button" aria-label="Закрыть" :disabled="saving" @click="dialog?.close()">×</button></header>
      <label><span>Тип</span><select v-model="form.kind" required><option value="PRAYER">Молитва</option><option value="AKATHIST">Акафист</option><option value="MOLEBEN">Молебен</option></select></label>
      <label><span>Название</span><input v-model="form.name" maxlength="200" required placeholder="Например, Молебен о путешествующих"></label>
      <label><span>Полный текст</span><textarea v-model="form.body" maxlength="200000" rows="16" required placeholder="Вставьте текст целиком"></textarea></label>
      <footer><AppButton variant="secondary" :disabled="saving" @click="dialog?.close()">Отмена</AppButton><AppButton type="submit" :disabled="saving || !form.name.trim() || !form.body.trim()">{{ saving ? 'Сохраняем…' : 'Сохранить' }}</AppButton></footer>
    </form>
  </dialog>
</template>

<style scoped>
.personal-prayers { margin-bottom: 1.5rem; padding: clamp(1.1rem, 3vw, 1.8rem); border: 1px solid var(--border-accent); border-radius: 1.35rem; background: color-mix(in srgb, var(--bg-surface) 92%, var(--accent)); }
.personal-prayers > header { display: flex; align-items: flex-end; justify-content: space-between; gap: 1rem; }
.personal-prayers header p, .personal-prayers__dialog header p { margin: 0 0 .3rem; color: var(--accent); font-size: .7rem; font-weight: 800; letter-spacing: .13em; text-transform: uppercase; }
.personal-prayers h2, .personal-prayers h3, .personal-prayers__dialog h2 { margin: 0; }
.personal-prayers header span { display: block; max-width: 48rem; margin-top: .35rem; color: var(--text-secondary); line-height: 1.5; }
.personal-prayers__empty { margin-top: 1rem; padding: 1rem; border-radius: .9rem; background: var(--bg-raised); color: var(--text-secondary); }
.personal-prayers__groups { display: grid; gap: 1rem; margin-top: 1.25rem; }
.personal-prayers__groups > section { display: grid; gap: .55rem; }
.personal-prayers__groups h3 { font-size: 1rem; }
.personal-prayers__groups h3 span { color: var(--text-secondary); font-size: .75rem; }
.personal-prayers__item { overflow: hidden; border: 1px solid var(--border-default); border-radius: .9rem; background: var(--bg-surface); }
.personal-prayers__title { width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: .9rem 1rem; border: 0; background: transparent; color: var(--text-primary); text-align: left; cursor: pointer; }
.personal-prayers__title strong { color: var(--accent); font-size: .75rem; }
.personal-prayers__body { padding: 1rem; border-top: 1px solid var(--border-default); white-space: pre-wrap; line-height: 1.75; }
.personal-prayers__body footer { display: flex; gap: .6rem; margin-top: 1rem; }
.personal-prayers__dialog { width: min(720px, calc(100vw - 2rem)); max-height: calc(100vh - 2rem); padding: 0; border: 1px solid var(--border-default); border-radius: 1.2rem; background: var(--bg-surface); color: var(--text-primary); }
.personal-prayers__dialog::backdrop { background: rgba(0, 0, 0, .66); }
.personal-prayers__dialog form { display: grid; gap: 1rem; padding: 1.25rem; }
.personal-prayers__dialog header, .personal-prayers__dialog footer { display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
.personal-prayers__dialog header > button { border: 0; background: transparent; color: var(--text-primary); font-size: 1.7rem; cursor: pointer; }
.personal-prayers__dialog label { display: grid; gap: .4rem; font-weight: 700; }
.personal-prayers__dialog input, .personal-prayers__dialog select, .personal-prayers__dialog textarea { width: 100%; padding: .75rem; border: 1px solid var(--border-default); border-radius: .7rem; background: var(--bg-raised); color: var(--text-primary); font: inherit; }
.personal-prayers__dialog textarea { resize: vertical; line-height: 1.55; }
.personal-prayers__dialog footer { justify-content: flex-end; }
@media (max-width: 680px) { .personal-prayers > header { align-items: stretch; flex-direction: column; } .personal-prayers__body footer { flex-wrap: wrap; } }
</style>
