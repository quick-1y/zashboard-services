<template>
  <VirtualScroller
    :data="rows"
    :size="67"
    :get-item-key="rowKey"
  >
    <template #before>
      <ConnectionCtrl>
        <div class="host-tools">
          <span
            >Хосты <b>{{ groups.length }}</b>
            <span class="max-sm:hidden"> · Подключения {{ renderConnections.length }}</span></span
          >
          <span
            v-if="isPaused"
            class="text-warning"
            >Пауза</span
          >
          <select
            class="select select-xs ml-auto w-auto"
            aria-label="Сортировка хостов"
            v-model="sort"
          >
            <option value="name">По имени</option>
            <option value="speed">По скорости</option>
            <option value="traffic">По трафику</option>
            <option value="count">По количеству</option>
          </select>
          <button
            class="btn btn-ghost btn-xs"
            :disabled="!groups.length"
            @click="expanded = expanded.size ? new Set() : new Set(groups.map((g) => g.label))"
          >
            {{ expanded.size ? 'Свернуть' : 'Раскрыть' }}
          </button>
        </div>
        <div
          v-if="result"
          class="px-3 pb-2 text-sm"
          role="status"
        >
          {{ result }}
        </div>
      </ConnectionCtrl>
    </template>
    <template #default="{ item }: { item: Row }">
      <div
        v-if="item.kind === 'host'"
        class="session host"
        :class="{ opened: expanded.has(item.g.label) }"
      >
        <button
          type="button"
          class="main"
          :aria-expanded="expanded.has(item.g.label)"
          @click="toggle(item.g.label)"
        >
          <ChevronRightIcon class="arrow size-4" />
          <span class="info">
            <span class="headline"
              ><b
                class="truncate"
                :title="item.g.label"
                >{{ item.g.label }}</b
              ><span class="pill">{{ item.g.rows.length }}</span></span
            >
            <span
              class="sub truncate"
              :title="[...item.g.services, ...item.g.exits].join(' · ')"
            >
              <span v-if="item.g.services.size">{{ [...item.g.services].join(', ') }} · </span>
              <span
                :class="item.g.exits.has('DIRECT') && item.g.exits.size === 1 ? '' : 'text-primary'"
                >{{ exits(item.g.exits) }}</span
              >
              <span v-if="item.g.clients.size > 1"> · устройств {{ item.g.clients.size }}</span>
              <span v-if="item.g.ids.length !== item.g.rows.length">
                · активны {{ item.g.ids.length }}</span
              >
            </span>
          </span>
          <span class="stats-pair"
            ><span class="rx">↓ {{ speed(item.g.rx) }}</span
            ><span class="sub">↓ {{ bytes(item.g.down) }}</span></span
          >
          <span class="stats-pair"
            ><span class="tx">↑ {{ speed(item.g.tx) }}</span
            ><span class="sub">↑ {{ bytes(item.g.up) }}</span></span
          >
        </button>
        <button
          class="close"
          :disabled="!item.g.ids.length"
          :aria-label="'Закрыть подключения · ' + item.g.label"
          title="Закрыть показанные подключения хоста"
          @click="closer?.ask(item.g.label, item.g.ids)"
        >
          <XMarkIcon class="size-4" />
        </button>
      </div>
      <div
        v-else
        class="session child"
        :class="{ 'opacity-55': isClosedConnection(item.c) }"
      >
        <button
          type="button"
          class="main"
          @click="handlerInfo(item.c)"
          title="Подробнее"
        >
          <span class="info">
            <span class="headline"
              ><b>{{ access.network(item.c).toUpperCase() }}</b>
              <span class="truncate">{{ access.host(item.c) }}</span></span
            >
            <span class="sub truncate"
              >{{ access.sourceIP(item.c) }} · {{ access.rule(item.c) }} · {{ exitName(item.c)
              }}{{ isClosedConnection(item.c) ? ' · закрыто' : '' }}</span
            >
          </span>
          <span class="stats-pair"
            ><span class="rx"
              >↓ {{ speed(isClosedConnection(item.c) ? 0 : item.c.downloadSpeed) }}</span
            ><span class="sub">↓ {{ bytes(access.download(item.c)) }}</span></span
          >
          <span class="stats-pair"
            ><span class="tx"
              >↑ {{ speed(isClosedConnection(item.c) ? 0 : item.c.uploadSpeed) }}</span
            ><span class="sub">↑ {{ bytes(access.upload(item.c)) }}</span></span
          >
        </button>
        <button
          class="close"
          :disabled="isClosedConnection(item.c)"
          aria-label="Закрыть соединение"
          title="Закрыть соединение"
          @click="closeOne(item.c.id)"
        >
          <XMarkIcon class="size-4" />
        </button>
      </div>
    </template>
  </VirtualScroller>
  <CloseSessions
    ref="closer"
    @result="report"
  />
