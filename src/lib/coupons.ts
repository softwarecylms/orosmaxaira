/**
 * Discount codes — the storefront's OWN extra rules, and nothing else.
 *
 * Which codes exist, what they take off and when they apply is decided by
 * Medusa: create or change a code in the Medusa admin (Promotions) and the
 * checkout asks Medusa to price the cart with it (lib/medusa/coupon-quote.ts).
 * Nothing here has to be touched for a new code to work.
 *
 * This table only holds what Medusa cannot express, per code:
 *   - `noSaleItems`     refused when the cart holds a sale-priced line
 *                       («Τιμή έκπτωσης»); checked on entry and at payment.
 *   - `oncePerCustomer` the Medusa campaign budget allows one use per email;
 *                       lets the checkout say "already used" instead of a
 *                       generic refusal.
 *   - `minSubtotal`     the minimum set on the Medusa promotion, in cents —
 *                       only to tell the customer how much is missing; Medusa
 *                       enforces it either way.
 *
 * Amounts in cents (the storefront's unit); Medusa totals are decimal euros.
 */

export type CouponPolicy = {
  noSaleItems?: boolean
  oncePerCustomer?: boolean
  /** Minimum goods subtotal in cents, before discount and excluding shipping. */
  minSubtotal?: number
}

/** €150,00 in cents — BEE10's minimum (the rule itself lives on the Medusa promotion). */
export const BEE10_MIN_SUBTOTAL = 15000

/** €150,00 in decimal euros — for Medusa, whose totals are major units. */
export const BEE10_MIN_SUBTOTAL_EUR = BEE10_MIN_SUBTOTAL / 100

export const COUPONS: Record<string, CouponPolicy> = {
  BEE10: { minSubtotal: BEE10_MIN_SUBTOTAL },
  WELCOME10: { noSaleItems: true, oncePerCustomer: true },
}

/**
 * The order total in cents, as Stripe will charge it. Medusa keeps a discount's
 * fractions of a cent (10% of €14,25 is €1,425) and Stripe rounds the TOTAL
 * half-up, so round once, at the end — rounding the discount on its own lands a
 * cent the other way and the payment is refused as "total changed".
 * @param discountEur Medusa's exact discount, in euros.
 */
export function totalCents(subtotal: number, shipping: number, discountEur: number): number {
  return Math.round(Number((subtotal + shipping - discountEur * 100).toFixed(6)))
}
