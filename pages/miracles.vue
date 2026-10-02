<script setup lang="ts">
import type { MiracleDto } from '~/shared/api/types'
import { createMiracle, deleteMiracle, getMiracles, getMyMiracles } from '~/shared/api/community'

const { accessToken, authenticated, bootstrapped } = useAuth()
const { hasApprovedReligiousAccount } = useProductAccess()
const miracles = ref<MiracleDto[]>([])
const mine = ref<MiracleDto[]>([])
const loading = ref(true)
const sending = ref(false)
const deletingId = ref('')
const miracleToDelete = ref<MiracleDto | null>(null)
const deleteDialog = ref<HTMLDialogElement | null>(null)
const errorMessage = ref('')
const notice = ref('')
const form = reactive({ title: '', body: '' })
const mineIds = computed(() => new Set(mine.value.map(item => item.id)))

const statusLabel = (status: MiracleDto['status']) => ({
  PENDING: 'На подтверждении',
  PUBLISHED: 'Опубликовано',
  REJECTED: 'Отклонено',
}[status])

const formatDate = (value: string | null) => new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Moscow',
}).format(new Date(value || Date.now()))

const load = async () => {
  loading.value = true
  errorMessage.value = ''
  try {
    const [published, own] = await Promise.all([
      getMiracles(),
      accessToken.value ? getMyMiracles(accessToken.value) : Promise.resolve([]),
    ])
    miracles.value = published
    mine.value = own
  }
  catch (error) { errorMessage.value = error instanceof Error ? error.message : 'Не удалось загрузить свидетельства' }
  finally { loading.value = false }
}

const submit = async () => {
  const title = form.title.trim()
  const body = form.body.trim()
  if (!accessToken.value || sending.value || title.length < 5 || body.length < 30) return
  sending.value = true
  errorMessage.value = ''
  notice.value = ''
  try {
    const created = await createMiracle(accessToken.value, { title, body })
    mine.value.unshift(created)
    if (created.status === 'PUBLISHED') miracles.value.unshift(created)
    form.title = ''
    form.body = ''
    notice.value = created.status === 'PUBLISHED'
      ? 'Свидетельство опубликовано как совершившееся чудо с Божией помощью.'
      : 'Свидетельство отправлено на подтверждение модератору.'
  }
  catch (error) { errorMessage.value = error instanceof Error ? error.message : 'Не удалось отправить свидетельство' }
  finally { sending.value = false }
}

const openDeleteConfirm = (miracle: MiracleDto) => {
  if (!mineIds.value.has(miracle.id)) return
  miracleToDelete.value = miracle
  nextTick(() => deleteDialog.value?.showModal())
}

const closeDeleteConfirm = () => {
  if (!deletingId.value) deleteDialog.value?.close()
}

const confirmDelete = async () => {
  if (!accessToken.value || !miracleToDelete.value || deletingId.value) return
  const id = miracleToDelete.value.id
  deletingId.value = id
  errorMessage.value = ''
  try {
    await deleteMiracle(accessToken.value, id)
    mine.value = mine.value.filter(item => item.id !== id)
    miracles.value = miracles.value.filter(item => item.id !== id)
    notice.value = 'Свидетельство удалено.'
    deleteDialog.value?.close()
  }
  catch (error) { errorMessage.value = error instanceof Error ? error.message : 'Не удалось удалить свидетельство' }
  finally { deletingId.value = '' }
}

watch(accessToken, load, { immediate: true })
useSeoMeta({
  title: 'Чудеса — Молитва Воина',
  description: 'Свидетельства людей о помощи Божией и совершившихся чудесах.',
})
</script>

