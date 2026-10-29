import { useMemo, useState } from 'react'
import { usePersistentState } from '../../lib/storage'
import {
  KEYS,
  sanitizeActions,
  sanitizeCounters,
  sanitizeEcns,
  sanitizeHandovers,
  seedEcns,
  type ActionItem,
  type Ecn,
  type EcnCounters,
  type Handover,
} from './logic'

/**
 * All persisted state for the module. Raw storage values are typed `unknown` and sanitised on read,
 * so corrupt or hand-edited localStorage can never crash the page.
 * ECNs are seeded with three examples only when the key has never been written (first load).
 */
export function useChangesStore() {
  const [seed] = useState(() => seedEcns(new Date()).ecns)
  const [rawEcns, setEcns] = usePersistentState<unknown>(KEYS.ecns, seed)
  const [rawCounters, setCounters] = usePersistentState<unknown>(KEYS.ecnCounters, {})
  const [rawHandovers, setHandovers] = usePersistentState<unknown>(KEYS.handovers, [])
  const [rawActions, setActions] = usePersistentState<unknown>(KEYS.actions, [])

  const ecns = useMemo(() => sanitizeEcns(rawEcns), [rawEcns])
  const counters = useMemo(() => sanitizeCounters(rawCounters), [rawCounters])
  const handovers = useMemo(() => sanitizeHandovers(rawHandovers), [rawHandovers])
  const actions = useMemo(() => sanitizeActions(rawActions), [rawActions])

  return {
    ecns,
    counters,
    handovers,
    actions,
    setEcns: setEcns as (v: Ecn[]) => void,
    setCounters: setCounters as (v: EcnCounters) => void,
    setHandovers: setHandovers as (v: Handover[]) => void,
    setActions: setActions as (v: ActionItem[]) => void,
  }
}

export type ChangesStore = ReturnType<typeof useChangesStore>
