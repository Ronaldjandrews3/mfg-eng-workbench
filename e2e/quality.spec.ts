import { expect, test, type Page } from '@playwright/test'
import { collectPageErrors, expectStat, openRoute, stat } from './helpers'

let pageErrors: string[] = []

test.beforeEach(async ({ page }) => {
  pageErrors = collectPageErrors(page)
  await openRoute(page, '/quality', 'PFMEA & Root Cause')
})

test.afterEach(() => {
  expect(pageErrors, 'uncaught page errors').toEqual([])
})

const field = (page: Page, label: string) => page.getByLabel(label, { exact: true })

async function openTab(page: Page, name: string) {
  await page.getByRole('tab', { name, exact: true }).click()
  await expect(page.getByRole('tabpanel', { name })).toBeVisible()
}

async function addFailureMode(page: Page, r: { step: string; mode: string; s: string; o: string; d: string }) {
  await page.getByRole('button', { name: 'Add failure mode' }).click()
  const editor = page.getByRole('form', { name: 'PFMEA row editor' })
  await field(page, 'Process step').fill(r.step)
  await field(page, 'Failure mode').fill(r.mode)
  await field(page, 'Severity (S)').fill(r.s)
  await field(page, 'Occurrence (O)').fill(r.o)
  await field(page, 'Detection (D)').fill(r.d)
  return editor
}

test('PFMEA: new rows get RPN and AIAG-VDA Action Priority, re-rating lowers AP', async ({ page }) => {
  await openTab(page, 'PFMEA')
  const table = page.getByRole('table', { name: 'PFMEA rows' })

  // First visit shows the four example rows: AP before H2 / M1 / L1, after actions H1 / M0 / L3, max RPN 252.
  await expect(table.getByRole('row')).toHaveCount(1 + 4)
  await expectStat(page, 'High AP (before)', '2')
  await expectStat(page, 'High AP (after actions)', '1')
  await expect(stat(page, 'Max RPN')).toHaveText(/^Max RPN\s*252/)

  // Validation: missing step / mode and an out-of-range rating.
  await page.getByRole('button', { name: 'Add failure mode' }).click()
  await field(page, 'Severity (S)').fill('11')
  await page.getByRole('button', { name: 'Save row' }).click()
  const errors = page.getByRole('alert')
  await expect(errors).toContainText('Process step is required')
  await expect(errors).toContainText('Failure mode is required')
  await expect(errors).toContainText('Severity must be a whole number from 1 to 10')
  await page.getByRole('button', { name: 'Cancel' }).click()

  // S9 / O6 / D5 → RPN 270, AP High (S 9-10 with O 6-7 is High for every D).
  let editor = await addFailureMode(page, { step: 'OP35 press-fit seal', mode: 'Seal cocked during pressing', s: '9', o: '6', d: '5' })
  await expect(editor.getByTestId('preview-rpn')).toHaveText('270')
  await expect(editor.getByTitle('Action Priority High')).toBeVisible()
  await editor.getByRole('button', { name: 'Save row' }).click()
  await expect(editor).toHaveCount(0)

  // S5 / O3 / D4 → RPN 60, AP Low.
  editor = await addFailureMode(page, { step: 'OP60 label', mode: 'Label skewed', s: '5', o: '3', d: '4' })
  await expect(editor.getByTestId('preview-rpn')).toHaveText('60')
  await expect(editor.getByTitle('Action Priority Low')).toBeVisible()
  await editor.getByRole('button', { name: 'Save row' }).click()

  const seal = table.getByRole('row').filter({ hasText: 'Seal cocked during pressing' })
  const label = table.getByRole('row').filter({ hasText: 'Label skewed' })
  await expect(seal.getByRole('cell', { name: '270', exact: true })).toBeVisible()
  await expect(seal.getByTitle('Action Priority High')).toBeVisible()
  await expect(label.getByRole('cell', { name: '60', exact: true })).toBeVisible()
  await expect(label.getByTitle('Action Priority Low')).toBeVisible()
  // Default sort is AP descending: the Low row is listed after every High row.
  await expect(table.getByRole('row').nth(1).getByTitle('Action Priority High')).toBeVisible()

  await expectStat(page, 'Failure modes', '6')
  await expectStat(page, 'High AP (before)', '3')
  await expectStat(page, 'High AP (after actions)', '2')
  await expect(stat(page, 'Max RPN')).toHaveText(/^Max RPN\s*270/)
  await page.getByLabel('Filter by AP', { exact: true }).selectOption('H')
  await expect(table.getByRole('row')).toHaveCount(1 + 3)
  await page.getByLabel('Filter by AP', { exact: true }).selectOption('All')

  // Add an action and re-rate occurrence 2 / detection 3 → S9 O2 D3 = RPN 54, AP Low.
  await page.getByRole('button', { name: 'Edit Seal cocked during pressing' }).click()
  editor = page.getByRole('form', { name: 'PFMEA row editor' })
  await expect(field(page, 'Severity (S)')).toHaveValue('9')
  await field(page, 'Recommended action').fill('Add force-distance monitoring to press')
  await field(page, 'Owner').fill('R. Singh')
  await field(page, 'Status').selectOption('Done')
  await field(page, 'Occurrence after action').fill('2')
  await field(page, 'Detection after action').fill('3')
  await editor.getByRole('button', { name: 'Save row' }).click()

  await expect(seal).toContainText('9/2/3')
  await expect(seal.getByRole('cell', { name: '54', exact: true })).toBeVisible()
  await expect(seal).toContainText('Done')
  await expectStat(page, 'High AP (before)', '3')
  await expectStat(page, 'High AP (after actions)', '1')

  // Rows persist.
  await page.reload()
  await expect(table.getByRole('row')).toHaveCount(1 + 6)
  await expect(seal.getByRole('cell', { name: '54', exact: true })).toBeVisible()
})

