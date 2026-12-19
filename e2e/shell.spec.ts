import { expect, test } from '@playwright/test'

const PAGES = [
  { link: 'Calculators', heading: /calculators/i },
  { link: 'SPC & Capability', heading: /spc|capability/i },
  { link: 'Downtime & OEE', heading: /downtime/i },
  { link: 'PFMEA & Root Cause', heading: /pfmea|root cause|quality/i },
  { link: 'Changes & Handover', heading: /change|handover/i },
]

test('dashboard loads with no console errors', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible()
  const week = page.getByRole('figure', { name: 'Daily downtime in minutes' })
  await expect(week).toContainText('Includes demo data')
  await expect(week.locator('time')).toHaveCount(7)
  await expect(page.getByRole('link', { name: 'Ronald Andrews portfolio, project 07' })).toHaveAttribute('href', /#demo-mfg-eng-workbench$/)
  expect(errors).toEqual([])
})

test('every module is reachable from the navigation', async ({ page, isMobile }) => {
  await page.goto('/')
  for (const p of PAGES) {
    if (isMobile) await page.getByRole('button', { name: 'Menu' }).click()
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: p.link }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(p.heading)
  }
})

test('unknown routes redirect to the dashboard', async ({ page }) => {
  await page.goto('/#/does-not-exist')
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible()
})

test('no horizontal page scroll on any page', async ({ page }) => {
  for (const path of ['/', '/calculators', '/spc', '/downtime', '/quality', '/changes']) {
    await page.goto('/#' + path)
    await page.waitForLoadState('networkidle')
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow, `horizontal overflow on ${path}`).toBeLessThanOrEqual(1)
  }
})
