/** Persisted data model and shipped sample data for the SPC module. */

export interface SpcDataset {
  id: string
  /** Dataset name, e.g. "Line 3 – OP20 shaft". */
  name: string
  /** Characteristic being measured, e.g. "Shaft diameter". */
  characteristic: string
  unit: string
  /** Spec fields are kept as typed text so the form can show and validate partial input. */
  lsl: string
  usl: string
  target: string
  /** Subgroup size 1..10. */
  n: number
  /** Measurements as pasted text, in time order. */
  raw: string
}

export const DATASETS_KEY = 'spc.datasets'
export const ACTIVE_KEY = 'spc.activeId'

/** Shaft diameter 25.00 ± 0.05 mm, 25 subgroups of 5 (one row per subgroup), with a small upward shift late in the run. */
const SHAFT_RAW = `24.992	25.005	25.004	24.998	25.011
25.002	25.006	24.992	24.990	24.998
24.994	25.009	24.986	24.999	25.004
25.009	24.999	24.996	24.998	24.999
25.003	25.009	25.000	25.020	25.001
25.006	25.008	25.005	24.997	25.002
25.001	24.999	25.021	24.992	25.015
24.996	25.016	25.003	25.009	24.996
24.998	24.988	25.006	25.015	25.007
25.010	25.015	25.008	24.995	25.006
25.002	25.006	24.976	25.004	25.005
24.982	25.001	25.017	25.003	25.018
25.006	25.013	25.007	25.010	25.014
25.028	25.008	25.001	25.004	24.995
25.002	25.004	24.985	24.969	24.998
24.995	24.989	24.997	25.018	25.001
25.015	25.018	25.005	25.018	25.024
25.022	25.002	25.008	25.029	25.007
25.014	24.997	25.012	24.978	25.017
25.004	25.006	25.001	25.011	24.976
25.009	25.014	25.027	24.998	25.006
25.005	25.007	25.003	25.003	25.010
25.004	25.007	25.021	25.034	25.020
25.003	25.010	25.008	25.012	25.017
25.032	25.018	25.030	25.016	25.022`

/** Fastener torque, individuals (n = 1), one-sided spec (LSL only). */
const TORQUE_RAW =
  '13.68, 13.42, 13.48, 13.06, 13.70, 13.56, 14.11, 13.48, 13.42, 13.50, 13.87, 13.76, 13.80, 13.99, 13.83, ' +
  '13.32, 13.96, 13.39, 13.77, 14.01, 13.74, 13.92, 13.16, 13.65, 14.08, 13.16, 13.83, 13.72, 13.48, 14.84'

export const SAMPLE_DATASETS: SpcDataset[] = [
  { id: 'sample-shaft', name: 'OP20 shaft – sample', characteristic: 'Shaft diameter', unit: 'mm', lsl: '24.95', usl: '25.05', target: '25.00', n: 5, raw: SHAFT_RAW },
  { id: 'sample-torque', name: 'Cover bolt torque – sample', characteristic: 'Final torque', unit: 'N·m', lsl: '12.5', usl: '', target: '', n: 1, raw: TORQUE_RAW },
]

export function newDataset(id: string, name: string): SpcDataset {
  return { id, name, characteristic: '', unit: 'mm', lsl: '', usl: '', target: '', n: 5, raw: '' }
}

/** Defensive normalisation of whatever came out of localStorage. */
export function sanitizeDatasets(value: unknown): SpcDataset[] {
  if (!Array.isArray(value)) return []
  const str = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : '')
  return value
    .filter((d): d is Record<string, unknown> => typeof d === 'object' && d !== null && typeof (d as { id?: unknown }).id === 'string')
    .map((d) => {
      const n = Number(d.n)
      return {
        id: d.id as string,
        name: str(d.name),
        characteristic: str(d.characteristic),
        unit: str(d.unit),
        lsl: str(d.lsl),
        usl: str(d.usl),
        target: str(d.target),
        n: Number.isInteger(n) && n >= 1 && n <= 10 ? n : 1,
        raw: str(d.raw),
      }
    })
}
