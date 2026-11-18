<script setup lang="ts">
import type { Broadcast } from '~/composables/useLandingData'

defineProps<{ broadcast: Broadcast }>()
</script>

<template>
  <article class="broadcast-card" data-editor-dynamic="broadcast">
    <LandingMedia
      class="broadcast-card__image"
      :src="broadcast.image"
      fallback="/images/broadcast-1.png"
      :alt="`Трансляция: ${broadcast.title}`"
      :width="405"
      :height="180"
    />
    <div class="broadcast-card__body">
      <div class="broadcast-card__status">
        <span><i /> В эфире</span>
        <time>Идёт уже {{ broadcast.elapsed }}</time>
      </div>
      <div>
        <h3>{{ broadcast.title }}</h3>
        <p v-if="broadcast.church" class="meta"><img src="/icons/church-cross.svg" alt="" width="14" height="14"><span>{{ broadcast.church }}</span></p>
      </div>
      <footer>
        <span class="meta"><img src="/icons/users.svg" alt="" width="16" height="16"><span>{{ broadcast.viewers }} молятся</span></span>
        <BaseButton :href="broadcast.href">Присоединиться</BaseButton>
      </footer>
    </div>
  </article>
</template>
