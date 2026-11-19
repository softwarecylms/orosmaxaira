import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import type { MedusaContainer } from "@medusajs/framework/types"

/**
 * VAT per product.
 *
 * The shop's prices include VAT and Medusa itself calculates none (its tax
 * regions carry no rates), so VAT only exists where we print or report it: the
 * invoice and «Αναλύσεις» → Φόροι. A product's rate is set in the admin on the
 * product page («ΦΠΑ» card) and stored as `metadata.vat_rate` (e.g. 5 or 19).
 * A product without one uses the store-wide rate from the invoice settings.
 *
 * How an order's VAT is split (`splitVat`):
 *   - each line counts at its product's rate, on what it actually cost — its
 *     discount is already inside the line's amount;
 *   - shipping follows the goods it carries, in proportion to their value at
 *     each rate (all at the store rate if there are no paid goods).
 */

export const VAT_KEY = "vat_rate"

/** The product's own rate, or null when none is set. */
export function ownVatRate(metadata: Record<string, unknown> | null | undefined): number | null {
  const raw = metadata?.[VAT_KEY]
  const n = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() ? Number(raw) : NaN
  return Number.isFinite(n) && n >= 0 ? n : null
}

/** product id → its own rate (products with none are left out). */
export async function loadVatRates(container: MedusaContainer, productIds: string[]): Promise<Record<string, number>> {
  const ids = [...new Set(productIds.filter(Boolean))]
  if (!ids.length) return {}
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({ entity: "product", fields: ["id", "metadata"], filters: { id: ids } })
  const rates: Record<string, number> = {}
  for (const p of data as any[]) {
    const rate = ownVatRate(p.metadata)
    if (rate != null) rates[p.id] = rate
  }
  return rates
}

export type VatPart = {
  rate: number
  /** VAT-inclusive amounts at this rate. */
  goods: number
  shipping: number
  /** The VAT inside them. */
  goods_vat: number
  shipping_vat: number
}

export const includedVat = (amount: number, rate: number) => (rate > 0 ? (amount * rate) / (100 + rate) : 0)

/**
 * Split an order's VAT by rate.
 * @param lines what each line cost (after its discount) and its rate
 * @param shipping the shipping charged
 * @param storeRate the rate for shipping when no goods were paid for
 */
export function splitVat(lines: { amount: number; rate: number }[], shipping: number, storeRate: number): VatPart[] {
  const goodsByRate = new Map<number, number>()
  for (const l of lines) {
    if (l.amount > 0) goodsByRate.set(l.rate, (goodsByRate.get(l.rate) ?? 0) + l.amount)
  }
  const goodsTotal = [...goodsByRate.values()].reduce((s, v) => s + v, 0)
  if (!goodsTotal && shipping > 0) goodsByRate.set(storeRate, 0)
  return [...goodsByRate.entries()]
    .sort(([a], [b]) => a - b)
    .map(([rate, goods]) => {
      const ship = goodsTotal ? (shipping * goods) / goodsTotal : shipping
      return { rate, goods, shipping: ship, goods_vat: includedVat(goods, rate), shipping_vat: includedVat(ship, rate) }
    })
}