</template>
<script setup lang="ts">
import { connectionAccessor, isPaused } from '@/assembly/connections'
import VirtualScroller from '../common/VirtualScroller.vue'
import ConnectionCtrl from '../controls/ConnectionCtrl'
import CloseSessions from './CloseSessions.vue'
import { useConnections } from '@/composables/use-connections'
import { useStorage } from '@/composables/use-storage'
import { closeIds } from '@/helper/session-actions'
import { hostname, exitName, summarize } from '@/helper/session-summary'
import { prettyBytesHelper } from '@/helper/utils'
import {
  connectionTabShow,
  isClosedConnection,
  renderConnections,
  showClosedOnly,
} from '@/store/connections'
import { activeUuid } from '@/store/setup'
import type { Connection } from '@/types'
import { ChevronRightIcon, XMarkIcon } from '@heroicons/vue/24/outline'
import { computed, ref, watch, onUnmounted } from 'vue'
const { handlerInfo } = useConnections()
const access = computed(() => {
  void activeUuid.value
  return connectionAccessor()
})
const expanded = ref(new Set<string>())
const closer = ref<InstanceType<typeof CloseSessions>>()
const sort = useStorage('config/service-host-sort', 'name')
const bytes = (value: number) => prettyBytesHelper(value, { maximumFractionDigits: 1 })
const speed = (value: number) => (value > 0 ? bytes(value) + '/с' : '—')
const exits = (names: Set<string>) =>
  names.size > 1 ? 'Маршрутов ' + names.size : names.has('DIRECT') ? 'Напрямую' : [...names][0]
const groups = computed(() => {
  const list = summarize(renderConnections.value, hostname, isClosedConnection)
  const weight = (g: (typeof list)[number]) =>
    sort.value === 'count'
      ? g.rows.length
      : sort.value === 'speed'
        ? g.rx + g.tx
        : sort.value === 'traffic'
          ? g.down + g.up
          : 0
  return list.sort((a, b) => weight(b) - weight(a) || a.label.localeCompare(b.label))
})
type Row =
  { kind: 'host'; g: ReturnType<typeof summarize>[number] } | { kind: 'detail'; c: Connection }
const rows = computed(() => {
  const result: Row[] = []
  for (const g of groups.value) {
    result.push({ kind: 'host', g })
    if (expanded.value.has(g.label)) {
      for (const c of g.rows) result.push({ kind: 'detail', c })
    }
  }
  return result
})
const rowKey = (item: unknown) => {
  const row = item as Row
  return row.kind === 'host' ? 'host:' + row.g.label : 'id:' + row.c.id
}
function toggle(label: string) {
  if (expanded.value.has(label)) expanded.value.delete(label)
  else expanded.value.add(label)
}
watch([connectionTabShow, showClosedOnly, activeUuid], () => expanded.value.clear())
watch(groups, (next) => {
  if (!expanded.value.size) return
  const labels = new Set(next.map((g) => g.label))
  for (const label of expanded.value) if (!labels.has(label)) expanded.value.delete(label)
})
const result = ref('')
let timer = 0
function report(text: string) {
  result.value = text
  clearTimeout(timer)
  timer = window.setTimeout(() => (result.value = ''), 3500)
}
async function closeOne(id: string) {
  const backend = activeUuid.value
  const message = await closeIds([id], backend)
  if (backend === activeUuid.value) report(message)
}
onUnmounted(() => clearTimeout(timer))
</script>
<style scoped>
.host-tools,
.session,
.main,
.headline {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.host-tools {
  font-size: 12px;
  padding: 0 10px 7px;
  font-variant-numeric: tabular-nums;
}
.session {
  padding: 0 8px;
  gap: 5px;
  font-size: 14px;
}
.main {
  flex: 1;
  text-align: left;
  cursor: pointer;
  padding: 9px 5px;
}
.info {
  flex: 1;
  min-width: 0;
  display: grid;
  gap: 2px;
}
.headline b {
  font-weight: 550;
}
.pill {
  display: inline-flex;
  font-size: 11px;
  font-weight: 600;
  background: color-mix(in srgb, currentColor 8%, transparent);
  border-radius: 8px;
  padding: 1px 6px;
}
.sub {
  display: block;
  font-size: 12px;
  opacity: 0.72;
}
.stats-pair {
  display: grid;
  gap: 2px;
  min-width: 102px;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  text-align: right;
}
.rx {
  color: color-mix(in srgb, #15bb94 65%, var(--color-base-content));
}
.tx {
  color: color-mix(in srgb, #698bff 60%, var(--color-base-content));
}
.arrow {
  opacity: 0.55;
}
.opened .arrow {
  transform: rotate(90deg);
}
.opened {
  background: color-mix(in srgb, var(--color-primary) 7%, transparent);
}
.child {
  margin-left: 21px;
  border-left: 2px solid color-mix(in srgb, var(--color-primary) 40%, transparent);
  font-size: 12px;
}
.close {
  display: grid;
  place-items: center;
  cursor: pointer;
  min-width: 30px;
  min-height: 36px;
  border-radius: 10px;
  opacity: 0.6;
}
.close:hover {
  color: var(--color-error);
  opacity: 1;
}
.close:disabled {
  visibility: hidden;
}
@media (hover: hover) {
  .session:hover {
    background: color-mix(in srgb, currentColor 4%, transparent);
  }
}
@media (max-width: 640px) {
  .session {
    padding: 0 4px;
    gap: 0;
    font-size: 13px;
  }
  .main {
    display: grid;
    grid-template-columns: 16px repeat(2, minmax(0, 1fr));
    gap: 4px;
    padding: 8px 0;
  }
  .info {
    grid-column: 2/4;
  }
  .child {
    margin-left: 8px;
  }
  .child .info {
    grid-column: 1/4;
    padding-left: 6px;
  }
  .stats-pair {
    grid-column: 2;
    min-width: 0;
    text-align: left;
    display: flex;
    flex-wrap: wrap;
    column-gap: 4px;
    font-size: 11px;
  }
  .stats-pair:last-child {
    grid-column: 3;
  }
  .stats-pair .sub {
    font-size: 11px;
  }
  .host-tools {
    gap: 4px;
    padding-inline: 8px;
  }
}
</style>