<template>
  <AppShell title="Чудеса" active="miracles">
    <section class="miracles-page product-page" aria-labelledby="miracles-title">
      <header class="miracles-hero">
        <div><p>с Божией помощью</p><h2 id="miracles-title">Свидетельства о чудесах</h2><span>Истории о помощи, исцелении, укреплении и событиях, за которые хочется поблагодарить Господа.</span></div>
        <span aria-hidden="true">✧</span>
      </header>

      <p v-if="errorMessage" class="product-message product-message--error" role="alert">{{ errorMessage }}</p>
      <p v-if="notice" class="product-message product-message--success" role="status">{{ notice }}</p>

      <form v-if="bootstrapped && authenticated" class="miracle-form product-form" @submit.prevent="submit">
        <header><div><p>поделиться историей</p><h3>Рассказать о чуде</h3></div><span>{{ hasApprovedReligiousAccount ? 'Публикация сразу' : 'После подтверждения' }}</span></header>
        <label><span>Заголовок</span><input v-model="form.title" required minlength="5" maxlength="180" placeholder="Например, Помощь пришла в самый нужный момент"></label>
        <label><span>Свидетельство</span><textarea v-model="form.body" required minlength="30" maxlength="10000" rows="8" placeholder="Расскажите, что произошло и за что вы благодарите Господа" /></label>
        <small v-if="hasApprovedReligiousAccount">Подтверждённые храмы и священнослужители публикуют свидетельства сразу.</small>
        <small v-else>История станет публичной после бережной проверки модератором.</small>
        <footer><AppButton type="submit" :disabled="sending || form.title.trim().length < 5 || form.body.trim().length < 30">{{ sending ? 'Отправляем…' : 'Опубликовать свидетельство' }}</AppButton></footer>
      </form>
      <div v-else-if="bootstrapped" class="miracle-invite"><div><p>ваше свидетельство</p><h3>Хотите поделиться чудом?</h3><span>Войдите, чтобы рассказать свою историю.</span></div><AppButton to="/login">Войти</AppButton></div>

      <section v-if="authenticated && mine.some(item => item.status !== 'PUBLISHED')" class="miracle-own" aria-labelledby="my-miracles-title">
        <header><div><p>ваши публикации</p><h3 id="my-miracles-title">Ожидают решения</h3></div></header>
        <article v-for="item in mine.filter(miracle => miracle.status !== 'PUBLISHED')" :key="item.id">
          <div><span>{{ statusLabel(item.status) }}</span><strong>{{ item.title }}</strong><small v-if="item.moderationReason">Причина: {{ item.moderationReason }}</small></div>
          <AppButton variant="danger" :disabled="Boolean(deletingId)" @click="openDeleteConfirm(item)">Удалить</AppButton>
        </article>
      </section>

      <div v-if="loading" class="product-state"><span class="product-spinner" /> Загружаем свидетельства…</div>
      <section v-else-if="miracles.length" class="miracle-grid" aria-label="Опубликованные чудеса">
        <article v-for="miracle in miracles" :key="miracle.id">
          <header><span aria-hidden="true">✧</span><time :datetime="miracle.publishedAt || miracle.createdAt">{{ formatDate(miracle.publishedAt || miracle.createdAt) }}</time></header>
          <h3>{{ miracle.title }}</h3><p>{{ miracle.body }}</p>
          <footer><div><strong>{{ miracle.author.displayName }}</strong><span v-if="miracle.trustedAuthor">{{ miracle.authorAccountKind === 'CHURCH' ? 'Подтверждённый храм' : 'Священнослужитель' }}</span><span v-else>Подтверждено модератором</span></div><AppButton v-if="mineIds.has(miracle.id)" variant="danger" :disabled="Boolean(deletingId)" @click="openDeleteConfirm(miracle)">Удалить</AppButton></footer>
        </article>
      </section>
      <div v-else class="product-empty-state"><span aria-hidden="true">✧</span><h2>Первое свидетельство ещё впереди</h2><p>Здесь появятся подтверждённые истории о помощи Божией.</p></div>

      <dialog ref="deleteDialog" class="confirm-dialog" aria-labelledby="delete-miracle-title" @close="miracleToDelete = null">
        <form @submit.prevent="confirmDelete">
          <h2 id="delete-miracle-title">Удалить свидетельство?</h2>
          <p>«{{ miracleToDelete?.title }}» будет безвозвратно удалено из вашего списка и публичной страницы.</p>
          <div>
            <AppButton type="button" variant="secondary" :disabled="Boolean(deletingId)" @click="closeDeleteConfirm">Отмена</AppButton>
            <AppButton type="submit" variant="danger" :disabled="Boolean(deletingId)">{{ deletingId ? 'Удаляем…' : 'Удалить' }}</AppButton>
          </div>
        </form>
      </dialog>
    </section>
  </AppShell>
