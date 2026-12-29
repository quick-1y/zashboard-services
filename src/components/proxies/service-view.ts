import { proxyMap } from '@/assembly/proxies'
import { useStorage } from '@/composables/use-storage'
import { PROXY_TAB_TYPE } from '@/constant'
import { proxiesTabShow } from '@/store/proxies'
import { computed } from 'vue'

export const preferServers = useStorage('config/service-servers', true)
export const supportsServers = computed(() => {
  const { PROXY: route, AUTO: auto } = proxyMap.value
  return (
    proxyMap.value['По сервисам']?.type.toLowerCase() === 'rematch' &&
    route?.type === 'Selector' &&
    route.all?.length === 2 &&
    route.all.includes('DIRECT') &&
    route.all.includes('AUTO') &&
    auto?.type.toLowerCase() === 'urltest' &&
    !!auto.all
  )
})
export const showServers = computed(
  () =>
    supportsServers.value && preferServers.value && proxiesTabShow.value === PROXY_TAB_TYPE.PROXIES,
)
