<template>
  <span
    aria-hidden="true"
    class="brand"
    :class="{ gradient: !custom && title === 'Instagram', canva: !custom && title === 'Canva' }"
    :style="
      brand && (!custom || failed === custom)
        ? { backgroundColor: brand.color, color: brand.ink || '#fff' }
        : undefined
    "
  >
    <img
      v-if="custom && failed !== custom"
      :src="custom"
      alt=""
      referrerpolicy="no-referrer"
      @error="failed = custom"
    />
    <svg
      v-else-if="brand"
      viewBox="0 0 24 24"
      fill="currentColor"
      :fill-rule="brand.even ? 'evenodd' : 'nonzero'"
    >
      <path
        v-for="path in brand.paths"
        :key="path"
        :d="path"
      />
    </svg>
    <GlobeAltIcon v-else-if="title === 'Другие геоблокировки'" />
    <SquaresPlusIcon v-else />
  </span>
</template>

<script setup lang="ts">
import { GlobeAltIcon, SquaresPlusIcon } from '@heroicons/vue/24/outline'
import { computed, ref } from 'vue'
import icons from './service-icons.json'
type Brand = { color: string; ink?: string; paths: string[]; even?: boolean }
const props = defineProps<{ title: string; custom?: string }>()
const failed = ref('')
const brand = computed<Brand | undefined>(() =>
  Object.hasOwn(icons, props.title) ? icons[props.title as keyof typeof icons] : undefined,
)
</script>
<style scoped>
.brand {
  width: 38px;
  height: 38px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: 11px;
  box-shadow: inset 0 0 0 1px #8883;
  background-color: color-mix(in srgb, currentColor 8%, transparent);
}
.brand img {
  height: 100%;
  width: 100%;
  object-fit: contain;
  border-radius: inherit;
}
.brand svg {
  height: 65%;
  width: 65%;
}
.gradient {
  background-image: linear-gradient(35deg, #fba329 2%, #e41b66 44%, #8d41cc 84%);
}
.canva {
  background-image: linear-gradient(130deg, #05bcbf, #4855ec 65%, #8f32d8);
}
@media (max-width: 550px) {
  .brand {
    width: 30px;
    height: 30px;
    border-radius: 8px;
  }
}
</style>
