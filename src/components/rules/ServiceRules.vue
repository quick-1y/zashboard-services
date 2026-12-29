<template>
  <div class="service-tree">
    <div class="summary">
      <div>
        <h2>Сервисы</h2>
        <span>{{ totalOn }} из {{ total }} через {{ routeTitle }}</span>
      </div>
      <button
        type="button"
        class="btn btn-sm btn-ghost"
        :disabled="busy || !!filter"
        @click="expanded = allOpen ? [] : groups.map((g) => g.rule.payload)"
      >
        <ChevronUpDownIcon class="size-4" />
        {{ allOpen ? 'Свернуть все' : 'Раскрыть все' }}
      </button>
    </div>
    <label class="auto-close">
      <input
        v-model="disconnectOnRuleDisable"
        type="checkbox"
        class="toggle toggle-sm toggle-primary"
        :disabled="busy"
      />
      <span
        >Закрывать старые подключения при смене маршрута
        <span class="close-hint">У сервиса — в обе стороны. У категории — при выключении VPN.</span>
      </span>
    </label>
    <CloseSessions
      ref="closer"
      @result="report"
    />
    <div
      v-if="result"
      class="feedback"
      role="status"
    >
      {{ result }}
    </div>
    <div
      v-if="notice"
      role="status"
      class="notice"
    >
      {{ notice }}
    </div>
    <div
      v-if="error"
      role="alert"
      class="notice error"
    >
      {{ error }}
      <button
        class="btn btn-xs"
        :disabled="busy"
        @click="refresh"
      >
        Обновить
      </button>
    </div>
    <p
      v-if="!shown.length"
      class="p-5 text-center opacity-70"
    >
      Сервисы не найдены
    </p>
    <section
      v-for="group in shown"
      :key="group.rule.payload"
      class="base-container category"
      :class="{ opened: group.open, paused: !group.on }"
    >
      <div class="group-line">
        <button
          class="expand"
          type="button"
          :aria-expanded="group.open"
          :aria-controls="'services-' + group.rule.index"
          @click="expand(group.rule.payload)"
        >
          <span
            class="symbol"
            aria-hidden="true"
            >{{ group.icon }}</span
          >
          <strong>{{ group.title }}</strong>
          <ChevronRightIcon class="arrow size-4" />
          <span class="counter">{{ group.on ? group.count : 0 }} / {{ group.members.length }}</span>
        </button>
        <button
          v-if="group.ids.length"
          class="session-count"
          :disabled="busy"
          :title="'Закрыть подключения · ' + group.title"
          :aria-label="'Закрыть подключения · ' + group.title"
          @click="closer?.ask(group.title, group.ids)"
        >
          <LinkSlashIcon class="size-3.5" /> {{ group.ids.length }}
        </button>
        <button
          type="button"
          class="power"
          role="switch"
          :disabled="busy || stale"
          :aria-label="group.title + ' целиком'"
          :aria-checked="group.on"
          @click="change(group.rule, group.on)"
        />
      </div>
      <div
        v-show="group.open"
        :id="'services-' + group.rule.index"
        class="children"
      >
        <p
          v-if="!group.on"
          class="paused-text"
        >
          Категория идёт напрямую. Выбор сервисов сохранён.
        </p>
        <div
          v-for="item in group.visible"
          :key="item.name"
          class="child"
        >
          <ServiceIcon
            :title="item.title"
            :custom="group.open ? item.icon : undefined"
          />
          <span class="service-name">{{ item.title }}</span>
          <button
            v-if="sessions.get(item.name)?.length"
            class="session-count"
            :disabled="busy"
            :aria-label="'Закрыть подключения · ' + item.title"
            :title="'Закрыть подключения · ' + item.title"
            @click="closer?.ask(item.title, sessions.get(item.name) ?? [])"
          >
            <LinkSlashIcon class="size-3.5" /> {{ sessions.get(item.name)?.length }}
          </button>
          <span
            class="via"
            :class="{ active: group.on && item.on && !direct && !override }"
          >
            {{ override ? 'По режиму' : group.on && item.on && !direct ? 'VPN' : 'Напрямую' }}
          </span>
          <button
            type="button"
            class="power"
            role="switch"
            :aria-label="item.title"
            :aria-checked="item.on && group.on"
            :disabled="busy || stale || !group.on"
            @click="change(group.rule, group.on, item)"
          />
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { LinkSlashIcon, ChevronRightIcon, ChevronUpDownIcon } from '@heroicons/vue/24/outline'
import { configs, fetchConfigs } from '@/assembly/config'
import ServiceIcon from './ServiceIcon.vue'
import { driver } from '@/assembly/driver'
import { fetchProxies, proxyMap } from '@/assembly/proxies'
import { fetchRules, toggleRuleDisabled } from '@/assembly/rules'
import { isRuleDisabled } from '@/helper/rules'
import { toSearchRegex } from '@/helper/search'
import { rulesFilter } from '@/store/rules'
import { activeUuid } from '@/store/setup'
import type { Rule } from '@/types'
import {
  serviceGroups as groups,
  serviceNames,
  previousVpnSessions,
  previousDirectSessions,
} from './service-groups'
import { disconnectOnRuleDisable } from '@/store/settings'
import { activeConnections, connectionAccessor, isPaused } from '@/assembly/connections'
import CloseSessions from '@/components/connections/CloseSessions.vue'
import { serviceIn, closeIds } from '@/helper/session-actions'

