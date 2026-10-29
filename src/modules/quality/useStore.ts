import { useCallback, useMemo } from 'react'
import { usePersistentState } from '../../lib/storage'

/**
 * A persisted list whose stored form is untrusted: every read goes through `sanitize`,
 * so empty, stale or corrupt localStorage can never crash the page.
 * `sanitize` must be a stable (module-level) function.
 */
export function useSanitizedList<T>(key: string, sanitize: (raw: unknown) => T[]) {
  const [raw, setRaw] = usePersistentState<unknown>(key, null)
  const items = useMemo(() => sanitize(raw), [raw, sanitize])
  const update = useCallback((fn: (prev: T[]) => T[]) => setRaw((prev: unknown) => fn(sanitize(prev))), [setRaw, sanitize])
  return [items, update] as const
}
