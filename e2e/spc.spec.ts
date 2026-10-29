import { expect, test, type Page } from '@playwright/test'
import { collectPageErrors, expectStat, openRoute, stat } from './helpers'

let pageErrors: string[] = []

test.beforeEach(async ({ page }) => {
  pageErrors = collectPageErrors(page)
  await openRoute(page, '/spc', 'SPC & Capability')
})

test.afterEach(() => {
  expect(pageErrors, 'uncaught page errors').toEqual([])
})

const field = (page: Page, label: string) => page.getByLabel(label, { exact: true })
const capability = (page: Page) => page.getByRole('region', { name: 'Capability' })

/**
 * Four subgroups of five, every subgroup range = 0.02 and grand mean 25.000.
 * σ within = R̄/d2 = 0.02/2.326 = 0.008598 → Cp = Cpk = 0.10 / (6 × 0.008598) = 1.94 for 25.00 ± 0.05.
 */
const CENTRED_DATA = ['25.00\t25.01\t24.99\t25.00\t25.00', '25.01\t25.00\t24.99\t25.00\t25.00', '24.99\t25.00\t25.01\t25.00\t25.00', '25.00\t25.00\t25.00\t25.01\t24.99'].join('\n')

test('sample data shows capability indices and control charts', async ({ page }) => {
  await expect(field(page, 'Active dataset')).toHaveValue('sample-shaft')
  await expect(field(page, 'Dataset name')).toHaveValue('OP20 shaft – sample')
  await expect(page.getByText('125 values read · 25 subgroups of 5 analysed')).toBeVisible()

  const cap = capability(page)
  for (const label of ['Cpk', 'Cp', 'Ppk', 'Pp']) {
    await expect(stat(cap, label)).toHaveText(new RegExp(`^${label}\\s*\\d+\\.\\d{2}`))
  }
  await expect(stat(cap, 'Mean')).toHaveText(/^Mean\s*25\.0\d*\s*mm/)
  await expect(page.getByRole('region', { name: 'X̄ chart (subgroup means, n = 5)' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'R chart (subgroup ranges)' })).toBeVisible()
})

test('pasting a new dataset recalculates Cpk', async ({ page }) => {
  const cpk = stat(capability(page), 'Cpk')
  await expect(cpk).toHaveText(/^Cpk\s*\d+\.\d{2}/)
  const sampleCpk = (await cpk.textContent())?.match(/\d+\.\d{2}/)?.[0]
  expect(sampleCpk).toBeTruthy()

  await page.getByRole('button', { name: 'New dataset' }).click()
  await expect(field(page, 'Dataset name')).toHaveValue('Dataset 3')
  await expect(page.getByText('Not enough data for a control chart yet.')).toBeVisible()

  await field(page, 'Dataset name').fill('OP20 shaft – after fixture change')
  await field(page, 'LSL').fill('24.95')
  await field(page, 'USL').fill('25.05')
  await field(page, 'Measurements').fill(CENTRED_DATA)

  await expect(page.getByText('20 values read · 4 subgroups of 5 analysed')).toBeVisible()
  const cap = capability(page)
  await expectStat(cap, 'Cpk', '1.94')
  await expectStat(cap, 'Cp', '1.94')
  await expect(cap.getByText('Capable (Cpk ≥ 1.33)')).toBeVisible()
  expect(sampleCpk).not.toBe('1.94')

  // Switching back to the sample restores its own result.
  await field(page, 'Active dataset').selectOption({ label: 'OP20 shaft – sample' })
  await expectStat(cap, 'Cpk', sampleCpk as string)
})

test('subgroup size 1 switches to an I-MR chart', async ({ page }) => {
  await field(page, 'Measurements').fill(CENTRED_DATA)
  await field(page, 'Subgroup size (n)').selectOption('1')

  await expect(page.getByText('20 values read · 20 individual points analysed')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Individuals (I) chart' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Moving range (MR) chart' })).toBeVisible()
  await expect(page.getByRole('region', { name: /X̄ chart/ })).toHaveCount(0)

  await page.getByRole('tab', { name: 'Subgroup table' }).click()
  await expect(page.getByRole('region', { name: 'Individual values' })).toBeVisible()
})

test('LSL must be below USL', async ({ page }) => {
  await field(page, 'LSL').fill('25.05')
  await field(page, 'USL').fill('24.95')
  await expect(page.getByRole('alert')).toContainText('LSL must be less than USL.')
  await expect(capability(page)).toHaveCount(0)
  await expect(page.getByText('Capability needs a valid specification')).toBeVisible()

  // Equal limits are just as invalid.
  await field(page, 'USL').fill('25.05')
  await expect(page.getByRole('alert')).toContainText('LSL must be less than USL.')

  await field(page, 'LSL').fill('24.95')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(stat(capability(page), 'Cpk')).toHaveText(/^Cpk\s*\d+\.\d{2}/)
})

test('edited dataset survives a reload', async ({ page }) => {
  await field(page, 'Measurements').fill(CENTRED_DATA)
  await expectStat(capability(page), 'Cpk', '1.94')
  await page.reload()
  await expect(field(page, 'Measurements')).toHaveValue(CENTRED_DATA)
  await expectStat(capability(page), 'Cpk', '1.94')
})
