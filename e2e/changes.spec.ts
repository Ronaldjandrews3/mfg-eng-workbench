import { expect, test, type Page } from '@playwright/test'
import { collectPageErrors, expectStat, localDate, openRoute } from './helpers'

let pageErrors: string[] = []

test.beforeEach(async ({ page }) => {
  pageErrors = collectPageErrors(page)
  await openRoute(page, '/changes', 'Changes & Handover')
})

test.afterEach(() => {
  expect(pageErrors, 'uncaught page errors').toEqual([])
})

const field = (page: Page, label: string) => page.getByLabel(label, { exact: true })
const YEAR = new Date().getFullYear()
const TODAY = localDate(0)

async function openTab(page: Page, name: string) {
  await page.getByRole('tab', { name, exact: true }).click()
  await expect(page.getByRole('tabpanel', { name })).toBeVisible()
}

async function createEcn(page: Page, title: string) {
  await page.getByRole('button', { name: 'New ECN' }).click()
  await expect(page.getByRole('region', { name: 'New engineering change notice' })).toBeVisible()
  await field(page, 'Title').fill(title)
  await field(page, 'Part number(s)').fill('HSG-7730, HSG-7731')
  await field(page, 'Revision from').fill('G')
  await field(page, 'Revision to').fill('H')
  await field(page, 'Reason').selectOption('Quality')
  await field(page, 'Priority').selectOption('High')
  await field(page, 'Requester').fill('QA Tester')
  await field(page, 'Description').fill('Add chamfer to bore entry to stop seal damage on assembly.')
  await page.getByRole('checkbox', { name: 'Drawing' }).check()
  await page.getByRole('checkbox', { name: 'Control Plan' }).check()
  await page.getByRole('radio', { name: 'Effective date' }).check()
  await field(page, 'Effective from').fill(localDate(14))
  await page.getByRole('button', { name: 'Create ECN' }).click()
}

const workflow = (page: Page) => page.getByRole('region', { name: 'Workflow' })
const history = (page: Page) => page.getByRole('region', { name: 'History' }).getByRole('table')

test('create an ECN: number is ECN-YYYY-NNN and continues the yearly sequence', async ({ page }) => {
  // A title is mandatory.
  await page.getByRole('button', { name: 'New ECN' }).click()
  await page.getByRole('button', { name: 'Create ECN' }).click()
  await expect(page.getByRole('alert')).toHaveText('Title is required.')
  await page.getByRole('button', { name: 'Cancel' }).click()

  await createEcn(page, 'Add chamfer to housing bore')
  const number = page.getByTestId('ecn-number')
  await expect(number).toHaveText(/^ECN-\d{4}-\d{3}$/)
  // Three example ECNs are seeded for the current year, so the next one is 004.
  await expect(number).toHaveText(`ECN-${YEAR}-004`)
  await expect(page.getByRole('status')).toHaveText(`Created ECN-${YEAR}-004`)

  const details = page.getByRole('region', { name: `ECN-${YEAR}-004 — Add chamfer to housing bore` })
  await expect(details).toContainText('HSG-7730, HSG-7731')
  await expect(details).toContainText('G → H')
  await expect(details).toContainText('Drawing, Control Plan')
  await expect(details).toContainText('Draft')

  // Listed with the others, newest first; a second ECN gets 005.
  await page.getByRole('button', { name: '← All change notices' }).click()
  await createEcn(page, 'Second change')
  await expect(number).toHaveText(`ECN-${YEAR}-005`)
  await page.getByRole('button', { name: '← All change notices' }).click()
  const rows = page.getByRole('region', { name: 'Engineering change notices' }).getByRole('table').getByRole('row')
  await expect(rows).toHaveCount(1 + 5)
  await expect(rows.nth(1)).toContainText(`ECN-${YEAR}-005`)

  // Numbers are never reused after a delete.
  await page.getByRole('button', { name: `ECN-${YEAR}-005` }).click()
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await page.getByRole('button', { name: 'Confirm delete' }).click()
  await expect(rows).toHaveCount(1 + 4)
  await createEcn(page, 'Third change')
  await expect(number).toHaveText(`ECN-${YEAR}-006`)
})