const closer = ref<InstanceType<typeof CloseSessions>>()
const result = ref('')
let timer = 0
function report(text: string) {
  result.value = text
  clearTimeout(timer)
  timer = window.setTimeout(() => (result.value = ''), 5500)
}
const sessions = computed(() => {
  const ids = new Map<string, string[]>()
  if (isPaused.value) return ids
  for (const c of activeConnections.value) {
    const name = serviceIn(connectionAccessor().chains(c), serviceNames.value)
    if (!name) continue
    if (!ids.has(name)) ids.set(name, [])
    ids.get(name)?.push(c.id)
  }
  return ids
})

const expanded = ref<string[]>([])
const filter = computed(() => toSearchRegex(rulesFilter.value))
const busy = ref(false)
const stale = ref(false)
const error = ref('')
const direct = computed(() => proxyMap.value.PROXY?.now === 'DIRECT')
const override = computed(() => !!configs.value.mode && configs.value.mode.toLowerCase() !== 'rule')
const routeTitle = computed(() => (direct.value || override.value ? 'PROXY' : 'VPN'))
const notice = computed(() =>
  override.value
    ? 'Сейчас активен режим «' +
      configs.value.mode +
      '». Выбор сервисов применяется в режиме «Правило».'
    : direct.value
      ? 'Для PROXY выбран DIRECT. Сейчас все сервисы идут напрямую.'
      : '',
)
const allOpen = computed(() => groups.value.every((g) => expanded.value.includes(g.rule.payload)))
const total = computed(() => groups.value.reduce((n, g) => n + g.members.length, 0))
const totalOn = computed(() =>
  groups.value.reduce(
    (n, g) => n + (isRuleDisabled(g.rule) ? 0 : g.members.filter((x) => x.on).length),
    0,
  ),
)
const shown = computed(() =>
  groups.value
    .map((g) => {
      const visible = g.members.filter(
        (s) => !filter.value || filter.value.testAny([g.title, s.title]),
      )
      return {
        ...g,
        visible,
        ids: g.members.flatMap((m) => sessions.value.get(m.name) ?? []),
        on: !isRuleDisabled(g.rule),
        count: g.members.filter((x) => x.on).length,
        open: !!filter.value || expanded.value.includes(g.rule.payload),
      }
    })
    .filter((g) => g.visible.length),
)