test('PFMEA: delete needs a second confirming click', async ({ page }) => {
  await openTab(page, 'PFMEA')
  const table = page.getByRole('table', { name: 'PFMEA rows' })
  const editor = await addFailureMode(page, { step: 'OP10 wash', mode: 'Residual chips', s: '6', o: '4', d: '6' })
  await editor.getByRole('button', { name: 'Save row' }).click()
  await expect(table.getByRole('row')).toHaveCount(1 + 5)

  await page.getByRole('button', { name: 'Delete Residual chips' }).click()
  await expect(table.getByRole('row')).toHaveCount(1 + 5)
  await page.getByRole('button', { name: 'Confirm delete Residual chips' }).click()
  await expect(table.getByRole('row')).toHaveCount(1 + 4)
  await expect(table).not.toContainText('Residual chips')
})

test('5 Whys: create an analysis, answer the whys and mark it complete', async ({ page }) => {
  await openTab(page, '5 Whys')
  const create = page.getByRole('button', { name: 'Create analysis' })
  await expect(create).toBeDisabled()

  await field(page, 'Problem statement').fill('Line 3 press-fit rejects up from 0.2% to 1.8%')
  await create.click()
  await expect(field(page, 'Problem statement')).toHaveValue('')

  const list = page.getByRole('list', { name: '5 Whys analyses' })
  await expect(list.getByRole('listitem')).toHaveCount(1)
  await expect(list).toContainText('Line 3 press-fit rejects')
  await expect(list).toContainText('Open')

  const card = page.getByRole('region', { name: '5 Whys', exact: true })
  await expect(field(page, 'Problem')).toHaveValue('Line 3 press-fit rejects up from 0.2% to 1.8%')

  // Completing too early lists what is missing.
  await card.getByRole('button', { name: 'Mark complete' }).click()
  await expect(card.getByRole('alert')).toContainText('Answer at least one "Why?".')
  await expect(card.getByRole('alert')).toContainText('Root cause must be filled in before marking complete.')

  await field(page, 'Why 1').fill('Bearings are not fully seated')
  await card.getByRole('button', { name: 'Add why' }).click()
  await field(page, 'Why 2').fill('Press force drifts low after warm-up')
  await card.getByRole('button', { name: 'Add why' }).click()
  await field(page, 'Why 3').fill('Hydraulic oil temperature not controlled')
  await expect(card).toContainText('3 of')
  await field(page, 'Root cause').fill('No oil cooler on press P-14')
  await field(page, 'Countermeasure').fill('Install oil cooler and force monitoring')
  await field(page, 'Owner').fill('Maintenance')
  await card.getByRole('button', { name: 'Mark complete' }).click()

  await expect(card.getByRole('alert')).toHaveCount(0)
  await expect(card.getByRole('button', { name: 'Reopen' })).toBeVisible()
  await expect(list).toContainText('Complete')
  await expect(list).toContainText('Root cause: No oil cooler on press P-14')

  await page.reload()
  await openTab(page, '5 Whys')
  await expect(page.getByRole('list', { name: '5 Whys analyses' })).toContainText('Complete')
})

