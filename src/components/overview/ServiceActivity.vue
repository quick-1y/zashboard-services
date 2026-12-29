<template>
  <div class="activity">
    <div class="summary">
      <div class="title">
        <h3>Маршруты</h3>
        <span>{{ isPaused ? 'Пауза' : 'Сейчас' }}</span>
      </div>
      <div
        class="split"
        role="img"
        aria-label="Распределение активных подключений"
      >
        <i
          v-for="r in routes"
          :key="r.title"
          :style="{ background: r.color, flexGrow: r.count }"
        ></i>
      </div>
      <div class="legend">
        <span
          v-for="r in routes"
          :key="r.title"
          ><i :style="{ background: r.color }"></i>{{ r.title }} <b>{{ r.count }}</b></span
        >
      </div>
      <div class="totals">
        <div>
          <b>{{ counts.hosts.size }}</b
          >Хосты
        </div>
        <div>
          <b>{{ counts.clients.size }}</b
          >Устройства
        </div>
        <div>
          <b>{{ counts.tcp }}</b
          >TCP
        </div>
        <div>
          <b>{{ counts.udp }}</b
          >UDP
        </div>
      </div>
      <div class="title">
        <h3>Память Mihomo</h3>
        <span>Пик {{ peak }} · {{ timeSaved }} с</span>
      </div>
      <div class="h-14">
        <SparklineChart
          :data="memoryHistory"
          :window-seconds="timeSaved"
          name="Память"
          color="secondary"
          :tooltip-formatter="tooltip"
        />
      </div>
    </div>
    <div class="leaders">
      <div class="title">
        <h3>Активность</h3>
        <select
          v-model="measure"
          class="select select-xs w-auto"
          aria-label="Показатель активности"
        >
          <option value="speed">Скорость</option>
          <option value="volume">Трафик</option>
          <option value="count">Подключения</option>
        </select>
      </div>
      <SegmentedControl
        v-model="kind"
        :block="true"
        :options="[
          { value: 'host', label: 'Хосты' },
          { value: 'service', label: 'Сервисы' },
          { value: 'device', label: 'Устройства' },
        ]"
      />
      <div
        v-for="row in ranking"
        :key="row.key"
        class="bar-row"
      >
        <div class="row-title">
          <span
            class="truncate"
            :title="row.label"
            >{{ row.label }}</span
          ><b>{{ row.amount }}</b>
        </div>
        <div class="track"><div :style="{ width: row.width + '%' }"></div></div>
      </div>
      <p
        v-if="!ranking.length"
        class="py-4 text-center opacity-60"
      >
        {{ kind === 'service' ? 'Нет подключений с метками сервисов' : 'Нет активных подключений' }}
      </p>
      <p
        v-else
        class="mt-3 text-xs opacity-60"
      >
        Топ-5 по открытым соединениям{{ measure === 'count' ? '' : ' · приём и отдача' }}
      </p>
    </div>
  </div>
</template>
<script setup lang="ts">
import { activeConnections, connectionAccessor, isPaused } from '@/assembly/connections'
import { memoryHistory, timeSaved } from '@/assembly/overview'
import { formatHistoryTooltipParam } from '@/components/charts/chart-tooltip'
import type { ChartTooltipParam } from '@/components/charts/chart-types'
import SparklineChart from '@/components/charts/SparklineChart.vue'
import SegmentedControl from '@/components/common/SegmentedControl.vue'
import { useStorage } from '@/composables/use-storage'
import { hostname, serviceName, exitName, summarize } from '@/helper/session-summary'
import { getIPLabelFromMap } from '@/helper/source-ip'
import { prettyBytesHelper } from '@/helper/utils'
import { computed } from 'vue'

