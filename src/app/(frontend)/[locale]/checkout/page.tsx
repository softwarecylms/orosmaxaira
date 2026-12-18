import type { Metadata } from 'next'
import { getLocale } from 'next-intl/server'
import { CheckoutForm } from '@/components/shop/checkout/checkout-form'
import { getCheckoutUi } from '@/components/shop/checkout/checkout-ui'
import { CheckoutSteps } from '@/components/shop/checkout-steps'
import { NOINDEX, hreflangAlternates } from '@/lib/seo'
import { listShopProducts } from '@/lib/medusa/shop'
import { noticeHandles } from '@/components/shop/holiday-notice'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale()
  return {
    title: getCheckoutUi(locale).checkoutTitle,
    alternates: hreflangAlternates(locale, '/checkout'),
    robots: NOINDEX,
  }
}

export default async function CheckoutPage() {
  // Which cart lines carry a seasonal delivery notice (holiday-notice.ts). Same
  // cached catalogue fetch as the header's; if it fails, only the notices listed
  // by product handle are matched and the checkout carries on as normal.
  const catalogue = await listShopProducts().catch(() => null)
  return (
    <>
      <CheckoutSteps active={2} />
      <CheckoutForm noticeHandles={noticeHandles(catalogue?.products ?? [])} />
    </>
  )
}
