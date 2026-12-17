import { test, expect } from '@playwright/test'
import { holidayNoticeActive } from '../src/components/shop/holiday-notice'

/**
 * Christmas notice for bee pollen and royal jelly (src/components/shop/holiday-notice.ts):
 * a strip above the announcement bar on every page, and a box on those two
 * products' pages only. Skipped once the notice has expired.
 */

test.skip(!holidayNoticeActive(), 'the holiday notice has expired')

test('the strip sits above the announcement bar, in each language', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('Γύρη & βασιλικός πολτός:').first()).toBeVisible()
  await page.goto('/en/')
  await expect(page.getByText('Bee pollen & royal jelly:').first()).toBeVisible()
})

test('pollen and royal jelly pages carry the notice, other products do not', async ({ page }) => {
  for (const handle of ['gyri-oros-machaira', 'vasilikos-poltos-oros-machaira']) {
    await page.goto(`/product/${handle}/`)
    await expect(page.getByTestId('holiday-notice')).toContainText('20 Δεκεμβρίου')
  }
  await page.goto('/product/thymarisio-meli-oros-machaira/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByTestId('holiday-notice')).toHaveCount(0)
})
