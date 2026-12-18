import { test, expect } from '@playwright/test'
import { activeNotices } from '../src/components/shop/holiday-notice'

/**
 * Seasonal delivery notices (src/components/shop/holiday-notice.ts): a strip
 * above the announcement bar on every page, the notices taking turns in it, and
 * a box on the pages of the products each notice is about. Each check skips
 * itself once its notice has expired.
 */

/** Long enough for the strip to come round to any notice (4 s each). */
const ROTATION = { timeout: 10_000 }

const pollen = activeNotices().includes('pollen')
const packages = activeNotices().includes('packages')

test('pollen & royal jelly: strip in each language, box on their two pages only', async ({ page }) => {
  test.skip(!pollen, 'the pollen notice has expired')
  await page.goto('/')
  await expect(page.getByTestId('seasonal-notices')).toContainText('Γύρη & βασιλικός πολτός:', ROTATION)
  await page.goto('/en/')
  await expect(page.getByTestId('seasonal-notices')).toContainText('Bee pollen & royal jelly:', ROTATION)
  for (const handle of ['gyri-oros-machaira', 'vasilikos-poltos-oros-machaira']) {
    await page.goto(`/product/${handle}/`)
    await expect(page.getByTestId('holiday-notice')).toContainText('20 Δεκεμβρίου')
  }
})

test('gift packages: strip in each language, box on a package page', async ({ page }) => {
  test.skip(!packages, 'the gift packages notice has expired')
  await page.goto('/')
  await expect(page.getByTestId('seasonal-notices')).toContainText('Πακέτα δώρων:', ROTATION)
  await page.goto('/en/')
  await expect(page.getByTestId('seasonal-notices')).toContainText('Gift packages:', ROTATION)
  await page.goto('/product/nectar-gift-set/')
  await expect(page.getByTestId('holiday-notice')).toContainText('27 Δεκεμβρίου')
})

test('other products carry no notice', async ({ page }) => {
  await page.goto('/product/thymarisio-meli-oros-machaira/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByTestId('holiday-notice')).toHaveCount(0)
})
