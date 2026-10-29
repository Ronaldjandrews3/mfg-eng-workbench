import { expect, test, type Page } from '@playwright/test'
import { collectPageErrors, expectStat, openRoute, ROUTES, STORAGE_KEYS } from './helpers'

let pageErrors: string[] = []

test.beforeEach(({ page }) => {
  pageErrors = collectPageErrors(page)
})

test.afterEach(() => {
  expect(pageErrors, 'uncaught page errors').toEqual([])
})

const field = (page: Page, label: string) => page.getByLabel(label, { exact: true })
const YEAR = new Date().getFullYear()

test('data entered in several modules survives a reload and feeds the dashboard tiles', async ({ page }) => {
  // Calculators: takt 63 s, 4 stations needed.
  await openRoute(page, '/calculators', 'Calculators')
  await field(page, 'Shift length').fill('450')
  await field(page, 'Breaks per shift').fill('30')
  await field(page, 'Shifts per day').fill('1')
  await field(page, 'Customer demand').fill('400')
  await field(page, 'Total work content').fill('200')
  await expectStat(page, 'Takt time', '63', 's/unit')

  // Changes: a new ECN (3 seeded + 1 open) and an overdue action item.
  await openRoute(page, '/changes', 'Changes & Handover')
  await page.getByRole('button', { name: 'New ECN' }).click()
  await field(page, 'Title').fill('Persisted change')
  await page.getByRole('button', { name: 'Create ECN' }).click()
  await expect(page.getByTestId('ecn-number')).toHaveText(`ECN-${YEAR}-004`)
  await page.getByRole('tab', { name: 'Action Items' }).click()
  await field(page, 'Action title').fill('Overdue follow-up')
  await field(page, 'Due date').fill('2020-01-01')
  await page.getByRole('button', { name: 'Add action' }).click()
  await expectStat(page, 'Overdue', '1')

  // Quality: a 5 Whys analysis.
  await openRoute(page, '/quality', 'PFMEA & Root Cause')
  await page.getByRole('tab', { name: '5 Whys' }).click()
  await field(page, 'Problem statement').fill('Persisted problem')
  await page.getByRole('button', { name: 'Create analysis' }).click()

  // Full reload of each module: the data is still there.
  await page.reload()
  await expect(page.getByRole('tab', { name: '5 Whys' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('list', { name: '5 Whys analyses' })).toContainText('Persisted problem')

  await openRoute(page, '/calculators', 'Calculators')
  await page.reload()
  await expect(field(page, 'Customer demand')).toHaveValue('400')
  await expectStat(page, 'Takt time', '63', 's/unit')

  await openRoute(page, '/changes', 'Changes & Handover')
  await page.reload()
  await expect(page.getByRole('button', { name: `ECN-${YEAR}-004` })).toBeVisible()
  await page.getByRole('tab', { name: 'Action Items' }).click()
  await expect(page.getByRole('row').filter({ hasText: 'Overdue follow-up' })).toBeVisible()

  // Dashboard tiles reflect what was saved.
  await openRoute(page, '/', 'Dashboard')
  await page.reload()
  const calculators = page.getByRole('region', { name: 'Calculators', exact: true })
  await expectStat(calculators, 'Takt time', '63 s')
  await expect(calculators).toContainText('4 station(s) needed')
  const changes = page.getByRole('region', { name: 'Changes & Handover', exact: true })
  await expectStat(changes, 'Open ECNs', '4', '', '1 awaiting review')
  await expectStat(changes, 'Overdue actions', '1', '', '1 open in total')
  const quality = page.getByRole('region', { name: 'PFMEA & Root Cause', exact: true })
  await expect(quality).toContainText('1 open 5 Whys')

  // And the dashboard links lead back to the module.
  await calculators.getByRole('link', { name: 'Open →' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Calculators')
})

/** Visit every route, and every top-level tab on it, asserting the page still renders. */
async function visitEverything(page: Page) {
  for (const route of ROUTES) {
    await openRoute(page, route.path, route.heading)
    const tablist = page.getByRole('tablist').first()
    if ((await tablist.count()) === 0) continue
    const names = await tablist.getByRole('tab').allTextContents()
    for (const name of names) {
      await tablist.getByRole('tab', { name, exact: true }).click()
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(route.heading)
      await expect(page.getByRole('main')).not.toBeEmpty()
    }
  }
}

function corruptStorage(page: Page, value: string) {
  return page.addInitScript(
    ({ keys, value }) => {
      for (const k of keys) localStorage.setItem('mew:' + k, value)
    },
    { keys: [...STORAGE_KEYS], value },
  )
}

test('unparseable localStorage values never crash any page', async ({ page }) => {
  await corruptStorage(page, '{garbage')
  await visitEverything(page)
})

// Valid JSON of the wrong shape (an older app version, a hand edit, another tool writing the key).
const WRONG_SHAPES = [
  { name: 'null', value: 'null' },
  { name: 'number', value: '42' },
  { name: 'string', value: '"text"' },
  { name: 'empty array', value: '[]' },
  { name: 'empty object', value: '{}' },
  { name: 'array of junk', value: '[null, 1, "x", {}, []]' },
  {
    name: 'objects with missing or mistyped fields',
    value: JSON.stringify({ rows: [null, { id: 7 }], tasks: [null, { time: {} }], tab: 5, takt: [], category: null, from: 3, value: {} }),
  },
  {
    name: 'records with mistyped nested fields',
    value: JSON.stringify([
      { id: 'x', name: 5, raw: 12, n: 'five', whys: 'why', causes: [null, 'c'], disciplines: { D0: null }, equipment: [null, 'eq'], openIssues: 'x', partNumbers: 'p', history: null, affectedDocs: 'Drawing', status: {}, start: '2026-01-01T00:00:00Z', end: '2026-01-02T00:00:00Z', date: 7, shift: [] },
    ]),
  },
] as const

for (const shape of WRONG_SHAPES) {
  test(`wrong-shaped stored JSON (${shape.name}) never crashes any page`, async ({ page }) => {
    await corruptStorage(page, shape.value)
    await visitEverything(page)
  })
}
