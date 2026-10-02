<script setup lang="ts">
const props = defineProps<{
  error: { statusCode?: number; statusMessage?: string; message?: string };
}>();

const isNotFound = computed(() => props.error.statusCode === 404);
const title = computed(() =>
  isNotFound.value ? "Страница не найдена" : "Не удалось открыть страницу",
);
const description = computed(() =>
  isNotFound.value
    ? "Возможно, адрес изменился или страница была удалена."
    : "Произошла непредвиденная ошибка. Попробуйте вернуться на главную.",
);

const goHome = () => clearError({ redirect: "/" });
</script>

<template>
  <main class="error-page">
    <section>
      <img src="/icons/logo-cross.svg" alt="" width="48" height="64" />
      <p>{{ props.error.statusCode || "Ошибка" }}</p>
      <h1>{{ title }}</h1>
      <span>{{ description }}</span>
      <div>
        <button type="button" @click="goHome">На главную</button>
        <a href="/communities">Сообщества</a>
      </div>
    </section>
  </main>
</template>

<style scoped>
.error-page {
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 1.5rem;
  background: var(--bg-base, #11130f);
  color: var(--text-primary, #f5f1e7);
}
.error-page section {
  width: min(100%, 620px);
  display: grid;
  justify-items: center;
  gap: 1rem;
  padding: clamp(2rem, 6vw, 4rem);
  border: 1px solid var(--border-default, #3d4038);
  border-radius: 1.5rem;
  background: var(--bg-surface, #191c17);
  text-align: center;
}
.error-page p {
  margin: 0;
  color: var(--accent, #c5a55a);
  font-weight: 800;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}
.error-page h1 {
  margin: 0;
  font-size: clamp(2rem, 7vw, 4rem);
  line-height: 1;
}
.error-page span {
  color: var(--text-secondary, #b8b8ae);
  line-height: 1.6;
}
.error-page div {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.75rem;
  margin-top: 0.5rem;
}
.error-page button,
.error-page a {
  padding: 0.8rem 1.1rem;
  border: 1px solid var(--accent, #c5a55a);
  border-radius: 0.7rem;
  background: var(--accent, #c5a55a);
  color: #11130f;
  font: inherit;
  font-weight: 800;
  text-decoration: none;
  cursor: pointer;
}
.error-page a {
  background: transparent;
  color: var(--text-primary, #f5f1e7);
}
</style>
