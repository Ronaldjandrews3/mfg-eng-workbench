import { Badge, Button, EmptyState } from '../../components/ui'
import { fmt } from '../../lib/format'
import { eventMinutes, formatDateTime, type DowntimeEvent } from './analysis'

interface Props {
  events: DowntimeEvent[]
  sortDir: 'asc' | 'desc'
  onToggleSort: () => void
  onEdit: (e: DowntimeEvent) => void
  onDelete: (e: DowntimeEvent) => void
  editingId: string | null
}

export function EventTable({ events, sortDir, onToggleSort, onEdit, onDelete, editingId }: Props) {
  if (events.length === 0) return <EmptyState>No downtime events match the current filters.</EmptyState>
  return (
    <div className="table-wrap">
      <table aria-label="Downtime events" className="dt-events-table">
        <thead>
          <tr>
            <th aria-sort={sortDir === 'asc' ? 'ascending' : 'descending'}>
              <button type="button" className="btn btn-ghost" style={{ padding: 0, font: 'inherit', textTransform: 'inherit', color: 'inherit' }} onClick={onToggleSort}>
                Start {sortDir === 'asc' ? '↑' : '↓'}
              </button>
            </th>
            <th className="num">Minutes</th>
            <th>Machine</th>
            <th>Line</th>
            <th>Category</th>
            <th>Type</th>
            <th>Reason</th>
            <th>Reported by</th>
            <th>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {events.map((e) => (
            <tr key={e.id} style={editingId === e.id ? { background: 'var(--info-bg)' } : undefined}>
              <td style={{ whiteSpace: 'nowrap' }}>
                {formatDateTime(e.start)}
                <div className="muted" style={{ fontSize: '0.8rem' }}>
                  to {formatDateTime(e.end)}
                </div>
              </td>
              <td className="num">{fmt(eventMinutes(e), 0)}</td>
              <td>{e.machine}</td>
              <td>{e.line}</td>
              <td>{e.category}</td>
              <td>{e.planned ? <Badge tone="info">Planned</Badge> : <Badge tone="bad">Unplanned</Badge>}</td>
              <td>{e.reason}</td>
              <td>{e.reportedBy}</td>
              <td className="dt-row-actions">
                <Button variant="ghost" onClick={() => onEdit(e)} aria-label={`Edit ${e.machine} event at ${formatDateTime(e.start)}`}>
                  Edit
                </Button>
                <Button variant="danger" onClick={() => onDelete(e)} aria-label={`Delete ${e.machine} event at ${formatDateTime(e.start)}`}>
                  Delete
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
