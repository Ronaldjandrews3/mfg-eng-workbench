import { expect, test, type Page } from '@playwright/test'
import { collectPageErrors, expectStat, openRoute } from './helpers'

let pageErrors: string[] = []

test.beforeEach(async ({ page }) => {
  pageErrors = collectPageErrors(page)
  await openRoute(page, '/calculators', 'Calculators')
})

test.afterEach(() => {
  expect(pageErrors, 'uncaught page errors').toEqual([])
})

async function openTab(page: Page, name: string) {
  await page.getByRole('tab', { name, exact: true }).click()
  await expect(page.getByRole('tabpanel', { name })).toBeVisible()
}

const input = (page: Page, label: string) => page.getByLabel(label, { exact: true })

test('takt time from shift pattern and demand, with line capacity check', async ({ page }) => {
  await openTab(page, 'Takt & line rate')

  // 1 shift of 450 min with 30 min breaks = 420 min = 25 200 s; 25 200 s ÷ 400 units = 63 s/unit.
  await input(page, 'Shift length').fill('450')
  await input(page, 'Breaks per shift').fill('30')
  await input(page, 'Shifts per day').fill('1')
  await input(page, 'Customer demand').fill('400')
  await input(page, 'Total work content').fill('200')
  await input(page, 'Stations available').fill('3')

  const results = page.getByRole('region', { name: 'Takt results' })
  await expectStat(results, 'Takt time', '63', 's/unit')
  await expectStat(results, 'Required output', '57.1', 'units/h')
  await expectStat(results, 'Available time', '420', 'min/day')
  // ⌈200 ÷ 63⌉ = 4 stations needed, only 3 available → 25 200 × 3 ÷ 200 = 378 units/day.
  await expectStat(results, 'Required stations', '4')
  await expect(results.getByRole('status')).toHaveText('Line cannot meet demand: 3 station(s) give only 378 units/day — need 4.')

  await input(page, 'Stations available').fill('4')
  await expect(results.getByRole('status')).toHaveText('Line can meet demand: 4 station(s) give about 504 units/day.')

  // Impossible input is reported instead of a number.
  await input(page, 'Breaks per shift').fill('450')
  await expect(results.getByRole('alert')).toHaveText('Breaks must be shorter than the shift.')
  await expectStat(results, 'Takt time', '—')
})

test('OEE from planned time, downtime, cycle time and counts', async ({ page }) => {
  await openTab(page, 'OEE')

  // A = 360/400 = 90 %; P = 2 s × 9720 / 21 600 s = 90 %; Q = 8748/9720 = 90 % → OEE = 72.9 %.
  await input(page, 'Planned production time').fill('400')
  await input(page, 'Downtime').fill('40')
  await input(page, 'Ideal cycle time').fill('2')
  await input(page, 'Total count').fill('9720')
  await input(page, 'Good count').fill('8748')

  const results = page.getByRole('region', { name: 'OEE results' })
  await expectStat(results, 'Availability', '90.0%')
  await expectStat(results, 'Performance', '90.0%')
  await expectStat(results, 'Quality', '90.0%')
  await expectStat(results, 'OEE', '72.9%')
  await expect(results.getByRole('alert')).toHaveCount(0)

  // More good parts than total parts is rejected.
  await input(page, 'Good count').fill('9721')
  await expect(results.getByRole('alert')).toHaveText('Good count cannot exceed total count.')
  await expectStat(results, 'OEE', '—')
})

test('unit conversion: length and temperature', async ({ page }) => {
  await openTab(page, 'Unit conversion')
  const table = page.getByRole('table', { name: 'Conversion results' })
  const valueFor = (unit: string) => table.getByRole('row').filter({ has: page.getByRole('cell', { name: unit, exact: true }) }).getByRole('cell').nth(1)

  await input(page, 'Quantity').selectOption({ label: 'Length' })
  await input(page, 'From unit').selectOption({ label: 'mm' })
  await input(page, 'Value').fill('25.4')
  await expect(valueFor('in')).toHaveText('1')
  await expect(valueFor('mm')).toHaveText('25.4')
  await expect(valueFor('thou (mil)')).toHaveText('1,000')

  await input(page, 'Quantity').selectOption({ label: 'Temperature' })
  await expect(input(page, 'From unit')).toHaveValue('C')
  await input(page, 'Value').fill('100')
  await expect(valueFor('°F')).toHaveText('212')
  await expect(valueFor('K')).toHaveText('373.15')

  await input(page, 'Value').fill('-300')
  await expect(page.getByRole('alert')).toHaveText('Temperature is below absolute zero (0 K).')
  await expect(valueFor('°F')).toHaveText('—')
})