test('walk an ECN through the workflow to Closed', async ({ page }) => {
  await createEcn(page, 'Change seal supplier')
  const steps: Array<[button: string, status: string]> = [
    ['Submit', 'Submitted'],
    ['Start review', 'Under review'],
    ['Approve', 'Approved'],
    ['Mark implemented', 'Implemented'],
    ['Close', 'Closed'],
  ]
  for (const [button, status] of steps) {
    await workflow(page).getByRole('button', { name: button, exact: true }).click()
    await expect(page.getByRole('definition').filter({ hasText: new RegExp(`^${status}$`) })).toBeVisible()
    await expect(history(page).getByRole('row').nth(1)).toContainText(`→ ${status}`)
  }
  await expect(workflow(page)).toContainText('This change is closed; no further transitions.')
  await expect(workflow(page).getByRole('button')).toHaveCount(0)
  await expect(history(page).getByRole('row')).toHaveCount(1 + 6)

  // Status survives a reload.
  await page.reload()
  const row = page.getByRole('row').filter({ hasText: `ECN-${YEAR}-004` })
  await expect(row).toContainText('Closed')
})

test('rejecting an ECN requires a comment', async ({ page }) => {
  // Seed ECN 001 is already under review.
  await page.getByRole('button', { name: `ECN-${YEAR}-001` }).click()
  await expect(workflow(page).getByRole('button', { name: 'Approve' })).toBeVisible()

  await workflow(page).getByRole('button', { name: 'Reject' }).click()
  await expect(workflow(page).getByRole('alert')).toHaveText('A comment is required to reject a change')
  await expect(page.getByRole('definition').filter({ hasText: /^Under review$/ })).toBeVisible()

  await field(page, 'Comment (required to reject)').fill('Cost saving does not cover re-qualification')
  await workflow(page).getByRole('button', { name: 'Reject' }).click()
  await expect(workflow(page).getByRole('alert')).toHaveCount(0)
  await expect(page.getByRole('definition').filter({ hasText: /^Rejected$/ })).toBeVisible()
  const last = history(page).getByRole('row').nth(1)
  await expect(last).toContainText('Under review → Rejected')
  await expect(last).toContainText('Cost saving does not cover re-qualification')

  // A rejected change can only be closed out.
  await expect(workflow(page).getByRole('button')).toHaveText(['Close'])
})

