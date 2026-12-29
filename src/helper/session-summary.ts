import { connectionAccessor } from '@/assembly/connections'
import { serviceLabel, serviceNames } from '@/components/rules/service-groups'
import type { Connection } from '@/types'
import { serviceIn } from './session-actions'

export const hostname = (c: Connection) =>
  connectionAccessor().hostname(c)?.trim().toLowerCase().replace(/\.$/, '') ||
  connectionAccessor().destination(c) ||
  '—'

export const serviceName = (c: Connection) => {
  const name = serviceIn(connectionAccessor().chains(c), serviceNames.value)
  return name && serviceLabel(name)
}

export const exitName = (c: Connection) => connectionAccessor().chains(c)[0] || '—'

export function summarize(
  items: Connection[],
  key: (c: Connection) => string,
  closed: (c: Connection) => boolean = () => false,
) {
  const access = connectionAccessor()
  const map = new Map<string, ReturnType<typeof empty>>()
  function empty(label: string) {
    return {
      label,
      rows: [] as Connection[],
      ids: [] as string[],
      down: 0,
      up: 0,
      rx: 0,
      tx: 0,
      clients: new Set<string>(),
      exits: new Set<string>(),
      services: new Set<string>(),
    }
  }
  for (const item of items) {
    const label = key(item)
    const group = map.get(label) ?? empty(label)
    group.rows.push(item)
    group.down += access.download(item)
    group.up += access.upload(item)
    if (!closed(item)) {
      group.ids.push(item.id)
      group.rx += Math.max(0, item.downloadSpeed || 0)
      group.tx += Math.max(0, item.uploadSpeed || 0)
    }
    const source = access.sourceIP(item)
    if (source) group.clients.add(source)
    group.exits.add(exitName(item))
    const service = serviceName(item)
    if (service) group.services.add(service)
    map.set(label, group)
  }
  return [...map.values()]
}
