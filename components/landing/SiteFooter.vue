<script setup lang="ts">
const legalType = ref<'privacy' | 'terms' | null>(null)
const desktopFooter = ref(true)
let footerMediaQuery: MediaQueryList | undefined

const syncFooterMode = (event?: MediaQueryListEvent) => {
  desktopFooter.value = event?.matches ?? footerMediaQuery?.matches ?? true
}

onMounted(() => {
  footerMediaQuery = window.matchMedia('(min-width: 701px)')
  syncFooterMode()
  footerMediaQuery.addEventListener('change', syncFooterMode)
})

onBeforeUnmount(() => {
  footerMediaQuery?.removeEventListener('change', syncFooterMode)
})

const columns = [
  { title: 'Трансляции', links: ['Прямой эфир', 'Расписание', 'Подключить храм', 'Архив трансляций'] },
  { title: 'Сообщества', links: ['Найти группу', 'Записки о здравии', 'Пастырские беседы', 'Помощь храмам'] },
  { title: 'Библиотека', links: ['Молитвослов', 'Псалтирь', 'Священное Писание', 'Акафисты'] },
  { title: 'Контакты', links: ['info@molitvavoina.ru', 'Поддержка прихожан', 'Для епархий', 'Москва, 2026'] },
]
</script>

<template>
  <footer class="site-footer">
    <div class="site-footer__main">
      <div class="site-footer__intro">
        <a class="brand brand--footer" href="#top">
          <span class="brand__mark brand__mark--small"><img src="/icons/logo-cross.svg" alt="" width="16" height="21"></span>
          <strong data-editor-dynamic="brand">Молитва воина Христова</strong>
        </a>
        <p>Священное цифровое соборное пространство, приближающее вековой духовный опыт Церкви к человеку в любой точке мира.</p>
      </div>
      <div class="footer-nav">
        <details v-for="column in columns" :key="column.title" :open="desktopFooter">
          <summary>{{ column.title }}<span aria-hidden="true">＋</span></summary>
          <a v-for="link in column.links" :key="link" href="#">{{ link }}</a>
        </details>
      </div>
    </div>
    <div class="site-footer__bottom">
      <p>© 2026 Молитва воина Христова. Разработано с благословением.</p>
      <div>
        <button type="button" @click="legalType = 'privacy'">Политика конфиденциальности</button>
        <button type="button" @click="legalType = 'terms'">Пользовательское соглашение</button>
      </div>
    </div>
    <LegalDialog v-if="legalType" :open="Boolean(legalType)" :type="legalType" @close="legalType = null" />
  </footer>
</template>
