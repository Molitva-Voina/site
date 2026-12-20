<script setup lang="ts">
import type { CommunityMemberDto, CommunityPermissions } from '~/shared/api/types'
import { memberRights, permissionChanges } from '~/shared/community-permissions'

const props = defineProps<{
  members: CommunityMemberDto[]
  pending: boolean
  error: string
  save: (userId: string, changes: Partial<CommunityPermissions>) => Promise<void>
}>()
const listDialog = ref<HTMLDialogElement | null>(null)
const editDialog = ref<HTMLDialogElement | null>(null)
const search = ref('')
const selected = ref<CommunityMemberDto | null>(null)
const draft = ref<Partial<CommunityPermissions>>({})
const saving = ref(false)
const saveError = ref('')
const savedName = ref('')

const matching = computed(() => {
  const query = search.value.trim().toLocaleLowerCase('ru')
  return props.members.filter(member => member.role !== 'OWNER'
    && member.user.displayName.toLocaleLowerCase('ru').includes(query))
})
const changes = computed(() => selected.value ? permissionChanges(selected.value, draft.value) : {})

function open() {
  search.value = ''
  savedName.value = ''
  listDialog.value?.showModal()
}
defineExpose({ open })

async function edit(member: CommunityMemberDto) {
  savedName.value = ''
  saveError.value = ''
  selected.value = member
  draft.value = {}
  for (const { key } of memberRights) draft.value[key] = Boolean(member[key])
  await nextTick()
  editDialog.value?.showModal()
}

async function submit() {
  const member = selected.value
  if (!member || saving.value || !Object.keys(changes.value).length) return
  saving.value = true
  saveError.value = ''
  try {
    await props.save(member.user.id, changes.value)
    savedName.value = member.user.displayName
    editDialog.value?.close()
  }
  catch (error) {
    saveError.value = error instanceof Error ? error.message : 'Не удалось сохранить права'
  }
  finally { saving.value = false }
}
</script>

<template>
  <dialog ref="listDialog" class="product-dialog publishing-dialog" aria-labelledby="publishing-dialog-title">
    <section class="publishing-permissions">
      <header>
        <div><p>участники сообщества</p><h2 id="publishing-dialog-title">Права участников</h2></div>
        <button type="button" aria-label="Закрыть" @click="listDialog?.close()">×</button>
      </header>
      <label class="product-search publishing-permissions__search">
        <span aria-hidden="true">⌕</span>
        <input v-model="search" type="search" placeholder="Найти участника по имени" aria-label="Поиск участника по имени">
      </label>
      <div v-if="pending" class="product-state"><span class="product-spinner" /> Загружаем участников…</div>
      <div v-else-if="matching.length" class="publishing-permissions__list">
        <article v-for="member in matching" :key="member.user.id">
          <div class="rights-summary">
            <strong>{{ member.user.displayName }}</strong>
            <ul>
              <li v-for="right in memberRights" :key="right.key" :class="{ granted: member[right.key] }">
                {{ member[right.key] ? right.yes : right.no }}
              </li>
            </ul>
          </div>
          <AppButton variant="secondary" @click="edit(member)">Права</AppButton>
        </article>
      </div>
      <p v-else class="product-state">{{ search ? 'Участник не найден' : 'Других участников пока нет' }}</p>
      <p v-if="error" class="product-message product-message--error" role="alert">{{ error }}</p>
      <p v-if="savedName" class="rights-saved" role="status">Права участника «{{ savedName }}» сохранены</p>
      <footer><AppButton variant="secondary" @click="listDialog?.close()">Готово</AppButton></footer>
    </section>
  </dialog>
  <dialog ref="editDialog" class="product-dialog rights-editor" aria-labelledby="member-rights-title"
    @cancel="saving && $event.preventDefault()" @close="selected = null">
    <form v-if="selected" class="product-form" @submit.prevent="submit">
      <header>
        <div><p>Права участника</p><h2 id="member-rights-title">{{ selected.user.displayName }}</h2></div>
        <button type="button" aria-label="Закрыть" :disabled="saving" @click="editDialog?.close()">×</button>
      </header>
      <div class="rights-options">
        <label v-for="right in memberRights" :key="right.key" class="rights-option">
          <span>
            {{ right.title }}
            <small v-if="right.key === 'canFulfillPrayerRequests'">Участник сможет удовлетворять прошения от имени сообщества.</small>
          </span>
          <input v-model="draft[right.key]" :disabled="saving" type="checkbox" role="switch" :aria-label="right.title">
        </label>
      </div>
      <p v-if="saveError" class="product-message product-message--error" role="alert">{{ saveError }}</p>
      <footer>
        <AppButton variant="secondary" :disabled="saving" @click="editDialog?.close()">Отмена</AppButton>
        <AppButton type="submit" :disabled="saving || !Object.keys(changes).length">{{ saving ? 'Сохраняем…' : 'Сохранить' }}</AppButton>
      </footer>
    </form>
  </dialog>
</template>

<style scoped>
.rights-summary ul { display: flex; gap: .3rem .6rem; flex-wrap: wrap; padding: 0; margin: .25rem 0 0; list-style: none; }
.rights-summary li { color: var(--text-secondary); font-size: .8rem; line-height: 1.4; }
.rights-summary li.granted { color: var(--accent); font-weight: 700; }
.rights-summary li.granted::before { content: '✓ '; }
.rights-saved { margin: 0; font-size: .9rem; color: var(--accent); overflow-wrap: anywhere; }
.rights-editor { width: min(490px, calc(100vw - 24px)); }
.rights-editor header h2 { overflow-wrap: anywhere; font-size: 1.4rem; }
.rights-editor header p { margin: 0; color: var(--text-secondary); }
.rights-editor .product-form { gap: .5rem; }
.rights-options .rights-option { display: flex; flex-direction: row; font-size: .925rem; line-height: 1.4; justify-content: space-between; align-items: center; gap: 1rem; padding: .95rem 0; cursor: pointer; font-weight: 600; }
.rights-option + .rights-option { border-top: 1px solid var(--border-default); }
.rights-option small { display: block; margin-top: .35rem; font-size: .8rem; font-weight: 400; line-height: 1.45; color: var(--text-secondary); }
.rights-editor .rights-option input[type="checkbox"] { appearance: none; flex: none; box-sizing: border-box; margin: 0; width: 44px; height: 26px; min-height: 0; padding: 3px; border: 0; border-radius: 20px; background: var(--text-secondary); cursor: pointer; }
.rights-option input::before { display: block; content: ''; width: 20px; height: 20px; border-radius: 50%; background: white; }
.rights-editor .rights-option input[type="checkbox"]:checked { background: var(--accent); }
.rights-option input:checked::before { transform: translateX(18px); }
.rights-editor .rights-option input:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
.rights-editor footer { flex-wrap: wrap; }
@media (max-width: 480px) {
  .rights-editor .product-form { padding: 16px; }
  .rights-editor footer .app-button { flex: 1; padding-inline: .5rem; }
  .publishing-dialog header h2 { font-size: 1.45rem; }
}
</style>
