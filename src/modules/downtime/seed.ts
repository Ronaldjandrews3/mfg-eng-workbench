import { addDays, dayKey, startOfDay, type Category, type DowntimeEvent, type OeeRecord } from './analysis'

type SeedRow = [daysAgo: number, hour: number, minute: number, minutes: number, machine: string, line: string, category: Category, reason: string, planned: boolean, by: string]

// ≈15 realistic stoppages spread across the previous 13 days (never in the future relative to `now`).
const EVENTS: SeedRow[] = [
  [13, 7, 10, 45, 'Press 1', 'Line 1', 'Mechanical', 'Hydraulic hose leak on ram cylinder', false, 'J. Ortiz'],
  [12, 15, 30, 30, 'CNC 4', 'Line 2', 'Changeover/Setup', 'Fixture change for part 7731', false, 'A. Patel'],
  [11, 9, 0, 120, 'Welder 3', 'Line 1', 'Planned maintenance', 'Quarterly tip dresser PM', true, 'Maintenance'],
  [10, 22, 40, 55, 'Packer 6', 'Line 2', 'Material shortage', 'Out of cartons — supplier late', false, 'L. Chen'],
  [9, 10, 15, 25, 'Press 1', 'Line 1', 'Electrical', 'Light curtain fault, reset', false, 'J. Ortiz'],
  [8, 6, 20, 70, 'Press 2', 'Line 1', 'Mechanical', 'Die clamp failure', false, 'R. Singh'],
  [7, 14, 5, 35, 'CNC 5', 'Line 2', 'Quality', 'Bore out of tolerance — tool offset check', false, 'A. Patel'],
  [6, 18, 0, 40, 'CNC 4', 'Line 2', 'Changeover/Setup', 'Changeover to 7740 family', false, 'A. Patel'],
  [5, 8, 45, 90, 'Press 1', 'Line 1', 'Mechanical', 'Main motor bearing noise — replaced', false, 'R. Singh'],
  [4, 23, 30, 20, 'Packer 6', 'Line 2', 'Operator/Labor', 'No relief operator at break', false, 'L. Chen'],
  [4, 11, 0, 60, 'CNC 5', 'Line 2', 'Planned maintenance', 'Coolant change', true, 'Maintenance'],
  [3, 7, 30, 30, 'Welder 3', 'Line 1', 'Electrical', 'Servo drive overcurrent alarm', false, 'J. Ortiz'],
  [2, 16, 10, 50, 'Press 2', 'Line 1', 'Mechanical', 'Feeder jam, bent stock guide', false, 'R. Singh'],
  [2, 9, 20, 15, 'CNC 4', 'Line 2', 'Other', 'Network outage — DNC download failed', false, 'A. Patel'],
  [1, 13, 0, 25, 'Packer 6', 'Line 2', 'Material shortage', 'Label stock not kitted', false, 'L. Chen'],
]

export function seedEvents(now: Date, makeId: () => string): DowntimeEvent[] {
  const today = startOfDay(now)
  return EVENTS.map(([daysAgo, h, m, minutes, machine, line, category, reason, planned, by]) => {
    const day = addDays(today, -daysAgo)
    const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m)
    return {
      id: makeId(),
      machine,
      line,
      category,
      reason,
      start: start.toISOString(),
      end: new Date(start.getTime() + minutes * 60_000).toISOString(),
      planned,
      reportedBy: by,
      demo: true,
    }
  })
}

type OeeSeed = [daysAgo: number, shift: string, line: string, runMin: number, total: number, good: number]
const OEE: OeeSeed[] = [
  [6, '1st', 'Line 1', 420, 770, 748],
  [5, '1st', 'Line 1', 375, 690, 664],
  [4, '1st', 'Line 1', 445, 840, 829],
  [3, '1st', 'Line 1', 430, 800, 771],
  [2, '1st', 'Line 1', 410, 760, 744],
  [1, '1st', 'Line 1', 455, 870, 861],
]

export function seedOee(now: Date, makeId: () => string): OeeRecord[] {
  const today = startOfDay(now)
  return OEE.map(([daysAgo, shift, line, runMin, totalCount, goodCount]) => ({
    id: makeId(),
    date: dayKey(addDays(today, -daysAgo)),
    shift,
    line,
    plannedMin: 480,
    runMin,
    idealCycleSec: 30,
    totalCount,
    goodCount,
    demo: true,
  }))
}
