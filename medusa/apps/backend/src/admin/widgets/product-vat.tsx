import { defineWidgetConfig } from "@medusajs/admin-sdk"
import type { DetailWidgetProps, AdminProduct } from "@medusajs/framework/types"
import { Button, Container, Heading, Text, toast } from "@medusajs/ui"
import { useEffect, useState } from "react"
import { sdk } from "../lib/sdk"

/**
 * «ΦΠΑ» — the product's VAT rate, used by the invoice and «Αναλύσεις» → Φόροι
 * (src/lib/vat.ts). Stored as `metadata.vat_rate`; "Βασικός" removes it, so the
 * product follows the store-wide rate from Τιμολόγια → Ρυθμίσεις.
 *
 * Prices include VAT and are not changed by this — only how the VAT inside them
 * is split on invoices and reports. Invoices already issued keep their figures.
 * ("" is how Medusa deletes a metadata key — lib/vat.ts reads it as "no rate".)
 */

const KEY = "vat_rate"
const RATES = [5, 19]

const readRate = (metadata: unknown): string => {
  const raw = (metadata as Record<string, unknown> | null | undefined)?.[KEY]
  const n = Number(raw)
  return raw != null && raw !== "" && Number.isFinite(n) ? String(n) : ""
}

const ProductVatWidget = ({ data }: DetailWidgetProps<AdminProduct>) => {
  const [rate, setRate] = useState(() => readRate(data.metadata))
  const [saved, setSaved] = useState(() => readRate(data.metadata))
  const [storeRate, setStoreRate] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    sdk.client
      .fetch<{ settings: { config: { vat_rate: number } } }>("/admin/invoices/settings", { method: "GET" })
      .then((r) => setStoreRate(Number(r.settings?.config?.vat_rate)))
      .catch(() => setStoreRate(null))
  }, [])

  async function save() {
    setSaving(true)
    try {
      // Merge into the product's CURRENT metadata, not the copy this page loaded:
      // another card may have saved since.
      const { product } = await sdk.client.fetch<{ product: AdminProduct }>(
        `/admin/products/${data.id}?fields=metadata`,
        { method: "GET" },
      )
      // Medusa merges metadata on update, so a key is removed by sending it empty.
      const metadata: Record<string, unknown> = { ...(product.metadata ?? {}), [KEY]: rate === "" ? "" : Number(rate) }
      await sdk.client.fetch(`/admin/products/${data.id}`, { method: "POST", body: { metadata } })
      setSaved(rate)
      toast.success(rate === "" ? "ΦΠΑ: βασικός συντελεστής καταστήματος" : `ΦΠΑ: ${rate}%`)
    } catch (e) {
      toast.error("Σφάλμα αποθήκευσης: " + ((e as Error)?.message ?? String(e)))
    } finally {
      setSaving(false)
    }
  }

  const base = `Βασικός συντελεστής καταστήματος${storeRate != null && Number.isFinite(storeRate) ? ` (${storeRate}%)` : ""}`

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h2">ΦΠΑ</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          Ο συντελεστής για τα τιμολόγια και τις Αναλύσεις. Οι τιμές περιλαμβάνουν ήδη ΦΠΑ και δεν αλλάζουν.
        </Text>
      </div>
      <div className="flex items-center gap-3 px-6 py-4">
        <select
          value={rate}
          onChange={(e) => setRate(e.target.value)}
          className="bg-ui-bg-field shadow-borders-base min-w-0 flex-1 rounded-md px-2 py-1.5 text-sm"
          aria-label="Συντελεστής ΦΠΑ"
        >
          <option value="">{base}</option>
          {RATES.map((r) => (
            <option key={r} value={String(r)}>{r}%</option>
          ))}
        </select>
        <Button size="small" className="shrink-0" onClick={save} isLoading={saving} disabled={rate === saved}>
          Αποθήκευση
        </Button>
      </div>
    </Container>
  )
}

export const config = defineWidgetConfig({
  zone: "product.details.side.after",
})

export default ProductVatWidget
