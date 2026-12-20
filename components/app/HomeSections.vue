<script setup lang="ts">
const { isLaypersonAdministrator } = useProductAccess()
const selectedTag = ref(0)
const sections = computed(() => [
  { icon: 'feed', name: 'Лента', text: 'Новости сообществ', to: '/feed' },
  ...(!isLaypersonAdministrator.value ? [{ icon: 'broadcasts', name: 'Трансляции', text: 'Сейчас в эфире', to: '/broadcasts?active=1' }] : []),
  { icon: 'communities', name: 'Сообщества', text: 'Найти сообщество', to: '/communities' },
  { icon: 'prayerbook', name: 'Молитвослов', text: 'Тексты молитв', to: '/prayer-book' },
  { icon: 'library', name: 'Библиотека', text: 'Книги для чтения', to: '/library' },
])
</script>

<template>
  <section class="home-sections">
    <section class="legacy-card home-search">
      <h2>Поиск по тегам</h2>
      <p>Выберите тему, чтобы найти сообщества, молитвы и книги.</p>
      <CatalogTagSearch v-model="selectedTag" />
    </section>
    <nav aria-label="Быстрые ссылки">
      <NuxtLink v-for="item in sections" :key="item.to" :to="item.to">
        <AppNavIcon :name="item.icon" />
        <span><strong>{{ item.name }}</strong><small>{{ item.text }}</small></span>
      </NuxtLink>
    </nav>
  </section>
</template>

<style scoped>
.home-sections { display: grid; gap: 20px; min-width: 0; }
.home-sections nav { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(188px, 100%), 1fr)); gap: 12px; }
.home-sections a { display: flex; align-items: center; gap: 10px; padding: 16px 12px; border: 1px solid var(--legacy-border); border-radius: 8px; background: var(--legacy-card); color: var(--legacy-primary); }
.home-sections a:hover { border-color: var(--legacy-primary); }
.home-sections a > span:last-child { display: grid; gap: 4px; }
.home-sections a :deep(.legacy-nav-icon) { display: grid; place-items: center; flex: none; width: 40px !important; height: 40px; flex-basis: 40px !important; border-radius: 10px; background: #eef1f7; }
.home-sections strong { font-size: 15px; font-weight: 600; }
.home-sections small { font-size: 12px; color: #5a6278; }
.home-search { padding: clamp(16px, 3vw, 28px); min-width: 0; border-radius: 8px; }
.home-search h2 { font-size: 21px; font-weight: 600; }
.home-search p { margin: 6px 0 16px; font-size: 14px; }
@media (max-width: 580px) {
  .home-sections { gap: 12px; }
  .home-sections nav { gap: 6px; grid-template-columns: 1fr; }
  .home-sections a { padding: 10px 14px; }
  .home-sections a::after { content: '›'; font-size: 20px; margin-left: auto; }
}
</style>
