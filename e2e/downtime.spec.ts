import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { collectPageErrors, expectStat, localDate, openRoute } from './helpers'

let pageErrors: string[] = []

test.beforeEach(async ({ page }) => {
  pageErrors = collectPageErrors(page)
  await openRoute(page, '/downtime', 'Downtime & OEE')
})

test.afterEach(() => {
  expect(pageErrors, 'uncaught page errors').toEqual([])
})

const field = (page: Page, label: string) => page.getByLabel(label, { exact: true })
const eventLog = (page: Page) => page.getByRole('region', { name: /^Event log \(\d+\)$/ })
const eventTable = (page: Page) => page.getByRole('table', { name: 'Downtime events' })

const YESTERDAY = localDate(-1)
const MACHINE = 'Robot Cell 9'

/** Log a 300 min unplanned Quality stop yesterday 08:00 using the duration mode of the form. */
async function logRobotStop(page: Page) {
  const form = page.getByRole('form', { name: 'Log downtime event' })
  await field(page, 'Machine').fill(MACHINE)
  await field(page, 'Line').fill('Line 4')
  await field(page, 'Category').selectOption('Quality')
  await field(page, 'Type').selectOption({ label: 'Unplanned' })
  await field(page, 'Start').fill(`${YESTERDAY}T08:00`)
  await field(page, 'End by').selectOption({ label: 'Duration (minutes)' })
  await field(page, 'Duration').fill('300')
  await field(page, 'Reported by').fill('QA Tester')
  await field(page, 'Reason / description').fill('Gripper vacuum loss — parts dropped')
  await form.getByRole('button', { name: 'Add event' }).click()
}

async function paretoTop(page: Page) {
  await page.getByRole('tab', { name: 'Pareto & reliability' }).click()
  return page.getByTestId('pareto-top')
}

test('demo data is seeded on first visit with Mechanical as the top loss', async ({ page }) => {
  await expect(eventLog(page)).toHaveAccessibleName('Event log (15)')
  await expectStat(page, 'Top loss', 'Mechanical')
  await expect(await paretoTop(page)).toHaveText(/Top loss: Mechanical — 255 min/)
})

test('add an event through the form: it appears in the log and the Pareto updates', async ({ page }) => {
  // Empty submit is refused with field errors.
  await page.getByRole('form', { name: 'Log downtime event' }).getByRole('button', { name: 'Add event' }).click()
  await expect(page.getByRole('alert')).toContainText('Machine is required')
  await expect(page.getByRole('alert')).toContainText('Start date-time is required')

  await logRobotStop(page)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(eventLog(page)).toHaveAccessibleName('Event log (16)')
  const row = eventTable(page).getByRole('row').filter({ hasText: MACHINE })
  await expect(row).toHaveCount(1)
  await expect(row).toContainText(`${YESTERDAY} 08:00`)
  await expect(row).toContainText('300')
  await expect(row).toContainText('Line 4')
  await expect(row).toContainText('Quality')
  await expect(row).toContainText('Unplanned')
  await expect(row).toContainText('Gripper vacuum loss')

  // Seed Quality = 35 min, + 300 → 335 min overtakes Mechanical (255 min).
  await expectStat(page, 'Top loss', 'Quality')
  await expect(await paretoTop(page)).toHaveText(/Top loss: Quality — 335 min/)
  const paretoRow = page.getByRole('table', { name: 'Pareto table' }).getByRole('row').nth(1)
  await expect(paretoRow).toContainText('Quality')
  await expect(paretoRow).toContainText('Vital few')

  // Survives a reload.
  await page.reload()
  await expect(eventTable(page).getByRole('row').filter({ hasText: MACHINE })).toHaveCount(1)
})

test('edit and delete an event', async ({ page }) => {
  await logRobotStop(page)
  const label = `${MACHINE} event at ${YESTERDAY} 08:00`

  await page.getByRole('button', { name: `Edit ${label}` }).click()
  const editForm = page.getByRole('form', { name: 'Edit downtime event' })
  await expect(editForm).toBeVisible()
  await expect(field(page, 'Machine')).toHaveValue(MACHINE)
  await expect(field(page, 'End')).toHaveValue(`${YESTERDAY}T13:00`)
  await field(page, 'End').fill(`${YESTERDAY}T09:00`)
  await field(page, 'Reason / description').fill('Vacuum generator replaced')
  await editForm.getByRole('button', { name: 'Save changes' }).click()

  await expect(page.getByRole('form', { name: 'Log downtime event' })).toBeVisible()
  const row = eventTable(page).getByRole('row').filter({ hasText: MACHINE })
  await expect(row).toContainText('Vacuum generator replaced')
  await expect(row.getByRole('cell', { name: '60', exact: true })).toBeVisible()
  await expect(eventLog(page)).toHaveAccessibleName('Event log (16)')
  // Quality is back to 35 + 60 = 95 min, so Mechanical leads again.
  await expectStat(page, 'Top loss', 'Mechanical')

  // Dismissing the confirmation keeps the event.
  page.once('dialog', (d) => d.dismiss())
  await page.getByRole('button', { name: `Delete ${label}` }).click()
  await expect(row).toHaveCount(1)

  page.once('dialog', (d) => {
    expect(d.message()).toBe(`Delete the Quality event on ${MACHINE}?`)
    return d.accept()
  })
  await page.getByRole('button', { name: `Delete ${label}` }).click()
  await expect(row).toHaveCount(0)
  await expect(eventLog(page)).toHaveAccessibleName('Event log (15)')
})

