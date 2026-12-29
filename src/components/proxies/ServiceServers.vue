<template>
  <div class="servers">
    <section class="base-container routes">
      <div class="section-head">
        <h2><ArrowsRightLeftIcon class="size-5" /> Маршрут сервисов <small>PROXY</small></h2>
        <label class="mode"
          >Режим Mihomo
          <select
            class="select select-sm w-auto"
            aria-label="Режим Mihomo"
            :value="mode"
            :disabled="busy"
            @change="changeMode"
          >
            <option value="rule">По правилам</option>
            <option value="direct">Всё напрямую</option>
            <option value="global">Глобальный</option>
          </select>
        </label>
      </div>
      <div
        class="options"
        :class="{ inactive: mode !== 'rule' }"
      >
        <button
          v-for="option in options"
          :key="option.value"
          class="option"
          :aria-pressed="route === option.value"
          :disabled="busy || route === option.value || mode !== 'rule'"
          @click="choose('PROXY', option.value)"
        >
          <component
            :is="option.icon"
            class="size-5 shrink-0"
          />
          <span class="min-w-0">
            <b>{{ option.label }}</b>
            <span class="muted block truncate">{{
              option.value === 'AUTO' ? auto.now : 'Без VPN'
            }}</span>
          </span>
          <CheckCircleIcon
            v-if="option.value === route"
            class="ml-auto size-5 shrink-0"
          />
        </button>
      </div>
      <p
        class="muted"
        role="status"
      >
        {{ explanation }}
      </p>
    </section>
    <section class="base-container spotlight">
      <div class="section-head">
        <h2><SignalIcon class="size-5" />Выбранный сервер</h2>
        <span class="mode-badge"
          ><component
            :is="auto.fixed ? LockClosedIcon : SparklesIcon"
            class="size-4"
          />{{ auto.fixed ? 'Вручную' : 'Автовыбор' }}</span
        >
      </div>
      <div class="active-name">{{ auto.now || 'Сервер не выбран' }}</div>
      <div class="node-stats">
        <div>
          <span class="muted">Задержка</span
          ><strong :class="{ fail: selected?.delay === 0 }">{{
            selected?.delay ? selected.delay + ' мс' : selected?.delay === 0 ? 'Нет ответа' : '—'
          }}</strong>
        </div>
        <div>
          <span class="muted">Подключения</span
          ><strong>{{ isPaused ? '—' : (selected?.count ?? 0) }}</strong>
        </div>
        <div>
          <span class="muted">Приём</span><strong class="received">{{ rate(selected?.rx) }}</strong>
        </div>
        <div>
          <span class="muted">Отдача</span><strong class="sent">{{ rate(selected?.tx) }}</strong>
        </div>
      </div>
      <div class="muted foot">
        <span v-if="isPaused">Мониторинг подключений на паузе</span>
        <span v-else-if="mode === 'direct' || (mode === 'rule' && route === 'DIRECT')"
          >Сервер сохранён. Сейчас выбран прямой маршрут.</span
        >
        <span v-else-if="selected?.time">Последний замер · {{ selected.time }}</span>
        <span v-else>Запусти проверку для замера задержки</span>
        <button
          v-if="selected"
          class="btn btn-ghost btn-sm"
          aria-label="Проверить выбранный сервер"
          :disabled="busy"
          @click="probe([auto.now])"
        >
          <BoltIcon class="size-4" />Проверить
        </button>
      </div>
    </section>
    <section class="base-container node-list">
      <div class="section-head">
        <h2>
          <ServerStackIcon class="size-5" /> Серверы VPN <small>{{ names.length }}</small>
        </h2>
        <button
          class="btn btn-sm"
          v-if="auto.fixed"
          :disabled="busy"
          @click="choose('AUTO', '')"
        >
          <SparklesIcon class="size-4" />Вернуть автовыбор
        </button>
      </div>
      <p class="muted selection">
        <template v-if="auto.fixed"
          >Закреплён <strong>{{ auto.fixed }}</strong
          ><span v-if="auto.fixed !== auto.now">
            · сейчас используется {{ auto.now }}</span
          ></template
        >
        <template v-else
          >Mihomo выбирает сервер по задержке. Нажми на сервер, чтобы закрепить его.</template
        >
      </p>
      <div class="filters">
        <input
          v-model="query"
          type="search"
          class="input input-sm min-w-0 flex-1"
          placeholder="Найти сервер"
          aria-label="Найти сервер"
        />
        <select
          class="select select-sm w-auto"
          v-model="order"
          aria-label="Порядок серверов"
        >
          <option value="latency">По задержке</option>
          <option value="source">Как в подписке</option>
          <option value="name">По имени</option>
        </select>
        <button
          class="btn btn-sm btn-primary"
          @click="probe(names)"
          :disabled="busy || !names.length"
        >
          <BoltIcon class="size-4" />{{ testing.size ? 'Проверка…' : 'Проверить все' }}
        </button>
      </div>
      <div
        class="test-state muted"
        role="status"
      >
        <span>{{ summary }}</span>
        <span
          v-if="best"
          class="fastest"
          ><BoltIcon class="size-4" />Минимальная задержка · {{ best.name }} ·
          {{ best.delay }} мс</span
        >
      </div>
      <div
        v-if="message"
        class="feedback"
        role="status"
      >
        {{ message }}
      </div>
      <div
        class="node"
        :class="{ current: node.name === auto.now }"
        v-for="node in visible"
        :key="node.name"
      >
        <button
          class="choose"
          :disabled="busy || auto.fixed === node.name"
          :aria-label="'Закрепить · ' + node.name"
          :aria-pressed="auto.fixed === node.name"
          @click="choose('AUTO', node.name)"
        >
          <CheckCircleIcon
            v-if="node.name === auto.now"
            class="text-primary size-6 shrink-0"
          />
          <span
            v-else
            class="circle"
          ></span>
          <span class="node-name">
            <b>{{ node.name }}</b>
            <span class="muted"
              >{{ node.provider }}<span v-if="node.provider"> · </span>{{ node.type
              }}<span v-if="node.name === auto.now"> · выбор AUTO</span
              ><span v-if="node.name === auto.fixed"> · закреплён</span></span
            >
          </span>
          <span
            v-if="node.count"
            class="load"
            :title="'Активных подключений · ' + node.count"
            ><LinkIcon class="size-3.5" /> {{ node.count }}</span
          >
          <span
            class="bars"
            :aria-label="'История задержки · ' + node.name"
            :title="node.history.map((x) => (x.delay ? x.delay + ' мс' : 'нет ответа')).join(' → ')"
          >
            <i
              v-for="(sample, index) of node.history"
              :key="index"
              :style="{
                height: sample.delay
                  ? Math.min(100, Math.max(14, (100 * sample.delay) / scale)) + '%'
                  : '100%',
              }"
              :class="{ fail: !sample.delay }"
            ></i>
          </span>
          <span
            class="delay"
            :class="{ fast: !!node.delay && node.delay === best?.delay, fail: node.delay === 0 }"
          >
            {{ node.delay === undefined ? '—' : node.delay ? node.delay + ' мс' : 'Нет ответа' }}
            <span
              v-if="node.time"
              class="muted block"
              >{{ node.time }}</span
            >
          </span>
        </button>
        <button
          class="btn btn-sm btn-ghost btn-circle"
          :aria-label="'Проверить · ' + node.name"
          :disabled="busy"
          @click="probe([node.name])"
          title="Проверить задержку"
        >
          <span
            v-if="testing.has(node.name)"
            class="loading loading-spinner loading-xs"
          ></span>
          <BoltIcon
            v-else
            class="size-4"
          />
        </button>
      </div>
      <p
        v-if="!visible.length"
        class="p-5 text-center opacity-70"
      >
        Серверы не найдены
      </p>
    </section>
  </div>