function expand(name: string) {
  if (filter.value) {
    rulesFilter.value = ''
    expanded.value = expanded.value.filter((x) => x !== name)
    return
  }
  expanded.value = expanded.value.includes(name)
    ? expanded.value.filter((k) => k !== name)
    : [...expanded.value, name]
}
async function sync() {
  await Promise.all([fetchRules(), fetchProxies(), fetchConfigs()])
}
async function refresh() {
  if (busy.value || document.hidden) return
  busy.value = true
  try {
    await sync()
    stale.value = false
    error.value = ''
  } catch {
    stale.value = true
    error.value = 'Не удалось получить состояние Mihomo.'
  } finally {
    busy.value = false
  }
}
// Only change the selected service, or the category rule. Disabling a category
// preserves its child selectors. Only individual switches retain a service
// tag in both directions. Capture IDs before the write and verify afterwards.
async function change(rule: Rule, on: boolean, item?: { name: string; on: boolean }) {
  if (busy.value || stale.value) return
  const backend = activeUuid.value
  busy.value = true
  error.value = ''
  try {
    await sync()
    if (activeUuid.value !== backend) return
    const group = groups.value.find((g) => g.rule.payload === rule.payload)
    if (!group || group.rule.index !== rule.index || Boolean(isRuleDisabled(group.rule)) !== !on)
      throw new Error('changed')
    const returningToVpn = !!item && !item.on
    const vpnAvailable = () =>
      configs.value.mode.toLowerCase() === 'rule' &&
      proxyMap.value.PROXY?.now === 'AUTO' &&
      !!proxyMap.value.AUTO?.now &&
      proxyMap.value.AUTO.now !== 'DIRECT'
    let targets: string[] | null = []
    if (disconnectOnRuleDisable.value && !override.value) {
      if (item && !item.on) {
        if (vpnAvailable()) targets = await previousDirectSessions(item.name).catch(() => null)
      } else if (on) {
        targets = await previousVpnSessions(
          item ? [item.name] : group.members.map((x) => x.name),
        ).catch(() => null)
      }
    }
    if (activeUuid.value !== backend) return
    if (item) {
      const current = group.members.find((x) => x.name === item.name)
      if (!on || current?.on !== item.on) throw new Error('changed')
      await driver().proxies.select(item.name, item.on ? 'DIRECT' : 'PROXY')
    } else {
      await toggleRuleDisabled(group.rule, on)
    }
    if (activeUuid.value !== backend) return
    await sync()
    if (activeUuid.value !== backend) return
    const after = groups.value.find((g) => g.rule.payload === rule.payload)
    if (
      !after ||
      (item
        ? after.members.find((x) => x.name === item.name)?.on !== !item.on
        : Boolean(isRuleDisabled(after.rule)) !== on)
    )
      throw new Error('readback')
    if (
      override.value ||
      (item && isRuleDisabled(after.rule)) ||
      (returningToVpn && !vpnAvailable())
    )
      return
    if (!targets) report('Маршрут изменён. Не удалось получить список подключений.')
    else if (targets.length) report(await closeIds(targets, backend))
  } catch {
    if (activeUuid.value === backend) {
      error.value = 'Переключение не подтверждено. Проверь текущее состояние.'
      try {
        await sync()
      } catch {
        stale.value = true
      }
    }
  } finally {
    busy.value = false
  }
}
onMounted(() => {
  window.addEventListener('focus', refresh)
  document.addEventListener('visibilitychange', refresh)
})
onUnmounted(() => {
  clearTimeout(timer)
  window.removeEventListener('focus', refresh)
  document.removeEventListener('visibilitychange', refresh)
})
</script>