</template>

<style scoped>
.miracles-page { max-width: 1120px; margin: 0 auto; }
.miracles-hero { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2rem; padding: clamp(1.5rem, 4vw, 3rem); border: 1px solid var(--border-accent); border-radius: 1.75rem; background: radial-gradient(circle at 90% 15%, color-mix(in srgb, var(--accent) 24%, transparent), transparent 34%), var(--bg-surface); }
.miracles-hero p, .miracle-form header p, .miracle-own header p { margin: 0; color: var(--accent); font-size: .72rem; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; }
.miracles-hero h2 { margin: .4rem 0 .75rem; overflow-wrap: anywhere; font-size: clamp(2.4rem, 6vw, 4.8rem); line-height: .95; }
.miracles-hero div > span { color: var(--text-secondary); line-height: 1.65; }
.miracles-hero > span { align-self: center; color: var(--accent); font-size: clamp(4rem, 10vw, 8rem); line-height: 1; }
.miracle-form, .miracle-own { display: grid; gap: 1rem; padding: clamp(1.25rem, 3vw, 2rem); border: 1px solid var(--border-default); border-radius: 1.4rem; background: var(--bg-surface); }
.miracle-form > header { display: flex; align-items: start; justify-content: space-between; gap: 1rem; }
.miracle-form h3, .miracle-own h3 { margin: .3rem 0 0; font-size: 1.7rem; }
.miracle-form > header > span { padding: .4rem .65rem; border-radius: 999px; background: color-mix(in srgb, var(--accent) 13%, transparent); color: var(--accent); font-size: .75rem; font-weight: 800; }
.miracle-form small { color: var(--text-secondary); }
.miracle-form footer { display: flex; justify-content: flex-end; }
.miracle-invite { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: 1.25rem; border: 1px dashed var(--border-default); border-radius: 1.25rem; }
.miracle-invite p { margin: 0; color: var(--accent); font-size: .7rem; font-weight: 800; text-transform: uppercase; }
.miracle-invite h3 { margin: .25rem 0; }
.miracle-invite span { color: var(--text-secondary); }
.miracle-own article { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: .9rem 0; border-top: 1px solid var(--border-default); }
.miracle-own article > div { display: grid; gap: .3rem; }
.miracle-own article span { color: var(--accent); font-size: .72rem; font-weight: 800; text-transform: uppercase; }
.miracle-own article small { color: var(--text-secondary); }
.miracle-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(310px, 100%), 1fr)); gap: 1rem; }
.miracle-grid article { display: grid; gap: 1rem; min-width: 0; padding: 1.4rem; border: 1px solid var(--border-default); border-radius: 1.35rem; background: var(--bg-surface); }
.miracle-grid article > header, .miracle-grid article > footer { display: flex; align-items: center; justify-content: space-between; gap: .75rem; }
.miracle-grid article > header span { color: var(--accent); font-size: 1.8rem; }
.miracle-grid article > footer > div { display: grid; gap: .25rem; }
.miracle-grid time, .miracle-grid footer span { color: var(--text-secondary); font-size: .78rem; }
.miracle-grid h3 { margin: 0; overflow-wrap: anywhere; font-size: 1.5rem; }
.miracle-grid p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.7; }
@media (max-width: 640px) { .miracles-hero { grid-template-columns: 1fr; } .miracles-hero > span { display: none; } .miracle-form > header, .miracle-invite { align-items: stretch; flex-direction: column; } }
</style>