</template>

<script setup lang="ts">
import { configs, fetchConfigs } from '@/assembly/config'
import { activeConnections, isPaused } from '@/assembly/connections'
import { driver } from '@/assembly/driver'
import { fetchProxies, getProviderNameByProxy, getTestUrl, proxyMap } from '@/assembly/proxies'
import { useStorage } from '@/composables/use-storage'
import { prettyBytesHelper } from '@/helper/utils'
import { closeIds, snapshotIds } from '@/helper/session-actions'
import { speedtestTimeout, automaticDisconnection } from '@/store/settings'
import { activeUuid } from '@/store/setup'
import {
  ArrowsRightLeftIcon,
  SignalIcon,
  LockClosedIcon,
  ServerStackIcon,
  ShieldCheckIcon,
  GlobeAltIcon,
  SparklesIcon,
  LinkIcon,
  BoltIcon,
} from '@heroicons/vue/24/outline'
import { CheckCircleIcon } from '@heroicons/vue/24/solid'
import { computed, ref, onMounted, onUnmounted } from 'vue'
import pLimit from 'p-limit'

const options = [
  { label: 'Через VPN', value: 'AUTO', icon: ShieldCheckIcon },
  { label: 'Напрямую', value: 'DIRECT', icon: GlobeAltIcon },
]
const auto = computed(() => proxyMap.value.AUTO)
const route = computed(() => proxyMap.value.PROXY.now)
const mode = computed(() => configs.value.mode.toLowerCase())
const explanation = computed(() =>
  mode.value === 'direct'
    ? 'Весь трафик идёт напрямую. Чтобы использовать сервисы, выбери режим «По правилам».'
    : mode.value === 'global'
      ? 'Правила отключены. Маршрут для всего трафика задаёт GLOBAL · ' +
        (proxyMap.value.GLOBAL?.now || '—')
      : route.value === 'DIRECT'
        ? 'Все сервисы в PROXY идут напрямую. Выбор сервера сохранён.'
        : 'Через VPN идут только сервисы, включённые в «Правилах».',
)
const names = computed(() => [...new Set(auto.value.all ?? [])])
const query = ref('')
const order = useStorage('config/service-server-order', 'latency')
const writing = ref(false)
const testing = ref(new Set<string>())
const busy = computed(() => writing.value || testing.value.size > 0)
const message = ref('')
const backend = activeUuid.value
let mounted = true
const here = () => mounted && activeUuid.value === backend
const testUrl = computed(() => auto.value.testUrl || getTestUrl('AUTO'))
const loads = computed(() => {
  const counts = new Map<string, { count: number; rx: number; tx: number }>()
  if (!isPaused.value)
    for (const c of activeConnections.value) {
      const name = c.chains[0]
      const stats = counts.get(name) ?? { count: 0, rx: 0, tx: 0 }
      stats.count++
      stats.rx += Math.max(c.downloadSpeed || 0, 0)
      stats.tx += Math.max(c.uploadSpeed || 0, 0)
      counts.set(name, stats)
    }
  return counts
})
const nodes = computed(() =>
  names.value.map((name) => {
    const p = proxyMap.value[name]
    const history = (
      p?.extra?.[testUrl.value]?.history ??
      (p?.extra && Object.keys(p.extra).length ? [] : p?.history) ??
      []
    ).slice(-10)
    const last = history.at(-1)
    return {
      name,
      history,
      delay: last?.delay,
      ...(loads.value.get(name) ?? { count: 0, rx: 0, tx: 0 }),
      provider: getProviderNameByProxy(name),
      type: p?.type ?? '',
      time: last?.time ? new Date(last.time).toLocaleTimeString('ru-RU') : '',
    }
  }),
)
const selected = computed(() => nodes.value.find((n) => n.name === auto.value.now))
const rate = (value?: number) =>
  isPaused.value || value === undefined
    ? '—'
    : prettyBytesHelper(value, { maximumFractionDigits: 1 }) + '/с'
