<script setup lang="ts">
const legacyFavicon = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAMAAAAoLQ9TAAAAIGNIUk0AAHomAACAhAAA+gAAAIDoAAB1MAAA6mAAADqYAAAXcJy6UTwAAADYUExURf/////++/755c27rP/76u7epea+nvzwvKh+TOW6l6mDav799PzxwfzqnPrje82eeeK2kvrlfv344uO6l9+vifzvtPz32frrofrfY+/QsNyphfvfZfvur7ODYujYt9uogtqngunZuLKAWf343fvsqvrkgOjCodilff777fzvsdScc9afeF9/wuzGptaeduDj6E50w1yCz9OZcCRWsjRpxUNzzVF7zqpvT7t4S7x5TKtwTyddvipixzZpzkJxykNqtYhbTOfn6SpiyCVZtShfwy5gvTJYoSY+bmRywj0AAAABYktHRACIBR1IAAAAB3RJTUUH6gsWDyEszLKVKwAAACV0RVh0ZGF0ZTpjcmVhdGUAMjAyNi0xMS0yMlQxNTozMzozMyswMDowMNLmoNEAAAAldEVYdGRhdGU6bW9kaWZ5ADIwMjYtMTEtMjJUMTU6MzM6MzMrMDA6MDCjuxhtAAAAKHRFWHRkYXRlOnRpbWVzdGFtcAAyMDI2LTExLTIyVDE1OjMzOjQ0KzAwOjAwO8wOJQAAALFJREFUGNNtj2kTgVAUhs8tZS+ubCGu5aKdlOVKlvD//5GhkTGcb8/zzvvOHIC/hziez3wZQRQFSBWXhVw+XyiW0rwsyZWKXH0jxoBqilIDXOdeotGUWm1VbXe6n82e1h+QYRYlNBpPKJlOCZ3Nk8oMQCeGQXSUNkxLs21imThBx11QslxqdOE6T/ZWfrAmm622C/yVBwBsHx6i4+l0jA7hmQHAhcXX2x3gfrvG7PL7+AMLwhKcvjK25AAAAABJRU5ErkJggg=='

useHead({
  link: [{
    key: 'site-favicon',
    rel: 'icon',
    type: 'image/png',
    href: legacyFavicon,
  }],
})
</script>

<template>
  <NuxtPage />
  <RateLimitDialog />
</template>
