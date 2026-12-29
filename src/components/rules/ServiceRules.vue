<template>
  <div class="service-tree">
    <div class="base-container summary">
      <div class="totals">
        <h2>Сервисы</h2>
        <span
          ><b>{{ totalOn }}</b> из {{ total }} через {{ routeTitle }}</span
        >
      </div>
      <button
        type="button"
        class="btn expand-all"
        :disabled="busy || !!filter"
        @click="expanded = allOpen ? [] : groups.map((g) => g.rule.payload)"
      >
        <ChevronUpDownIcon class="size-4" />
        {{ allOpen ? 'Свернуть все' : 'Раскрыть все' }}
      </button>
      <label class="auto-close">
        <input
          v-model="disconnectOnRuleDisable"
          type="checkbox"
          class="toggle toggle-primary"
          :disabled="busy"
        />
        <span
          >Закрывать старые подключения
          <span class="close-hint">При смене маршрута сервиса или выключении категории.</span>
        </span>
      </label>
    </div>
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
          <span class="group-title">
            <span class="heading">
              <strong>{{ group.title }}</strong>
              <ChevronRightIcon class="arrow size-5" />
            </span>
            <span
              v-if="!group.open"
              class="preview"
              aria-hidden="true"
              >{{ group.preview }}</span
            >
            <span class="mobile-count">
              {{
                override
                  ? 'По режиму'
                  : !group.on || direct
                    ? 'Напрямую'
                    : group.count + ' из ' + group.members.length + ' через VPN'
              }}
            </span>
          </span>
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
        <span class="counter">{{ group.on ? group.count : 0 }} из {{ group.members.length }}</span>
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
            :brand="item.brand"
            :custom="group.open ? item.icon : undefined"
          />
          <span
            class="service-name"
            :title="item.brand?.examples ? 'Включая ' + item.brand.examples : undefined"
            >{{ item.title }}</span
          >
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
        (s) =>
          !filter.value ||
          filter.value.testAny([g.title, s.title, s.name, s.brand?.examples ?? '']),
      )
      return {
        ...g,
        visible,
        preview: g.members.map((s) => s.title).join(' · '),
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
.service-tree {
  --accent: color-mix(in srgb, #168bea 65%, var(--color-base-content));
  --side: clamp(20px, 1.7vw, 28px);
  --symbol: 46px;
  --switch: 50px;
  --track: 28px;
  max-width: 1480px;
  margin: auto;
  padding: clamp(14px, 1.8vw, 30px);
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;
  font-size: 16px;
  font-variant-numeric: tabular-nums;
}
.summary,
.group-line,
.expand,
.heading,
.child,
.notice,
.auto-close,
.session-count {
  display: flex;
  align-items: center;
  gap: 16px;
}
.summary {
  display: grid;
  grid-template-columns: minmax(180px, 1fr) auto auto;
  column-gap: clamp(24px, 3vw, 60px);
  padding: 20px var(--side);
}
.totals h2 {
  font-size: 23px;
  font-weight: 650;
  letter-spacing: -0.02em;
}
.totals span,
.preview,
.close-hint,
.counter,
.paused-text {
  font-size: 14px;
  color: color-mix(in srgb, currentColor 72%, transparent);
}
.totals b {
  color: var(--accent);
  font-weight: 600;
}
.auto-close {
  cursor: pointer;
  gap: 14px;
  font-weight: 550;
  grid-column: 2;
  grid-row: 1;
}
.close-hint {
  display: block;
  font-weight: 400;
  margin-top: 2px;
}
.expand-all {
  grid-column: 3;
  grid-row: 1;
  font-size: 15px;
  height: 42px;
}
.category {
  overflow: hidden;
  padding: 0;
}
.group-line,
.child {
  padding-right: var(--side);
}
.expand {
  min-width: 0;
  flex: 1;
  min-height: 84px;
  padding: 16px 0 16px var(--side);
  cursor: pointer;
  text-align: left;
}
.group-title {
  min-width: 0;
  flex: 1;
}
.heading {
  gap: 9px;
}
.expand strong {
  font-size: 19px;
  font-weight: 600;
  overflow-wrap: anywhere;
  line-height: 1.3;
}
.preview {
  display: block;
  margin-top: 4px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.symbol {
  display: grid;
  place-items: center;
  flex: none;
  width: var(--symbol);
  height: var(--symbol);
  border-radius: 14px;
  background: color-mix(in srgb, currentColor 6%, transparent);
  font-size: 25px;
}
.arrow {
  flex: none;
  opacity: 0.6;
  transition: transform 0.16s ease;
}
.opened .arrow {
  transform: rotate(90deg);
}
.mobile-count {
  display: none;
}
.counter {
  flex: none;
  white-space: nowrap;
  font-size: 15px;
}
.child {
  min-height: 68px;
  padding-left: calc(var(--side) + var(--symbol) + 16px);
  border-top: 1px solid color-mix(in srgb, currentColor 8%, transparent);
}
.service-name {
  font-size: 17px;
  font-weight: 500;
  flex: 1;
  overflow-wrap: anywhere;
  padding-block: 8px;
}
.via {
  white-space: nowrap;
  font-size: 14px;
  font-weight: 550;
  color: color-mix(in srgb, currentColor 70%, transparent);
}
.via.active {
  color: var(--accent);
}
.session-count {
  gap: 6px;
  flex-shrink: 0;
  cursor: pointer;
  padding: 8px 12px;
  border-radius: 10px;
  background: color-mix(in srgb, var(--accent) 10%, transparent);
  font-size: 14px;
}
.session-count svg {
  width: 17px;
  height: 17px;
}
.session-count:hover {
  color: var(--color-error);
  background: color-mix(in srgb, currentColor 10%, transparent);
}
.power {
  height: 46px;
  width: var(--switch);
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
  width: 100%;
  height: var(--track);
  background: color-mix(in srgb, currentColor 30%, transparent);
}
.power:after {
  width: calc(var(--track) - 6px);
  height: calc(var(--track) - 6px);
  left: 3px;
  background: white;
  box-shadow: 0 1px 3px #0003;
}
.power[aria-checked='true']:before {
  background: var(--accent);
}
.power[aria-checked='true']:after {
  left: calc(var(--switch) - var(--track) + 3px);
}
.paused .symbol,
.paused .group-title,
.paused .child {
  opacity: 0.55;
}
.power:disabled {
  cursor: default;
}
.paused-text {
  padding: 0 var(--side) 12px calc(var(--side) + var(--symbol) + 16px);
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
.notice {
  justify-content: space-between;
  border-radius: 12px;
  padding: 14px var(--side);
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
@media (max-width: 1060px) {
  .summary {
    grid-template-columns: 1fr auto;
    gap: 12px;
  }
  .auto-close {
    grid-column: 1 / -1;
    grid-row: 2;
  }
  .expand-all {
    grid-column: 2;
  }
}
@media (max-width: 750px) {
  .service-tree {
    --side: 14px;
    --symbol: 38px;
    --switch: 44px;
    --track: 25px;
    padding: 8px;
    gap: 9px;
  }
  .summary {
    padding: 14px var(--side);
  }
  .totals h2 {
    font-size: 20px;
  }
  .auto-close {
    font-size: 14px;
    gap: 10px;
  }
  .expand-all {
    height: 38px;
    font-size: 13px;
    padding-inline: 10px;
  }
  .group-line,
  .expand,
  .child {
    gap: 10px;
  }
  .expand {
    min-height: 70px;
    padding-block: 12px;
  }
  .expand strong {
    font-size: 17px;
  }
  .heading {
    gap: 5px;
  }
  .preview,
  .counter,
  .totals span,
  .close-hint,
  .via {
    font-size: 12px;
  }
  .symbol {
    font-size: 21px;
    border-radius: 11px;
  }
  .child,
  .paused-text {
    padding-left: var(--side);
  }
  .child {
    min-height: 58px;
  }
  .service-name {
    font-size: 15px;
  }
  .session-count {
    padding: 8px;
    font-size: 13px;
    gap: 4px;
  }
  .session-count svg {
    width: 15px;
    height: 15px;
  }
}
@media (max-width: 520px) {
  .counter,
  .preview {
    display: none;
  }
  .mobile-count {
    display: block;
    margin-top: 3px;
    color: color-mix(in srgb, currentColor 72%, transparent);
    font-size: 12px;
  }
  .service-tree {
    --side: 12px;
  }
  .child {
    gap: 7px;
  }
  .session-count {
    padding-inline: 6px;
  }
}
@media (max-width: 370px) {
  .service-tree {
    --symbol: 32px;
    --side: 9px;
    --switch: 40px;
    --track: 23px;
  }
  .group-line,
  .expand,
  .child {
    gap: 6px;
  }
  .expand strong {
    font-size: 15px;
  }
  .expand-all {
    padding-inline: 6px;
    font-size: 12px;
  }
  .expand-all svg {
    display: none;
  }
  .child:has(.session-count) {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto auto;
    grid-template-rows: 1fr auto;
    row-gap: 1px;
    padding-block: 5px;
  }
  .child:has(.session-count) > :is(.brand, .session-count, .power) {
    grid-row: span 2;
  }
  .child:has(.session-count) .via {
    grid-column: 2;
    grid-row: 2;
    align-self: start;
  }
  .child:has(.session-count) .service-name {
    padding: 0;
    align-self: end;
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