test('shift handover: "Start from previous" carries over open issues and machine states', async ({ page }) => {
  await openTab(page, 'Shift Handover')
  await page.getByRole('button', { name: 'New handover' }).click()

  await expect(field(page, 'Date')).toHaveValue(TODAY)
  await field(page, 'Shift').selectOption('A')
  await field(page, 'Line / area').fill('Line 3')
  await field(page, 'Author').fill('Day lead')
  await field(page, 'Produced').fill('450')
  await field(page, 'Target').fill('500')
  await expect(page.getByRole('status', { name: 'Attainment' })).toHaveText('90.0%')
  await page.getByRole('button', { name: 'Add machine' }).click()
  await field(page, 'Machine 1').fill('Press 7')
  await field(page, 'Machine 1 status').selectOption('Down')
  await field(page, 'Machine 1 note').fill('Hydraulic leak at ram')
  await page.getByRole('button', { name: 'Add machine' }).click()
  await field(page, 'Machine 2').fill('Robot 2')
  await field(page, 'Machine 2 note').fill('Ran clean')
  await field(page, 'Open issues (one per line)').fill('Guard sensor intermittent on cell 4\nWaiting on spare seal kit')
  await page.getByRole('button', { name: 'Save handover' }).click()

  const report = page.getByRole('article', { name: 'Handover report' })
  await expect(report.getByRole('heading', { level: 2 })).toHaveText(`Shift handover — Line 3 · ${TODAY} · Shift A — Day`)
  await expect(report.getByRole('list', { name: 'Open issues' }).getByRole('listitem')).toHaveCount(2)

  // Next shift starts from the previous one.
  await page.getByRole('button', { name: '← All handovers' }).click()
  await page.getByRole('button', { name: 'New handover' }).click()
  await expect(field(page, 'Line / area')).toHaveValue('Line 3') // only known line is pre-filled
  await field(page, 'Shift').selectOption('B')
  await field(page, 'Open issues (one per line)').fill('Coolant low on CNC 2')
  await page.getByRole('button', { name: 'Start from previous' }).click()

  await expect(page.getByRole('status').filter({ hasText: 'Carried over' })).toHaveText(`Carried over 2 open issues from ${TODAY} shift A.`)
  await expect(field(page, 'Open issues (one per line)')).toHaveValue('Coolant low on CNC 2\nGuard sensor intermittent on cell 4\nWaiting on spare seal kit')
  await expect(field(page, 'Machine 1')).toHaveValue('Press 7')
  await expect(field(page, 'Machine 1 status')).toHaveValue('Down')
  await expect(field(page, 'Machine 1 note')).toHaveValue('Hydraulic leak at ram')
  await expect(field(page, 'Machine 2')).toHaveValue('Robot 2')
  await expect(field(page, 'Machine 2 status')).toHaveValue('Running')
  await expect(field(page, 'Machine 2 note')).toHaveValue('') // notes of running machines are cleared

  await field(page, 'Author').fill('Swing lead')
  await page.getByRole('button', { name: 'Save handover' }).click()
  await expect(report.getByRole('heading', { level: 2 })).toHaveText(`Shift handover — Line 3 · ${TODAY} · Shift B — Swing`)
  await expect(report.getByRole('list', { name: 'Open issues' }).getByRole('listitem')).toHaveCount(3)

  await page.getByRole('button', { name: '← All handovers' }).click()
  const rows = page.getByRole('region', { name: 'Shift handovers' }).getByRole('table').getByRole('row')
  await expect(rows).toHaveCount(1 + 2)
  await expect(rows.nth(1)).toContainText('Swing lead') // newest first
})

test('"Start from previous" with no earlier handover for the line explains why', async ({ page }) => {
  await openTab(page, 'Shift Handover')
  await page.getByRole('button', { name: 'New handover' }).click()
  await expect(page.getByRole('button', { name: 'Start from previous' })).toBeDisabled()
  await field(page, 'Line / area').fill('Line 8')
  await page.getByRole('button', { name: 'Start from previous' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'No previous handover' })).toHaveText('No previous handover found for “Line 8”.')
})

test('action items: add an overdue item, link it to an ECN and mark it done', async ({ page }) => {
  await openTab(page, 'Action Items')
  await page.getByRole('button', { name: 'Add action' }).click()
  await expect(page.getByRole('alert')).toHaveText('Title is required.')

  await field(page, 'Action title').fill('Update control plan for bore chamfer')
  await field(page, 'Owner').fill('S. Lindqvist')
  await field(page, 'Due date').fill(localDate(-1))
  await field(page, 'Linked ECN').selectOption(`ECN-${YEAR}-002`)
  await expect(field(page, 'Source')).toHaveValue('ECN')
  await page.getByRole('button', { name: 'Add action' }).click()

  const row = page.getByRole('row').filter({ hasText: 'Update control plan for bore chamfer' })
  await expect(row).toContainText('Overdue')
  await expect(row).toContainText(`ECN · ECN-${YEAR}-002`)
  await expectStat(page, 'Open actions', '1')
  await expectStat(page, 'Overdue', '1')

  await row.getByRole('button', { name: 'Mark done: Update control plan for bore chamfer' }).click()
  await expect(row).not.toContainText('Overdue')
  await expect(row.getByRole('button', { name: 'Reopen: Update control plan for bore chamfer' })).toBeVisible()
  await expectStat(page, 'Open actions', '0')
  await expectStat(page, 'Overdue', '0')
  await expectStat(page, 'Done', '1')

  // The ECN link jumps to the change notice, which lists the action.
  await row.getByRole('button', { name: `ECN-${YEAR}-002` }).click()
  const linked = page.getByRole('region', { name: 'Linked action items' })
  await expect(linked).toContainText('Update control plan for bore chamfer — S. Lindqvist')
  await expect(linked).toContainText('Done')
})
