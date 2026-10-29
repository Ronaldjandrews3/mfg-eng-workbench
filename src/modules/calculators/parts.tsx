import type { ReactNode } from 'react'
import { Field } from '../../components/ui'

/** Numeric input bound to a string value (so blanks and partial entries survive persistence). */
export function NumField({ label, value, onChange, suffix, hint, min, step = 'any' }: { label: string; value: string; onChange: (v: string) => void; suffix?: string; hint?: string; min?: number; step?: string }) {
  return <Field label={label} type="number" inputMode="decimal" step={step} min={min} value={value} suffix={suffix} hint={hint} onChange={(e) => onChange(e.target.value)} />
}

/** Validation message; rendered instead of results when inputs are impossible. */
export function InputError({ children }: { children: ReactNode }) {
  return (
    <div className="callout bad" role="alert">
      {children}
    </div>
  )
}

export function Formula({ children }: { children: ReactNode }) {
  return <p className="muted calc-formula">{children}</p>
}
