import type { Tone } from '../components/ui'

/** A headline number a module contributes to the home dashboard. */
export interface DashboardTile {
  label: string
  value: string
  tone?: Tone
  hint?: string
}
