<script setup lang="ts">
defineProps<{ label: string }>()
</script>

<template>
  <div class="section-divider" aria-hidden="true">
    <span />
    <p>{{ label }}</p>
    <span />
  </div>
</template>
