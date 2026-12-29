import { proxyMap } from '@/assembly/proxies'
import { rules } from '@/assembly/rules'
import { serviceIn, snapshotIds } from '@/helper/session-actions'
import { computed } from 'vue'

// Keep exact selector names for Mihomo writes, saved choices and session matching.
// Product names are search terms only. Each switch covers the whole domain list.
const serviceDetails = new Map([
  [
    '🎮 EA / Battlefield',
    { title: 'EA', examples: 'Battlefield, Apex Legends, The Sims, Need for Speed' },
  ],
  ['🤖 ChatGPT / OpenAI', { title: 'OpenAI', examples: 'ChatGPT, Codex, Sora, API OpenAI' }],
])

export function serviceLabel(name: string) {
  const details = serviceDetails.get(name)
  return details ? name.split(' ', 1)[0] + ' ' + details.title : name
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
      .map(([name, p]) => ({
        name,
        title: serviceLabel(name).slice(icon.length + 1),
        examples: serviceDetails.get(name)?.examples,
        on: p.now === 'PROXY',
        icon: p.icon,
      }))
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