test('Fishbone: create a diagram, add causes and flag the likely root cause', async ({ page }) => {
  await openTab(page, 'Fishbone')
  await field(page, 'Problem / effect').fill('Porosity in OP30 welds')
  await page.getByRole('button', { name: 'Create diagram' }).click()

  await expect(page.getByRole('region', { name: 'Effect: Porosity in OP30 welds' })).toBeVisible()
  const machine = page.getByRole('region', { name: 'Machine', exact: true })
  await expect(machine.getByText('No causes yet.')).toBeVisible()

  await field(page, 'New Machine cause').fill('Worn contact tip')
  await machine.getByRole('button', { name: 'Add Machine cause' }).click()
  await expect(field(page, 'New Machine cause')).toHaveValue('')
  // Enter submits too.
  await field(page, 'New Material cause').fill('Oily wire spool')
  await field(page, 'New Material cause').press('Enter')

  const machineCauses = page.getByRole('list', { name: 'Machine causes' })
  await expect(machineCauses.getByRole('listitem')).toHaveCount(1)
  await expect(machineCauses).toContainText('Worn contact tip')
  await expect(page.getByRole('list', { name: 'Material causes' })).toContainText('Oily wire spool')
  await expect(page.getByRole('group', { name: 'Saved diagrams' }).getByRole('button', { name: 'Porosity in OP30 welds (2)' })).toBeVisible()

  await machineCauses.getByRole('checkbox', { name: 'Likely root cause: Worn contact tip' }).check()
  await expect(machineCauses).toContainText('Likely root cause')

  await machineCauses.getByRole('button', { name: 'Remove cause Worn contact tip' }).click()
  await expect(machine.getByText('No causes yet.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Porosity in OP30 welds (1)' })).toBeVisible()
})

test('8D: completing disciplines drives progress; closing needs all nine', async ({ page }) => {
  await openTab(page, '8D Reports')
  await field(page, 'Report title').fill('Customer complaint #4471 – cracked brackets')
  await page.getByRole('button', { name: 'Create report' }).click()

  const progress = page.getByRole('progressbar', { name: '8D progress' })
  await expect(progress).toHaveAttribute('aria-valuenow', '0')
  await expect(page.getByTestId('eightd-progress')).toHaveText('0%')

  await field(page, 'D0 status').selectOption('Complete')
  await expect(progress).toHaveAttribute('aria-valuenow', '11')
  await expect(page.getByTestId('eightd-progress')).toHaveText('11%')
  await expect(page.getByText('1 of 9 disciplines complete')).toBeVisible()
  const listRow = page.getByRole('table', { name: '8D reports' }).getByRole('row').filter({ hasText: 'Customer complaint #4471' })
  await expect(listRow).toContainText('11%')

  // "In progress" does not count as complete.
  await field(page, 'D1 status').selectOption('In progress')
  await expect(progress).toHaveAttribute('aria-valuenow', '11')

  await page.getByRole('button', { name: 'Close report' }).click()
  await expect(page.getByRole('alert')).toContainText('All disciplines must be complete before closing (missing: D1, D2, D3, D4, D5, D6, D7, D8).')

  for (const d of ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8']) await field(page, `${d} status`).selectOption('Complete')
  await expect(progress).toHaveAttribute('aria-valuenow', '100')
  await page.getByRole('button', { name: 'Close report' }).click()

  await expect(page.getByRole('button', { name: 'Reopen report' })).toBeVisible()
  await expect(listRow).toContainText('Closed')
  await expect(listRow).toContainText('100%')
  await expect(field(page, 'Closed')).not.toHaveValue('')
})