test('tolerance stack-up: worst case fails while RSS passes, then both pass', async ({ page }) => {
  await openTab(page, 'Tolerance stack-up')
  const dims = page.getByRole('region', { name: 'Stack dimensions' })
  const results = page.getByRole('region', { name: 'Stack results' })

  // Start from an empty loop.
  for (let i = 0; i < 3; i++) await dims.getByRole('button', { name: 'Remove dimension 1' }).click()
  await expect(dims.getByText('No dimensions yet.')).toBeVisible()
  await expect(results.getByRole('alert')).toHaveText('Add at least one dimension to the stack.')

  // Housing 50 ±0.1 opens the gap, shaft 49.6 ±0.05 closes it → gap 0.4, WC 0.25…0.55, RSS 0.4 ± 0.1118.
  await dims.getByRole('button', { name: 'Add dimension' }).click()
  await input(page, 'Dim 1 name').fill('Housing length')
  await input(page, 'Dim 1 nominal').fill('50')
  await input(page, 'Dim 1 plus tol').fill('0.1')
  await input(page, 'Dim 1 minus tol').fill('0.1')
  await input(page, 'Dim 1 direction').selectOption({ label: '+ (opens gap)' })

  await dims.getByRole('button', { name: 'Add dimension' }).click()
  await input(page, 'Dim 2 name').fill('Shaft length')
  await input(page, 'Dim 2 nominal').fill('49.6')
  await input(page, 'Dim 2 plus tol').fill('0.05')
  await input(page, 'Dim 2 minus tol').fill('0.05')
  await input(page, 'Dim 2 direction').selectOption({ label: '− (closes gap)' })

  await input(page, 'Gap LSL').fill('0.28')
  await input(page, 'Gap USL').fill('0.6')

  await expectStat(results, 'Nominal gap', '0.4')
  await expectStat(results, 'Worst-case min', '0.25')
  await expectStat(results, 'Worst-case max', '0.55')
  await expectStat(results, 'RSS min', '0.2882')
  await expectStat(results, 'RSS max', '0.5118')
  await expect(results).toContainText(/Worst case vs spec:\s*FAIL\s*RSS vs spec:\s*PASS/)

  await input(page, 'Gap LSL').fill('0.2')
  await expect(results).toContainText(/Worst case vs spec:\s*PASS\s*RSS vs spec:\s*PASS/)

  await input(page, 'Gap LSL').fill('0.7')
  await expect(results.getByRole('alert')).toHaveText('Gap LSL must not exceed USL.')
})

test('line balancing: station count follows takt', async ({ page }) => {
  await openTab(page, 'Line balancing')
  const results = page.getByRole('region', { name: 'Balance results' })

  // Default tasks 30, 25, 20, 40, 15, 50 s (180 s). At 60 s takt sequential fill gives
  // [30+25] [20+40] [15] [50] = 4 stations; theoretical minimum ⌈180/60⌉ = 3.
  await input(page, 'Line takt time').fill('60')
  await expectStat(results, 'Stations', '4')
  await expectStat(results, 'Theoretical minimum', '3')
  await expectStat(results, 'Balance efficiency (vs. bottleneck)', '75.0%')
  await expectStat(results, 'Efficiency vs. takt', '75.0%') // 180 / (4 × 60)

  // At 70 s: [30+25] [20+40] [15+50] = 3 stations, bottleneck 65 s → 180 / (3 × 65) = 92.3 % vs. bottleneck.
  await input(page, 'Line takt time').fill('70')
  await expectStat(results, 'Stations', '3')
  await expectStat(results, 'Balance efficiency (vs. bottleneck)', '92.3%')
  await expectStat(results, 'Efficiency vs. takt', '85.7%') // 180 / (3 × 70)
  const stations = page.getByRole('region', { name: 'Station loads vs takt' }).getByRole('table')
  await expect(stations.getByRole('row')).toHaveCount(4) // header + 3 stations
  await expect(stations.getByRole('row', { name: /S3/ })).toContainText('Leak test, Label & pack')

  // A task longer than takt is called out.
  await page.getByRole('button', { name: 'Add task' }).click()
  await input(page, 'Task 7 name').fill('Final inspection')
  await input(page, 'Task 7 time').fill('80')
  await expect(results.getByRole('alert')).toContainText('Final inspection is longer than takt')
  await expectStat(results, 'Stations', '4')

  // Takt can be pulled from the Takt tab (defaults: 450 min × 2 shifts ÷ 900 units = 60 s).
  await page.getByRole('button', { name: 'Use takt from Takt tab' }).click()
  await expect(input(page, 'Line takt time')).toHaveValue('60')
})

test('calculator inputs and active tab survive a reload', async ({ page }) => {
  await openTab(page, 'OEE')
  await input(page, 'Planned production time').fill('400')
  await input(page, 'Downtime').fill('40')
  await page.reload()
  await expect(page.getByRole('tab', { name: 'OEE', exact: true })).toHaveAttribute('aria-selected', 'true')
  await expect(input(page, 'Planned production time')).toHaveValue('400')
  await expect(input(page, 'Downtime')).toHaveValue('40')
})
