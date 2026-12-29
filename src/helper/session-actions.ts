import { can } from '@/assembly/backend'
import { disconnectById } from '@/assembly/connections'
import { activeUuid } from '@/store/setup'
import type { ClashConnectionRawMessage } from '@/types'
import axios from 'axios'
import pLimit from 'p-limit'

// Only used by the Mihomo service profile. Take a fresh snapshot even if
// the Connections view is paused, filtered, or the websocket is catching up.
export async function snapshotIds(matches: (chains: string[]) => boolean) {
  const { data } = await axios.get<{ connections: ClashConnectionRawMessage[] | null }>(
    '/connections',
    { timeout: 3500 },
  )
  if (!data || !('connections' in data)) throw new Error('No snapshot')
  return (data.connections ?? []).filter((c) => matches(c.chains)).map((c) => c.id)
}

// The service selector is the last hop in the rematch chain. Neither the
// outer category name nor a shared server uniquely identifies a service.
export function serviceIn(chains: string[], names: ReadonlySet<string>) {
  const selector = chains.at(-1)
  return selector && chains.length > 1 && names.has(selector) ? selector : undefined
}

const limit = pLimit(4)
export async function closeIds(ids: string[], backend: string) {
  const unique = [...new Set(ids)]
  let failed = 0
  await Promise.all(
    unique.map((id) =>
      limit(async () => {
        if (
          !backend ||
          activeUuid.value !== backend ||
          !can('connectionsClose') ||
          !/^[\w-]+$/.test(id)
        ) {
          failed++
          return
        }
        try {
          await disconnectById(id)
        } catch {
          failed++
        }
      }),
    ),
  )
  return failed
    ? 'Не удалось закрыть ' + failed + ' из ' + unique.length + ' подключений.'
    : 'Закрыто подключений — ' + unique.length + '.'
}
