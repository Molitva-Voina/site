<script setup lang="ts">
const { accessToken } = useAuth()
const { tags, pending, failed, reload, create } = useCatalogTags()
const name = ref('')
const error = ref('')
const notice = ref('')
const saving = ref(false)

async function submit() {
  if (!accessToken.value || !name.value.trim() || saving.value || pending.value) return
  saving.value = true
  notice.value = error.value = ''
  try {
    const tag = await create(accessToken.value, name.value.trim())
    name.value = ''
    notice.value = 'Тег «' + tag.name + '» добавлен.'
  }
  catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Не удалось создать тег'
  }
  finally {
    saving.value = false
  }
}
</script>

<template>
  <section class="legacy-card catalog-tags-admin">
    <h3>Теги</h3>
    <p>Сообщества, трансляции, молитвы, книги и чудеса используют общий список. При создании и редактировании выберите от одного до пяти тегов.</p>
    <form class="product-form" @submit.prevent="submit">
      <label><span>Новый тег</span><input v-model="name" required maxlength="60" placeholder="Например, О родителях" :disabled="saving"></label>
      <AppButton type="submit" :disabled="pending || saving || failed || !name.trim()">{{ saving ? 'Добавляем…' : 'Добавить тег' }}</AppButton>
    </form>
    <p v-if="error" class="product-message product-message--error" role="alert">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <p v-if="failed" role="alert">Не удалось загрузить теги. <AppButton variant="secondary" @click="reload">Повторить</AppButton></p>
    <p v-else-if="pending" role="status">Загружаем теги…</p>
    <ul><li v-for="tag in tags" :key="tag.id">{{ tag.name }}</li></ul>
  </section>
</template>

<style scoped>
.catalog-tags-admin { display: grid; gap: 16px; padding: clamp(14px, 3vw, 28px); min-width: 0; overflow-wrap: anywhere; }
.catalog-tags-admin h3 { font-size: 24px; }
.catalog-tags-admin form { display: flex; flex-wrap: wrap; flex-direction: row; align-items: flex-end; gap: 10px; }
.catalog-tags-admin label { flex: 1 1 260px; min-width: 0; max-width: 420px; }
.catalog-tags-admin ul { list-style: none; display: flex; flex-wrap: wrap; gap: 8px; margin: 0; padding: 0; }
.catalog-tags-admin li { padding: 7px 14px; border-radius: 20px; background: #eef1f7; color: #36477e; }
</style>
