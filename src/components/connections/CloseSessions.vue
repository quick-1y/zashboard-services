<template>
  <DialogWrapper
    v-model="open"
    title="Закрыть подключения?"
  >
    <p class="text-sm break-all">
      <strong>{{ title }}</strong> · {{ ids.length }}
    </p>
    <p class="mt-2 text-sm opacity-70">
      Будут закрыты только выбранные соединения. Приложения смогут подключиться снова.
    </p>
    <div class="mt-5 flex justify-end gap-2">
      <button
        class="btn btn-sm"
        @click="open = false"
      >
        Отмена
      </button>
      <button
        class="btn btn-sm btn-error"
        :disabled="busy || !ids.length"
        @click="confirm"
      >
        Закрыть {{ ids.length }}
      </button>
    </div>
  </DialogWrapper>
</template>
<script setup lang="ts">
import DialogWrapper from '@/components/common/DialogWrapper.vue'
import { closeIds } from '@/helper/session-actions'
import { activeUuid } from '@/store/setup'
import { ref, watch } from 'vue'
const emit = defineEmits<{ result: [message: string] }>()
const open = ref(false)
const busy = ref(false)
const title = ref('')
const ids = ref<string[]>([])
let backend = ''
watch(activeUuid, () => {
  open.value = false
})
function ask(label: string, targets: string[]) {
  if (!targets.length || busy.value) return
  backend = activeUuid.value
  title.value = label
  ids.value = [...new Set(targets)]
  open.value = true
}
async function confirm() {
  if (busy.value || !open.value || backend !== activeUuid.value) return
  busy.value = true
  open.value = false
  try {
    const message = await closeIds(ids.value, backend)
    if (backend === activeUuid.value) emit('result', message)
  } finally {
    busy.value = false
  }
}
defineExpose({ ask })
</script>