const scale = computed(() =>
  Math.max(100, ...nodes.value.flatMap((n) => n.history.map((h) => h.delay))),
)
const byLatency = (a: (typeof nodes.value)[number], b: typeof a) =>
  (a.delay || Infinity) - (b.delay || Infinity)
const best = computed(() => nodes.value.filter((n) => n.delay).sort(byLatency)[0])
const summary = computed(() => {
  const valid = nodes.value.filter((n) => n.delay).length
  const tested = nodes.value.filter((n) => n.delay !== undefined).length
  return testing.value.size
    ? 'Осталось проверить · ' + testing.value.size
    : 'Серверов ' +
        names.value.length +
        ' · ответили ' +
        valid +
        (tested < names.value.length ? ' · без замера ' + (names.value.length - tested) : '')
})
const visible = computed(() => {
  const list = nodes.value.filter((n) =>
    n.name.toLowerCase().includes(query.value.toLowerCase().trim()),
  )
  if (order.value === 'name') return list.sort((a, b) => a.name.localeCompare(b.name, 'ru'))
  return order.value === 'latency' ? list.sort(byLatency) : list
})
const sync = () => Promise.all([fetchProxies(), fetchConfigs()])
async function refresh() {
  if (!busy.value && here())
    await sync().catch(() => {
      message.value = 'Не удалось обновить состояние Mihomo.'
    })
}
onMounted(() => {
  window.addEventListener('focus', refresh)
  fetchConfigs().catch(() => {})
})
onUnmounted(() => {
  mounted = false
  window.removeEventListener('focus', refresh)
})
async function changeMode(event: Event) {
  const el = event.target as HTMLSelectElement
  const next = el.value
  el.value = mode.value
  if (!here() || busy.value || next === mode.value) return
  writing.value = true
  message.value = ''
  try {
    await driver().config.patch({ mode: next })
    if (!here()) return
    await fetchConfigs()
    if (mode.value !== next) throw new Error('mode')
  } catch {
    message.value = 'Не удалось подтвердить смену режима.'
  } finally {
    writing.value = false
  }
}
async function choose(group: 'PROXY' | 'AUTO', name: string) {
  if (!here() || busy.value) return
  writing.value = true
  message.value = ''
  try {
    const before = group === 'AUTO' ? auto.value.fixed : route.value
    await sync()
    if (!here()) return
    if (
      (group === 'AUTO' ? auto.value.fixed : route.value) !== before ||
      (group === 'PROXY' && mode.value !== 'rule') ||
      (name && !proxyMap.value[group].all?.includes(name))
    ) {
      message.value = 'Состояние изменилось. Проверь текущий выбор.'
      return
    }
    const previous = proxyMap.value[group].now
    const targets = automaticDisconnection.value
      ? await snapshotIds((chain) => chain.includes(group)).catch(() => null)
      : []
    if (!here()) return
    if (name) await driver().proxies.select(group, name)
    else await driver().proxies.clearFixed('AUTO')
    if (activeUuid.value !== backend) return
    await fetchProxies()
    if (activeUuid.value !== backend) return
    if ((group === 'AUTO' ? auto.value.fixed || '' : route.value) !== name)
      throw new Error('selection')
    if (previous !== proxyMap.value[group].now) {
      if (!targets) message.value = 'Выбор сохранён. Не удалось получить список подключений.'
      else if (targets.length) message.value = await closeIds(targets, backend)
    }
  } catch {
    message.value = 'Не удалось подтвердить выбор. Проверь состояние сервера.'
    if (here()) await fetchProxies().catch(() => {})
  } finally {
    writing.value = false
  }
}
// Test the subscription nodes directly. A group test can unpin the selected
// URLTest server. Do not write to either selector during a latency check.
async function probe(list: string[]) {
  if (!here() || busy.value || !list.length) return
  const limit = pLimit(3)
  writing.value = true
  const url = testUrl.value
  testing.value = new Set(list)
  message.value = ''
  let failures = 0
  await Promise.all(
    list.map((name) =>
      limit(async () => {
        if (!here()) return
        try {
          const provider = getProviderNameByProxy(name)
          const api = driver().proxies
          const delay = provider
            ? await api.testProviderNode(provider, name, url, speedtestTimeout.value)
            : await api.testNode(name, url, speedtestTimeout.value)
          if (!delay) failures++
        } catch {
          failures++
        } finally {
          testing.value.delete(name)
        }
      }),
    ),
  )
  try {
    if (!here()) return
    await fetchProxies()
    message.value = 'Проверено ' + list.length + ' · без ответа ' + failures
  } catch {
    message.value = 'Не удалось обновить результаты проверки.'
  } finally {
    testing.value.clear()
    writing.value = false
  }
}
</script>
<style scoped>
.servers {
  --route-color: color-mix(in srgb, #168bea 65%, var(--color-base-content));
  width: 100%;
  max-width: 1480px;
  margin: auto;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px;
  padding: clamp(14px, 1.8vw, 30px);
  font-size: 16px;
  font-variant-numeric: tabular-nums;
}
.routes,
.spotlight,
.node-list {
  padding: clamp(20px, 1.7vw, 28px);
  min-width: 0;
}
.node-list {
  grid-column: 1/-1;
}
.servers :is(.input, .select, .btn:not(.btn-ghost)) {
  height: 42px;
  font-size: 15px;
}
.servers .btn-circle {
  height: 42px;
  width: 42px;
  background: color-mix(in srgb, currentColor 5%, transparent);
}
.servers .btn-circle svg {
  width: 20px;
  height: 20px;
}
.spotlight {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 12px;
  background-image: linear-gradient(
    120deg,
    color-mix(in srgb, var(--route-color) 7%, transparent),
    transparent 90%
  );
}
.spotlight .mode-badge,
.fastest,
.foot {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.mode-badge {
  color: var(--route-color);
  background: color-mix(in srgb, currentColor 10%, transparent);
  padding: 5px 10px;
  border-radius: 20px;
  font-size: 14px;
  font-weight: 550;
}
.foot {
  justify-content: space-between;
}
.foot button {
  color: var(--route-color);
}
.active-name {
  font-weight: 620;
  font-size: clamp(21px, 1.65vw, 28px);
  line-height: 1.16;
  overflow-wrap: anywhere;
  letter-spacing: -0.02em;
}
.node-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}
.node-stats strong {
  display: block;
  font-weight: 550;
  font-size: clamp(16px, 1.25vw, 21px);
}
.node-stats .received {
  color: color-mix(in srgb, #15bb94 65%, var(--color-base-content));
}
.node-stats .sent {
  color: color-mix(in srgb, #698bff 60%, var(--color-base-content));
}
.fastest {
  color: var(--route-color);
  overflow-wrap: anywhere;
}
.routes {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}
.options .option {
  min-height: 88px;
}
.node-name b,
.option b {
  font-size: 17px;
}
.node-name {
  row-gap: 4px;
}
.section-head,
h2,
.mode,
.options,
.option,
.filters,
.test-state,
.node,
.choose,
.load {
  display: flex;
  align-items: center;
  gap: 10px;
}
.section-head,
.test-state {
  justify-content: space-between;
  flex-wrap: wrap;
}
h2 {
  font-size: 21px;
  font-weight: 600;
  letter-spacing: -0.02em;
}
h2 svg {
  color: var(--color-primary);
}
small,
.muted,
.mode,
.load {
  font-size: 14px;
  font-weight: 400;
  color: color-mix(in srgb, currentColor 70%, transparent);
}
small,
.load {
  background: color-mix(in srgb, currentColor 7%, transparent);
  padding: 3px 7px;
  border-radius: 8px;
  font-variant-numeric: tabular-nums;
}
.mode select {
  color: var(--color-base-content);
}
.options {
  margin: 14px 0 10px;
}
.option {
  flex: 1;
  min-width: 0;
  padding: 12px;
  border: 1px solid var(--color-base-border);
  text-align: left;
  border-radius: 12px;
}
.option:not(:disabled),
.choose:not(:disabled) {
  cursor: pointer;
}
.options.inactive {
  opacity: 0.55;
}
.option[aria-pressed='true'] {
  opacity: 1;
  color: var(--route-color);
  border-color: color-mix(in srgb, currentColor 55%, transparent);
  background: color-mix(in srgb, currentColor 8%, transparent);
}
.selection {
  margin: 6px 0 16px;
  overflow-wrap: anywhere;
}
.filters {
  flex-wrap: wrap;
}
.test-state {
  margin: 16px 0;
}
.feedback {
  color: var(--color-primary);
  margin: 8px 0;
  font-size: 13px;
}
.node {
  border-top: 1px solid color-mix(in srgb, currentColor 9%, transparent);
  padding: 0 6px;
  gap: 6px;
}
.choose {
  flex: 1;
  min-width: 0;
  text-align: left;
  padding: 15px 10px;
  gap: 16px;
}
.node-name {
  flex: 1;
  min-width: 0;
  display: grid;
  overflow-wrap: anywhere;
}
.node-name b,
.option b {
  font-weight: 550;
}
.circle {
  width: 20px;
  height: 20px;
  margin: 2px;
  flex: none;
  border-radius: 50%;
  border: 1.5px solid currentColor;
  opacity: 0.25;
}
.current .choose > svg,
.current .bars {
  color: var(--route-color);
}
.current {
  background: color-mix(in srgb, var(--route-color) 10%, transparent);
  border-radius: 11px;
  border-color: transparent;
}
.current + .node {
  border-color: transparent;
}
.load {
  gap: 4px;
}
.bars {
  width: 122px;
  height: 36px;
  display: flex;
  gap: 2px;
  justify-content: flex-end;
  align-items: flex-end;
  color: var(--color-primary);
}
.bars i {
  width: 9px;
  border-radius: 3px;
  background: currentColor;
  opacity: 0.65;
}
.delay {
  width: 114px;
  text-align: right;
  font-size: 17px;
  font-weight: 550;
  font-variant-numeric: tabular-nums;
}
.fast {
  color: var(--color-success);
}
.fail {
  color: var(--color-error);
}
@media (hover: hover) {
  .choose:not(:disabled):hover .node-name b,
  .option:not(:disabled):hover {
    color: var(--color-primary);
  }
}
@container server-panel (max-width:1100px) {
  .servers {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 750px) {
  .servers {
    padding: 8px;
    gap: 8px;
  }
  .node-list,
  .routes,
  .spotlight {
    padding: 14px;
  }
  .servers {
    font-size: 14px;
  }
  .options .option {
    min-height: 64px;
  }
  .node-name b,
  .option b {
    font-size: 15px;
  }
  .muted,
  small,
  .mode,
  .mode-badge,
  .servers .btn-sm {
    font-size: 12px;
  }
  .servers :is(.input, .select, .btn:not(.btn-ghost)) {
    font-size: 14px;
    height: 38px;
  }
  .servers .btn-circle {
    width: 35px;
    height: 35px;
  }
  .test-state {
    gap: 4px;
    margin: 12px 0;
  }
  .node-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;
  }
  .spotlight {
    gap: 7px;
  }
  .foot {
    font-size: 11px;
  }
  .foot button {
    padding-inline: 4px;
  }
  .circle {
    width: 17px;
    height: 17px;
  }
  .choose > svg {
    width: 21px;
    height: 21px;
  }
  .active-name {
    font-size: 19px;
  }
  .option {
    padding: 10px;
    gap: 5px;
  }
  .option > svg:first-child,
  .bars,
  .load {
    display: none;
  }
  .node,
  .choose {
    gap: 5px;
    padding-inline: 0;
  }
  .delay {
    width: 76px;
    font-size: 14px;
  }
  .mode {
    width: 100%;
    justify-content: space-between;
  }
  .filters {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
  }
  .filters input {
    grid-column: span 2;
    width: 100%;
  }
  .filters select {
    min-width: 0;
    width: 100%;
  }
  h2 {
    font-size: 17px;
    gap: 5px;
  }
}
@media (max-width: 359px) {
  .filters {
    grid-template-columns: minmax(0, 1fr);
  }
  .filters input {
    grid-column: auto;
  }
  .option {
    padding: 8px;
  }
  .option b {
    font-size: 13px;
  }
}
</style>
