'use server'

import { sdk } from './client'
import { getDefaultRegion } from './region'
import { COUPONS } from '../coupons'

/**
 * What a discount code takes off THIS cart, asked of Medusa itself.
 *
 * The checkout used to know only the codes written into src/lib/coupons.ts, so
 * a code created in the Medusa admin (Promotions) was "invalid" on the site
 * until a developer added it. Now any promotion works as soon as it is active
 * in the admin: we build a throwaway Medusa cart with the customer's lines,
 * apply the code, and read back the discount Medusa computed — so every rule
 * set in the admin (percentage or fixed, minimum order, specific products,
 * dates, usage limits) is honoured exactly, with nothing to keep in step here.
 *
 * `discount` is Medusa's exact figure in euros (it keeps fractions of a cent,
 * e.g. 1.425); the checkout rounds the TOTAL half-up from it, as Stripe does.
 *
 * The cart is never completed, so it never counts as a use of the code. With
 * no email yet, a placeholder is set: a once-per-email budget needs one to
 * price the cart, and the real email is checked again at payment.
 */

export type CouponQuote =
  | { ok: true; code: string; discount: number }
  | { ok: false; reason: 'not_applicable' | 'used' }

const PREVIEW_EMAIL = 'checkout-preview@orosmaxaira.com'
const isEmail = (s?: string | null) => !!s && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim())

export async function quoteCoupon(
  code: string,
  lines: { variantId?: string; quantity: number }[],
  email?: string | null,
): Promise<CouponQuote> {
  const typed = code.trim()
  const items = lines.filter((l) => l.variantId && l.quantity > 0)
  if (!typed || !items.length) return { ok: false, reason: 'not_applicable' }
  try {
    const region = await getDefaultRegion()
    if (!region) return { ok: false, reason: 'not_applicable' }
    const realEmail = isEmail(email)
    const { cart } = await sdk.store.cart.create({
      region_id: region.id,
      email: realEmail ? email!.trim() : PREVIEW_EMAIL,
    })
    for (const l of items) {
      await sdk.store.cart.createLineItem(cart.id, { variant_id: l.variantId!, quantity: l.quantity })
    }
    // Codes are matched as stored in the admin; try what was typed, then upper case.
    for (const candidate of [...new Set([typed, typed.toUpperCase()])]) {
      try {
        await sdk.client.fetch(`/store/carts/${cart.id}/promotions`, {
          method: 'POST',
          body: { promo_codes: [candidate] },
        })
      } catch {
        continue // unknown code — try the next spelling
      }
      const { cart: priced } = await sdk.store.cart.retrieve(cart.id, {
        fields: 'discount_total,promotions.code',
      })
      const applied = (priced?.promotions ?? []).some(
        (p) => (p.code ?? '').toUpperCase() === candidate.toUpperCase(),
      )
      const discount = Number(priced?.discount_total ?? 0)
      if (applied && discount > 0) return { ok: true, code: candidate, discount }
    }
    // Declined with the customer's own email on a once-per-email code: used before.
    const policy = COUPONS[typed.toUpperCase()]
    if (realEmail && policy?.oncePerCustomer) return { ok: false, reason: 'used' }
    return { ok: false, reason: 'not_applicable' }
  } catch {
    return { ok: false, reason: 'not_applicable' }
  }
}