const kind = useStorage('config/activity-kind', 'host')
const measure = useStorage('config/activity-measure', 'speed')
const counts = computed(() => {
  const hosts = new Set<string>(),
    clients = new Set<string>()
  let tcp = 0,
    udp = 0,
    direct = 0,
    vpn = 0,
    other = 0
  const a = connectionAccessor()
  for (const c of activeConnections.value) {
    const src = a.sourceIP(c)
    if (src) clients.add(src)
    hosts.add(hostname(c))
    const network = a.network(c)
    if (network === 'tcp') tcp++
    else if (network === 'udp' || network === 'quic') udp++
    if (exitName(c) === 'DIRECT') direct++
    else if (c.chains.includes('PROXY') || c.chains.includes('AUTO')) vpn++
    else other++
  }
  return { hosts, clients, tcp, udp, direct, vpn, other }
})
const routes = computed(() => [
  { title: 'VPN', color: 'var(--route-color)', count: counts.value.vpn },
  { title: 'Напрямую', color: 'var(--direct-color)', count: counts.value.direct },
  ...(counts.value.other
    ? [{ title: 'Другие', color: 'var(--color-base-content)', count: counts.value.other }]
    : []),
])
const peak = computed(() => {
  const since = Date.now() - timeSaved * 1000
  const samples = memoryHistory.value.filter((p) => !p.init && p.value[0] >= since)
  return samples.length
    ? prettyBytesHelper(Math.max(...samples.map((p) => p.value[1])), { binary: true })
    : '—'
})
const tooltip = (values: ChartTooltipParam[]) =>
  values.map((v) => formatHistoryTooltipParam(v, { binary: true })).join('')
const ranking = computed(() => {
  const rows = summarize(activeConnections.value, (c) =>
    kind.value === 'host'
      ? hostname(c)
      : kind.value === 'service'
        ? serviceName(c) || 'Без метки сервиса'
        : connectionAccessor().sourceIP(c) || '—',
  )
  const ranked = rows
    .filter((g) => kind.value !== 'service' || g.services.size > 0)
    .map((g) => ({
      label: g.label,
      score:
        measure.value === 'speed'
          ? g.rx + g.tx
          : measure.value === 'count'
            ? g.ids.length
            : g.down + g.up,
    }))
    .sort((a, b) => b.score - a.score || a.label.localeCompare(b.label))
    .slice(0, 5)
  return ranked.map(({ label, score }) => ({
    key: label,
    label: kind.value === 'device' ? getIPLabelFromMap(label) : label,
    amount:
      measure.value === 'count'
        ? String(score)
        : prettyBytesHelper(score, { maximumFractionDigits: 1 }) +
          (measure.value === 'speed' ? '/с' : ''),
    width: (score * 100) / Math.max(1, ranked[0].score),
  }))
})
</script>
<style scoped>
.activity {
  --route-color: color-mix(in srgb, #218beb 70%, var(--color-base-content));
  --direct-color: color-mix(in srgb, #14ae8b 70%, var(--color-base-content));
  margin-top: 16px;
  border-top: 1px solid color-mix(in srgb, currentColor 8%, transparent);
  padding-top: 14px;
  display: grid;
  grid-template-columns: 1fr 1.2fr;
  gap: 26px;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}
.summary,
.leaders {
  min-width: 0;
}
.title,
.row-title,
.legend,
.legend span,
.totals {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.title {
  margin-bottom: 10px;
  min-height: 25px;
  flex-wrap: wrap;
}
.title h3 {
  font-size: 15px;
  font-weight: 600;
}
.title span {
  font-size: 12px;
  opacity: 0.7;
}
.legend {
  justify-content: flex-start;
  gap: 15px;
  flex-wrap: wrap;
}
.legend i {
  width: 8px;
  height: 8px;
  border-radius: 3px;
}
.split,
.track {
  background: color-mix(in srgb, currentColor 6%, transparent);
  overflow: hidden;
  border-radius: 10px;
  display: flex;
}
.split {
  height: 10px;
  margin-bottom: 10px;
  gap: 2px;
}
.totals {
  margin: 18px 0 20px;
  font-size: 12px;
}
.totals b {
  font-size: 21px;
  font-weight: 500;
  display: block;
}
.bar-row {
  margin-top: 9px;
}
.row-title b {
  flex: none;
  font-weight: 500;
}
.track {
  height: 5px;
  margin-top: 3px;
}
.track div {
  background: var(--route-color);
  border-radius: 8px;
}
@container (max-width:710px) {
  .activity {
    grid-template-columns: 1fr;
    gap: 14px;
  }
  .totals {
    gap: 4px;
  }
}
</style>
