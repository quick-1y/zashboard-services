import { proxyMap } from '@/assembly/proxies'
import { rules } from '@/assembly/rules'
import { serviceIn, snapshotIds } from '@/helper/session-actions'
import { computed } from 'vue'

import icons from './service-icons.json'

export type ServiceBrand = {
  color: string
  ink?: string
  paths: string[]
  even?: boolean
  examples?: string
}

// Logos and search terms are optional. Never use an asset key as a label or selector ID.
function findBrand(title: string): ServiceBrand | undefined {
  for (const key of [title, ...title.split(' / ')]) {
    if (Object.hasOwn(icons, key)) return icons[key as keyof typeof icons]
  }
}

// Each category has a unique first word, normally an emoji. The remaining
// words name the category or service. No subscription data is bundled here.
export const serviceGroups = computed(() => {
  const rows = rules.value
  const last = rows.at(-1)
  const map = proxyMap.value
  if (
    last?.type !== 'Match' ||
    last.proxy !== 'DIRECT' ||
    map['По сервисам']?.type.toLowerCase() !== 'rematch'
  )
    return []
  const prefixes = new Set<string>()
  const groups = []
  for (const rule of rows.slice(0, -1)) {
    const [icon, ...words] = rule.payload.split(' ')
    if (
      rule.type !== 'RuleSet' ||
      rule.proxy !== 'По сервисам' ||
      !rule.extra ||
      !icon ||
      !words.length ||
      prefixes.has(icon)
    )
      return []
    prefixes.add(icon)
    const members = Object.entries(map)
      .filter(
        ([name, p]) =>
          name.startsWith(icon + ' ') &&
          p.hidden &&
          p.type === 'Selector' &&
          p.all?.length === 2 &&
          p.all.includes('PROXY') &&
          p.all.includes('DIRECT') &&
          p.all.includes(p.now),
      )
      .map(([name, p]) => {
        const title = name.slice(icon.length + 1)
        return { name, title, brand: findBrand(title), on: p.now === 'PROXY', icon: p.icon }
      })
      .sort((a, b) => {
        const other = (s: string) => Number(s.startsWith('Другие '))
        return other(a.title) - other(b.title) || a.title.localeCompare(b.title, 'ru')
      })
    if (!members.length) return []
    groups.push({ rule, icon, title: words.join(' '), members })
  }
  return groups
})

export const serviceNames = computed(
  () => new Set(serviceGroups.value.flatMap((g) => g.members.map((m) => m.name))),
)

// Untagged DIRECT traffic can belong to any disabled category. Never infer
// ownership from a hostname, destination IP, or the shared Match rule.
export function previousDirectSessions(name: string) {
  const selected = new Set([name])
  return snapshotIds((chain) => chain[0] === 'DIRECT' && serviceIn(chain, selected) === name)
}

export function previousVpnSessions(names: string[]) {
  const members = new Set(names)
  return snapshotIds(
    (chain) => chain[0] !== 'DIRECT' && chain.includes('PROXY') && !!serviceIn(chain, members),
  )
}
