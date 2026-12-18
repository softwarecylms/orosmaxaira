import type { ShopCategory } from './shop-content'

/**
 * Seasonal delivery notices — the farm's requests for Christmas 2026.
 *
 * Each notice shows in the strip above the announcement bar, on the pages of
 * the products it is about and at checkout when one of them is in the cart —
 * and disappears by itself at its `until`, so nothing has to be taken down.
 * Every page under [locale] renders per request (the layout is force-dynamic),
 * so the date is checked on each visit, not frozen into a cached page.
 *
 * The wording lives with the rest of the copy: `messages/*.json` (`header.notice*`,
 * the strip), `product-ui.ts` and `checkout-ui.ts` (`seasonalNotices`).
 */

export type SeasonalNoticeId = 'pollen' | 'packages'

type NoticeRule = {
  /** Hidden from this moment on. */
  until: number
  /** The products it is about, by Medusa handle… */
  handles?: string[]
  /** …or every product in a category (new ones included). */
  category?: ShopCategory
}

export const SEASONAL_NOTICES: Record<SeasonalNoticeId, NoticeRule> = {
  // Asked 2026-12-17: Γύρη Μελισσών and Βασιλικός πολτός ordered after
  // 20 December are delivered after the holidays. Gone from 7 January 2027
  // (after Epiphany), Cyprus time.
  pollen: {
    handles: ['gyri-oros-machaira', 'vasilikos-poltos-oros-machaira'],
    until: Date.parse('2027-01-07T00:00:00+02:00'),
  },
  // Asked 2026-12-18: gift packages ordered up to 27 December are delivered in
  // the week before New Year. Gone from 28 December, Cyprus time.
  packages: {
    category: 'Πακέτα Δώρων',
    until: Date.parse('2026-12-28T00:00:00+02:00'),
  },
}

const IDS = Object.keys(SEASONAL_NOTICES) as SeasonalNoticeId[]

/** The notices showing right now, in a fixed order. */
export const activeNotices = (now = Date.now()): SeasonalNoticeId[] =>
  IDS.filter((id) => now < SEASONAL_NOTICES[id].until)

const covers = (rule: NoticeRule, handle: string, category?: ShopCategory) =>
  !!rule.handles?.includes(handle) || (!!rule.category && rule.category === category)

/** The notices a product's page carries right now. */
export const productNotices = (
  product: { handle: string; category?: ShopCategory },
  now = Date.now(),
): SeasonalNoticeId[] =>
  activeNotices(now).filter((id) => covers(SEASONAL_NOTICES[id], product.handle, product.category))

/**
 * Per active notice, the handles of the products it covers — for the checkout,
 * whose cart lines know their handle but not their category. Without a
 * catalogue only the notices listed by handle can be matched.
 */
export function noticeHandles(
  products: { handle?: string; category: ShopCategory }[],
  now = Date.now(),
): Partial<Record<SeasonalNoticeId, string[]>> {
  const out: Partial<Record<SeasonalNoticeId, string[]>> = {}
  for (const id of activeNotices(now)) {
    const rule = SEASONAL_NOTICES[id]
    const matched = products
      .filter((p) => p.handle && covers(rule, p.handle, p.category))
      .map((p) => p.handle as string)
    out[id] = [...new Set([...(rule.handles ?? []), ...matched])]
  }
  return out
}
