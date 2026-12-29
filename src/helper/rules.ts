import { activeConnections, disconnectById } from '@/assembly/connections'
import { fetchRules, ruleProviderList, toggleRuleDisabled } from '@/assembly/rules'
import { previousVpnSessions, serviceGroups } from '@/components/rules/service-groups'
import { getConnectionRulePayload } from '@/helper'
import { closeIds } from '@/helper/session-actions'
import { disconnectOnRuleDisable } from '@/store/settings'
import { activeUuid } from '@/store/setup'
import type { Rule } from '@/types'

export const isRuleDisabled = (rule: Rule) => {
  if (rule.extra) {
    return rule.extra.disabled
  }

  return rule.disabled
}

export const getRuleSize = (rule: Rule) => {
  if (rule.type === 'RuleSet') {
    return ruleProviderList.value.find((provider) => provider.name === rule.payload)?.ruleCount
  }

  return rule.size
}

export const isUpdateableRuleSet = (rule: Rule) => {
  if (rule.type !== 'RuleSet') {
    return false
  }

  const provider = ruleProviderList.value.find((provider) => provider.name === rule.payload)

  if (!provider) {
    return false
  }

  return provider.vehicleType !== 'Inline'
}

export const toggleRuleDisabledWithSideEffects = async (rule: Rule) => {
  const willBeDisabled = !isRuleDisabled(rule)

  const backend = activeUuid.value
  const group = serviceGroups.value.find(
    (g) => g.rule.index === rule.index && g.rule.payload === rule.payload,
  )
  if (group && willBeDisabled && disconnectOnRuleDisable.value) {
    const ids = await previousVpnSessions(group.members.map((m) => m.name))
    if (activeUuid.value !== backend) return
    await toggleRuleDisabled(rule, true)
    if (activeUuid.value !== backend) return
    await fetchRules()
    const changed = serviceGroups.value.find((g) => g.rule.payload === rule.payload)
    if (changed && isRuleDisabled(changed.rule)) await closeIds(ids, backend)
    return
  }
  await toggleRuleDisabled(rule, willBeDisabled)

  if (willBeDisabled && disconnectOnRuleDisable.value) {
    const matchingConnections = activeConnections.value.filter((conn) => {
      const ruleTypeMatches = conn.rule === rule.type
      const rulePayloadMatches = getConnectionRulePayload(conn) === (rule.payload || '')

      return ruleTypeMatches && rulePayloadMatches
    })

    matchingConnections.forEach((conn) => disconnectById(conn.id).catch(() => {}))
  }

  await fetchRules()
}

export const EMPTY_CELL = '—'

export const formatRuleHitCount = (count: number | undefined) =>
  count ? count.toLocaleString() : EMPTY_CELL