test('CSV export downloads the filtered events', async ({ page }) => {
  await logRobotStop(page)

  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export CSV' }).click()
  const download = await downloadPromise

  expect(download.suggestedFilename()).toBe(`downtime-${localDate(-13)}_to_${localDate(0)}.csv`)
  const path = await download.path()
  const csv = await readFile(path, 'utf8')
  const lines = csv.split('\r\n')
  expect(lines[0]).toBe('machine,line,category,reason,start,end,duration_min,type,reported_by')
  expect(lines).toHaveLength(1 + 16)
  expect(lines).toContain(`${MACHINE},Line 4,Quality,Gripper vacuum loss — parts dropped,${YESTERDAY} 08:00,${YESTERDAY} 13:00,300,Unplanned,QA Tester`)
})

test('clear demo data leaves only the user’s own events, also after reload', async ({ page }) => {
  await logRobotStop(page)
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Clear demo data' }).click()

  await expect(eventLog(page)).toHaveAccessibleName('Event log (1)')
  await expect(page.getByRole('button', { name: 'Clear demo data' })).toHaveCount(0)
  await page.reload()
  await expect(eventLog(page)).toHaveAccessibleName('Event log (1)')
  await expectStat(page, 'Downtime in range', '300', 'min')

  await openRoute(page, '/', 'Dashboard')
  const week = page.getByRole('figure', { name: 'Daily downtime in minutes' })
  await expect(week).not.toContainText('Includes demo data')
  await expect(week).toContainText('300')
  await expectStat(page, 'Downtime, last 7 days', '300 min')
})

test('shift OEE entry computes A × P × Q and is saved to the history', async ({ page }) => {
  await page.getByRole('tab', { name: 'Shift OEE' }).click()
  const form = page.getByRole('form', { name: 'Shift OEE entry' })

  await expect(field(page, 'Shift date')).toHaveValue(localDate(0))
  await field(page, 'OEE line').fill('Line 9')
  await field(page, 'Shift').selectOption('3rd')
  // A = 400/500 = 80 %; P = 60 s × 380 / 60 / 400 min = 95 %; Q = 361/380 = 95 % → OEE 72.2 %.
  await field(page, 'Planned time').fill('500')
  await field(page, 'Run time').fill('400')
  await field(page, 'Ideal cycle time').fill('60')
  await field(page, 'Total count').fill('380')
  await field(page, 'Good count').fill('390')
  await expect(form.getByRole('alert')).toContainText('Good count cannot exceed total count')
  await field(page, 'Good count').fill('361')
  await expect(form.getByRole('alert')).toHaveCount(0)

  await expectStat(form, 'Availability', '80.0%')
  await expectStat(form, 'Performance', '95.0%')
  await expectStat(form, 'Quality', '95.0%')
  await expectStat(form, 'OEE', '72.2%')

  await form.getByRole('button', { name: 'Save shift' }).click()
  await expect(field(page, 'Run time')).toHaveValue('')
  const row = page.getByRole('table', { name: 'OEE history' }).getByRole('row').filter({ hasText: 'Line 9' })
  await expect(row).toHaveCount(1)
  await expect(row).toContainText(localDate(0))
  await expect(row).toContainText('3rd')
  await expect(row).toContainText('361 / 380')
  await expect(row).toContainText('72.2%')
})

test('recovery planner compares line losses and preserves the source log', async ({ page }) => {
  const log = () => page.evaluate(() => localStorage.getItem('mew:downtime.events'))
  const before = await log()
  await openRoute(page, '/', 'Dashboard')
  await page.getByRole('link', { name: 'Try the recovery planner' }).click()
  await expect(page).toHaveURL(/#\/downtime\?view=recovery$/)
  await expect(page.getByRole('status')).toContainText('127.5 min recovered')
  await page.getByText('Inspect Mechanical stops (4)').click()
  await expect(page.getByRole('table', { name: 'Modeled stops' }).getByRole('row')).toHaveCount(5)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)

  const cut = page.getByRole('slider', { name: 'Shorten each stop by' })
  await cut.press('End')
  await expect(page.getByRole('status')).toContainText('255 min recovered')
  await field(page, 'Group unplanned stops by').selectOption('machine')
  await field(page, 'Improvement target').selectOption('CNC 4')
  await expect(page.getByRole('status')).toContainText('85 min recovered')
  await cut.press('Home')
  await expect(page.getByRole('status')).toContainText('0 min recovered')
  await page.getByRole('button', { name: 'Reset scenario' }).click()
  await expect(page.getByRole('status')).toContainText('127.5 min recovered')

  await page.getByRole('button', { name: 'Try overlapping stops' }).click()
  await expect(page.getByRole('status')).toContainText('15 min recovered')
  await expect(page.getByText(/30 min trimmed in range/)).toContainText('15 min overlap')
  await cut.press('End')
  await expect(page.getByRole('status')).toContainText('45 min recovered')
  await page.getByRole('button', { name: 'Return to logged stops' }).click()
  await page.getByText(/^Filters ·/).click()
  await field(page, 'Filter category').selectOption('Planned maintenance')
  await expect(page.getByText(/No unplanned stops match/)).toBeVisible()
  await page.getByRole('button', { name: 'Reset filters' }).click()
  await expect(page.getByRole('status')).toContainText('127.5 min recovered')
  await page.reload()
  await expect(page.getByRole('tab', { name: 'Recovery planner' })).toHaveAttribute('aria-selected', 'true')
  expect(await log()).toEqual(before)
})
