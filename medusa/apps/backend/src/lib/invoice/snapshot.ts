import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import type { MedusaContainer } from "@medusajs/framework/types"
import type { InvoiceConfig } from "./config"
import { loadVatRates, splitVat } from "../vat"

/**
 * Everything printed on an invoice, frozen when it is issued. The PDF renderer
 * reads only this — never the live order or settings — so an issued invoice
 * stays exactly as it was sent.
 */
export type InvoiceSnapshot = {
  code: string
  title: string
  seller: { name: string; details: string }
  logo: string | null
  labels: InvoiceConfig["labels"]
  /** The store-wide rate (products without their own, and older invoices). */
  vat_rate: number
  /** VAT per rate, when products carry their own rates (lib/vat.ts). Absent on
   *  invoices issued before per-product VAT; those print `vat_rate` on the total. */
  vat_parts?: { rate: number; vat: number }[]
  show_vat: boolean
  show_sku: boolean
  footer_text: string
  signatures: string[]
  issued_at: string
  order: { display_id: number | null; created_at: string }
  payment_method: string
  customer: {
    name: string
    lines: string[]
    email: string
    phone: string
    company: string
    vat_number: string
    acs_point: string
  }
  lines: { title: string; sku: string; quantity: number; total: number }[]
  totals: { subtotal: number; discount: number; shipping: number; total: number }
  shipping_method: string
  currency: string
  /** The customer's language for the email ("el" / "en"); the invoice itself is Greek. */
  locale: "el" | "en"
}

export const ORDER_FIELDS = [
  "id",
  "display_id",
  "email",
  "currency_code",
  "created_at",
  "metadata",
  "total",
  "item_subtotal",
  "shipping_total",
  "discount_total",
  "items.*",
  "items.total",
  "shipping_address.*",
  "billing_address.*",
  "shipping_methods.*",
]

const COUNTRIES: Record<string, string> = { cy: "Κύπρος", gr: "Ελλάδα" }

const str = (v: unknown) => (typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim())
const num = (v: unknown) => {
  const n = Number((v as any)?.numeric_ ?? v)
  return Number.isFinite(n) ? n : 0
}

export async function loadOrder(container: MedusaContainer, orderId: string) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({ entity: "order", fields: ORDER_FIELDS, filters: { id: orderId } })
  const order = (data?.[0] ?? null) as any
  // Each product's own VAT rate, for buildSnapshot (lib/vat.ts).
  if (order) order.vat_rates = await loadVatRates(container, (order.items ?? []).map((i: any) => i.product_id))
  return order
}

export function buildSnapshot(order: any, config: InvoiceConfig, logo: string | null, issuedAt: Date): Omit<InvoiceSnapshot, "code"> {
  const meta = (order.metadata ?? {}) as Record<string, unknown>
  const address = order.billing_address?.address_1 ? order.billing_address : order.shipping_address ?? {}
  const name =
    str(meta.customer_name) || [str(address.first_name), str(address.last_name)].filter(Boolean).join(" ")

  const lines = (order.items ?? []).map((item: any) => {
    // The size lives on the variant ("790g · Γυάλινο"); single-size products have "Default".
    const product = str(item.product_title) || str(item.title)
    const variant = str(item.variant_title)
    return {
      title: variant && variant !== "Default" ? `${product} – ${variant}` : product,
      sku: str(item.variant_sku),
      quantity: num(item.quantity),
      total: num(item.unit_price) * num(item.quantity),
    }
  })
  const itemsTotal = lines.reduce((sum: number, l: { total: number }) => sum + l.total, 0)
  const shipping = num(order.shipping_total)
  const discount = num(order.discount_total)

  // VAT by rate: each line at its product's rate on what it cost after its
  // discount; shipping split in proportion to the goods (lib/vat.ts).
  const storeRate = num(config.vat_rate)
  const rates = (order.vat_rates ?? {}) as Record<string, number>
  const vatParts = splitVat(
    (order.items ?? []).map((item: any) => ({
      amount: item.total != null ? num(item.total) : num(item.unit_price) * num(item.quantity),
      rate: rates[str(item.product_id)] ?? storeRate,
    })),
    shipping,
    storeRate,
  ).map((p) => ({ rate: p.rate, vat: p.goods_vat + p.shipping_vat }))

  const payment = str(meta.payment_method)
  return {
    title: config.title,
    seller: { name: config.shop_name, details: config.shop_details },
    logo,
    labels: config.labels,
    vat_rate: storeRate,
    vat_parts: vatParts,
    show_vat: !!config.show_vat,
    show_sku: !!config.show_sku,
    footer_text: config.footer_text,
    signatures: config.signatures
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean),
    issued_at: issuedAt.toISOString(),
    order: { display_id: order.display_id ?? null, created_at: new Date(order.created_at).toISOString() },
    payment_method: config.payment_labels[payment] ?? payment,
    customer: {
      name,
      lines: [
        str(address.address_1),
        str(address.address_2),
        str(address.city),
        str(address.postal_code),
        COUNTRIES[str(address.country_code).toLowerCase()] ?? str(address.country_code).toUpperCase(),
      ].filter(Boolean),
      email: config.show_email ? str(order.email) : "",
      phone: config.show_phone ? str(meta.phone) || str(address.phone) : "",
      company: str(meta.company) || str(address.company),
      vat_number: str(meta.vat),
      acs_point: config.show_acs_point && str(meta.delivery) === "acs" ? str(meta.acs_point) : "",
    },
    lines,
    totals: {
      subtotal: num(order.item_subtotal) || itemsTotal,
      discount,
      shipping,
      total: num(order.total),
    },
    shipping_method: (order.shipping_methods ?? []).map((m: any) => str(m.name)).filter(Boolean).join(", "),
    currency: str(order.currency_code) || "eur",
    locale: str(meta.locale) === "en" ? "en" : "el",
  }
}
