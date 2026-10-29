export type CsvRow = Record<string, string | number | boolean | null | undefined>

function escapeCell(value: CsvRow[string]): string {
  if (value === null || value === undefined) return ''
  const s = String(value)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** Serialise rows to RFC 4180 CSV. Column order follows `columns`, or the first row's keys. */
export function toCsv(rows: CsvRow[], columns?: string[]): string {
  const cols = columns ?? (rows[0] ? Object.keys(rows[0]) : [])
  const lines = [cols.map(escapeCell).join(',')]
  for (const row of rows) lines.push(cols.map((c) => escapeCell(row[c])).join(','))
  return lines.join('\r\n')
}

export function downloadCsv(filename: string, rows: CsvRow[], columns?: string[]): void {
  const blob = new Blob([toCsv(rows, columns)], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