<style scoped>
.auto-close,
.session-count {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
}
.close-hint {
  display: block;
  font-size: 12px;
  opacity: 0.65;
  margin-top: 2px;
}
.auto-close {
  cursor: pointer;
  padding: 0 4px 6px;
}
.session-count {
  gap: 5px;
  font-size: 12px;
  cursor: pointer;
  padding: 6px 9px;
  border-radius: 9px;
  background: color-mix(in srgb, var(--accent) 10%, transparent);
  font-variant-numeric: tabular-nums;
}
.session-count:hover {
  color: var(--color-error);
  background: color-mix(in srgb, currentColor 10%, transparent);
}
.feedback {
  position: fixed;
  bottom: calc(78px + env(safe-area-inset-bottom));
  left: 50%;
  transform: translateX(-50%);
  z-index: 45;
  border: 1px solid var(--color-base-border);
  background: var(--color-base-200);
  box-shadow: 0 4px 22px #0002;
  padding: 10px 16px;
  border-radius: 12px;
  min-width: min(265px, 90vw);
  text-align: center;
}
@media (max-width: 430px) {
  .session-count {
    padding: 5px;
    gap: 3px;
  }
  .counter {
    display: none;
  }
  .expand strong {
    font-size: 13px;
  }
}
.service-tree {
  max-width: 980px;
  margin: auto;
  display: grid;
  gap: 8px;
  font-size: 14px;
  --accent: color-mix(in srgb, #2985ec 78%, var(--color-base-content));
}
.summary,
.group-line,
.expand,
.child,
.notice {
  display: flex;
  align-items: center;
  gap: 12px;
}
.summary,
.notice {
  justify-content: space-between;
  padding: 4px 4px 8px;
}
.summary h2 {
  font-size: 19px;
  font-weight: 650;
  letter-spacing: -0.02em;
}
.summary span,
.via,
.counter,
.paused-text {
  font-size: 12px;
  opacity: 0.65;
  font-variant-numeric: tabular-nums;
}
.category {
  overflow: hidden;
  padding: 0;
}
.group-line,
.child {
  padding-right: 16px;
}
.expand {
  min-width: 0;
  flex: 1;
  padding: 12px 0 12px 14px;
  cursor: pointer;
  text-align: left;
}
.expand strong {
  font-weight: 600;
  overflow-wrap: anywhere;
  line-height: 1.3;
}
.symbol {
  display: grid;
  place-items: center;
  flex: none;
  width: 36px;
  height: 36px;
  border-radius: 12px;
  background: color-mix(in srgb, currentColor 6%, transparent);
  font-size: 20px;
}
.arrow {
  flex: none;
  opacity: 0.5;
  transition: transform 0.16s ease;
}
.opened .arrow {
  transform: rotate(90deg);
}
.counter {
  margin-left: auto;
  white-space: nowrap;
  min-width: 38px;
  text-align: right;
}
.child {
  min-height: 52px;
  padding-left: 62px;
  border-top: 1px solid color-mix(in srgb, currentColor 7%, transparent);
}
.service-name {
  flex: 1;
  overflow-wrap: anywhere;
}
.via.active {
  opacity: 1;
  color: var(--accent);
  font-weight: 600;
}
.via {
  white-space: nowrap;
}
.power {
  height: 44px;
  width: 42px;
  flex: none;
  position: relative;
  cursor: pointer;
  border-radius: 12px;
}
.power:before,
.power:after {
  content: '';
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  border-radius: 20px;
  transition:
    background 0.16s,
    left 0.16s;
}
.power:before {
  left: 0;
  width: 42px;
  height: 24px;
  background: color-mix(in srgb, currentColor 30%, transparent);
}
.power:after {
  width: 18px;
  height: 18px;
  left: 3px;
  background: white;
  box-shadow: 0 1px 3px #0003;
}
.power[aria-checked='true']:before {
  background: var(--accent);
}
.power[aria-checked='true']:after {
  left: 21px;
  background: white;
}
.paused .symbol,
.paused strong,
.paused .child {
  opacity: 0.55;
}
.power:disabled {
  cursor: default;
}
.paused-text {
  padding: 0 16px 10px 62px;
}
.notice {
  border-radius: 12px;
  padding: 12px;
  background: color-mix(in srgb, var(--color-warning) 14%, transparent);
}
.error {
  background: color-mix(in srgb, var(--color-error) 12%, transparent);
}
button:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: -2px;
}
@media (hover: hover) {
  .child:hover,
  .group-line:hover {
    background: color-mix(in srgb, currentColor 4%, transparent);
  }
}
@media (max-width: 550px) {
  .group-line,
  .expand,
  .child {
    gap: 7px;
  }
  .group-line,
  .child {
    padding-right: 10px;
  }
  .expand {
    padding: 8px 0 8px 10px;
  }
  .symbol {
    width: 30px;
    height: 30px;
    font-size: 17px;
  }
  .child,
  .paused-text {
    padding-left: 22px;
  }
  .child {
    min-height: 48px;
    font-size: 13px;
    padding-left: 12px;
  }
  .counter,
  .via {
    font-size: 11px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .power:after,
  .power:before,
  .arrow {
    transition: none;
  }
}
</style>
