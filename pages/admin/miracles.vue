<script setup lang="ts">
import type { MiracleDto } from '~/shared/api/types'
import { getMiracleModerationQueue, reviewMiracle } from '~/shared/api/community'

const { accessToken, bootstrapped } = useAuth()
const { canModerateMiracles } = useProductAccess()
const miracles = ref<MiracleDto[]>([])
const loading = ref(false)
const busyId = ref('')
const errorMessage = ref('')
const rejectDialog = ref<HTMLDialogElement | null>(null)
const selected = ref<MiracleDto | null>(null)
const rejectionReason = ref('')

const load = async () => {
  if (!accessToken.value || !canModerateMiracles.value) return
  loading.value = true
  errorMessage.value = ''
  try { miracles.value = await getMiracleModerationQueue(accessToken.value) }
  catch (error) { errorMessage.value = error instanceof Error ? error.message : 'Не удалось загрузить очередь чудес' }
  finally { loading.value = false }
}

const decide = async (miracle: MiracleDto, approved: boolean, reason?: string) => {
  if (!accessToken.value || busyId.value) return
  busyId.value = miracle.id
  errorMessage.value = ''
  try {
    await reviewMiracle(accessToken.value, miracle.id, approved, reason)
    miracles.value = miracles.value.filter(item => item.id !== miracle.id)
    rejectDialog.value?.close()
    selected.value = null
    rejectionReason.value = ''
  }
  catch (error) { errorMessage.value = error instanceof Error ? error.message : 'Не удалось сохранить решение' }
  finally { busyId.value = '' }
}

const openReject = (miracle: MiracleDto) => {
  selected.value = miracle
  rejectionReason.value = ''
  rejectDialog.value?.showModal()
}

watch([accessToken, canModerateMiracles], load, { immediate: true })
useSeoMeta({ title: 'Подтверждение чудес — Молитва Воина', robots: 'noindex,follow' })
</script>

<template>
  <AppShell title="Подтверждение чудес" active="moderation" mobile-back-to="/admin/moderation">
    <section v-if="!bootstrapped" class="product-state"><span class="product-spinner" /> Восстанавливаем сессию…</section>
    <section v-else-if="!canModerateMiracles" class="product-empty-state"><span aria-hidden="true">✧</span><h2>Недостаточно прав</h2><p>Очередь доступна модераторам контента.</p></section>
    <ModerationWorkspace
      v-else
      active-section="miracles"
      eyebrow="свидетельства пользователей"
      title="Подтверждение чудес"
      description="После подтверждения история появится в публичном разделе «Чудеса»."
    >
      <section class="review-page">
        <header class="moderation-section-header"><div><p>проверка публикаций</p><h3>Чудеса на подтверждение</h3></div><AppButton variant="secondary" :disabled="loading" @click="load">Обновить</AppButton></header>
        <p v-if="errorMessage" class="product-message product-message--error" role="alert">{{ errorMessage }}</p>
        <div v-if="loading" class="product-state"><span class="product-spinner" /> Загружаем очередь…</div>
        <div v-else-if="miracles.length" class="review-list">
          <article v-for="miracle in miracles" :key="miracle.id">
            <header><span>{{ miracle.author.displayName }}</span><small>ожидает проверки</small></header>
            <h3>{{ miracle.title }}</h3><p>{{ miracle.body }}</p>
            <footer><AppButton variant="secondary" :disabled="Boolean(busyId)" @click="openReject(miracle)">Отклонить</AppButton><AppButton :disabled="Boolean(busyId)" @click="decide(miracle, true)">{{ busyId === miracle.id ? 'Сохраняем…' : 'Подтвердить чудо' }}</AppButton></footer>
          </article>
        </div>
        <div v-else class="product-empty-state"><span aria-hidden="true">✓</span><h2>Очередь пуста</h2><p>Новых свидетельств на проверку нет.</p></div>
      </section>
    </ModerationWorkspace>
    <dialog ref="rejectDialog" class="product-dialog" aria-labelledby="reject-miracle-title">
      <form class="product-form" @submit.prevent="selected && decide(selected, false, rejectionReason.trim())">
        <header><div><p>решение</p><h2 id="reject-miracle-title">Отклонить свидетельство</h2></div><button type="button" aria-label="Закрыть" :disabled="Boolean(busyId)" @click="rejectDialog?.close()">×</button></header>
        <p>{{ selected?.title }}</p><label><span>Причина</span><textarea v-model="rejectionReason" required maxlength="1000" rows="5" /></label>
        <footer><AppButton type="button" variant="secondary" :disabled="Boolean(busyId)" @click="rejectDialog?.close()">Отмена</AppButton><AppButton type="submit" variant="danger" :disabled="Boolean(busyId) || !rejectionReason.trim()">Отклонить</AppButton></footer>
      </form>
    </dialog>
  </AppShell>
</template>

<style scoped>
.review-page { min-width: 0; display: grid; gap: 1rem; }
.review-list { display: grid; gap: 1rem; }
.review-list article { display: grid; gap: .8rem; padding: 1.25rem; border: 1px solid var(--border-default); border-radius: 1.15rem; background: var(--bg-surface); }
.review-list article > header, .review-list article > footer { display: flex; align-items: center; justify-content: space-between; gap: .75rem; }
.review-list article > header span { color: var(--accent); font-size: .75rem; font-weight: 800; text-transform: uppercase; }
.review-list article > header small { color: var(--text-secondary); }
.review-list h3 { margin: 0; font-size: 1.45rem; }
.review-list article p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.65; }
@media (max-width: 640px) { .review-list article > header, .review-list article > footer { align-items: stretch; flex-direction: column; } .review-list article > footer .app-button { width: 100%; } }
</style>
