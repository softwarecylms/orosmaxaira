'use client'

import { useEffect, useId, useRef, useState } from 'react'
import Image from 'next/image'
import { useLocale } from 'next-intl'
import { Link, useRouter } from '@/i18n/navigation'
import { Check, ChevronDown, Minus, Plus, Tag, Truck } from 'lucide-react'
import {
  useCart,
  formatCents,
  shopItemFromCart,
  type CartItem,
} from '@/components/commerce/cart-store'
import { toEuros, trackBeginCheckout } from '@/lib/analytics'
import { klaviyoStartedCheckout } from '@/lib/klaviyo-browser'
import {
  placeMedusaOrder,
  prepareMedusaOrder,
  completeMedusaOrder,
} from '@/lib/medusa/place-order'
import type { OrderError } from '@/lib/medusa/order-errors'
import {
  StripeCheckoutProvider,
  stripeConfigured,
  stripeTestMode,
  MIN_STRIPE_AMOUNT,
} from './stripe-elements'
import { PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js'
import { REFRIGERATED_HANDLES, isRefrigerated } from '@/components/shop/shop-content'
import type { SeasonalNoticeId } from '@/components/shop/holiday-notice'
import { localizedProductTitle, localizedContainer } from '@/components/shop/product-i18n'
import { getCheckoutUi } from './checkout-ui'
import { cn } from '@/lib/utils'
import {
  DEFAULT_DIAL_COUNTRY,
  dialCodeOf,
  dialCountryGroups,
  flagOf,
  internationalPhone,
  type DialCountry,
} from '@/lib/dial-codes'
import {
  FREE_SHIPPING_OPTION_NAME,
  FREE_SHIPPING_THRESHOLD,
  earnsFreeShipping,
} from '@/lib/shipping'
import { COUPONS, totalCents } from '@/lib/coupons'
import { quoteCoupon } from '@/lib/medusa/coupon-quote'
import { cartHasSaleItems } from '@/lib/medusa/coupon-check'
import { currentCartPrices } from '@/lib/medusa/cart-prices'

const HOME_SHIPPING = 500 // €5,00 home delivery (Cyprus, below threshold)
const ACS_SHIPPING = 250 // €2,50 ACS pickup (Cyprus)
const GREECE_SHIPPING = 700 // €7,00 (Greece — never free)

type Country = 'Κύπρος' | 'Ελλάδα'

// Refrigerated products (REFRIGERATED_HANDLES): home delivery only (no ACS
// pickup) and NOT to Paphos / Famagusta (Cyprus) or Greece.
// The five Cyprus cities/districts — used for the Cyprus city selector and the
// refrigerated-area restriction.
const CY_CITIES = ['Λευκωσία', 'Λεμεσός', 'Λάρνακα', 'Πάφος', 'Αμμόχωστος'] as const
const REFRIGERATED_BLOCKED_DISTRICTS: string[] = ['Πάφος', 'Αμμόχωστος']

/**
 * ACS pickup points per country, divided by town (shown when ACS delivery is
 * chosen). Cyprus is the full official network (cyp.acscourier.net). Greece's
 * ~840-point network is API-served and cannot be hardcoded reliably — only the
 * verified HQ is listed; wire the ACS Points Locator API for full coverage.
 */
const ACS_STORES: Record<Country, { town: string; points: string[] }[]> = {
  Κύπρος: [
    {
      town: 'Λευκωσία',
      points: [
        'Ευαγόρου 30, 1097 Λευκωσία',
        'Λεωφ. Κων. Παλαιολόγου 6Α, 1011 Λευκωσία (Πλατεία Ελευθερίας)',
        'Α. Μιχαλακοπούλου 22, 1075 Λευκωσία',
        'Λεωφ. Αθαλάσσας 70, 2012 Στρόβολος',
        'Βάρκιζας 14, 2033 Στρόβολος',
        '28ης Οκτωβρίου 34Β, 2414 Έγκωμη',
        'Λεωφ. Μακαρίου 40Η, 2324 Λακατάμια',
        'Κυριάκου Μάτση 7, 1035 Παλλουριώτισσα',
        'Γιάννου Κρανιδιώτη 106, 2231 Λατσιά',
        'Μακαρίου 27Γ, 2572 Πέρα Χωριό Νήσου',
        'Λεωφ. Αρχ. Μακαρίου Γ΄ 351, 2313 Πάνω Λακατάμια',
        'Γρ. Αυξεντίου & Αυλώνας 2, 2660 Κοκκινοτριμιθιά',
        'Μεγάλου Αλεξάνδρου 2, 2643 Εργάτες',
        'Γρίβα Διγενή 70Α, 2722 Αστρομερίτης',
        'Μακαρίου 47, 2800 Κακοπετριά',
      ],
    },
    {
      town: 'Λεμεσός',
      points: [
        'Στ. Κυριακίδη 41, 3080 Λεμεσός',
        'Ρήγα Φεραίου 3, 3095 Λεμεσός',
        'Βασιλέως Παύλου 35Α, 3052 Λεμεσός',
        '16ης Ιουνίου 1943 αρ. 18, 3022 Λεμεσός',
        'Λεωφ. Σπ. Κυπριανού 17, 4043 Γερμασόγεια',
        'Ηλία Καννάουρου 38, 4180 Ύψωνας',
        'Αρχ. Μακαρίου 31, 4620 Επισκοπή',
        'Στ. Χατζηπετρή 17, Αγρός',
        'Μαξιμιανού 6, 4607 Πισσούρι',
      ],
    },
    {
      town: 'Λάρνακα',
      points: [
        'Αρχ. Κυπριανού 18, 6016 Λάρνακα',
        'Λεωφ. Αρτέμιδος 24, 6030 Λάρνακα',
        'Λεωφ. Μακαρίου Γ΄ 127, 7102 Αραδίππου',
        'Αρχ. Μακαρίου 56, 7550 Κίτι',
        'Ελευθερίας 16, 7520 Ξυλοφάγου',
        'Μετοχίου 21, 7530 Ορμίδια',
        'Ελ. Βενιζέλου 38, 7600 Αθηαίνου',
        'Αγίας Παρασκευής 41, 7741 Χοιροκοιτία',
        'Αρχ. Μακαρίου 102Α, 7640 Κόρνος',
      ],
    },
    {
      town: 'Πάφος',
      points: [
        'Λεωφ. Μεσόγης 53, 8280 Πάφος',
        'Ν. Νικολαΐδη & Κινύρα 4, 8010 Πάφος',
        'Αγαπήνορος 28, 8049 Κάτω Πάφος',
        'Λεωφ. Χλώρακας, 8220 Χλώρακα',
        'Βασιλέως Στασίοικου 11, 8820 Πόλη Χρυσοχούς',
      ],
    },
    {
      town: 'Αμμόχωστος',
      points: [
        'Σταδίου 84, 5280 Παραλίμνι',
        '1ης Απριλίου 5, 5320 Λιοπέτρι',
        'Ελευθερίας 4, 5380 Δερύνεια',
        'Διονυσίου Σολωμού 1, 5330 Αγία Νάπα',
      ],
    },
  ],
  Ελλάδα: [
    {
      town: 'Αθήνα',
      points: ['Κεντρικά Γραφεία ACS — Π. Ράλλη 36-38, 12241 Αιγάλεω'],
    },
  ],
}

type Delivery = 'acs' | 'home'
type Payment = 'card' | 'cod' | 'bank'

export type Contact = {
  // Billing details
  firstName: string
  lastName: string
  phone: string
  /** ISO code of the phone's country, e.g. "CY" → +357. */
  phoneCountry: string
  email: string
  address: string
  address2: string
  city: string
  postal: string
  country: Country
  company: string
  vat: string
  // Ship to a different address
  shipDifferent: boolean
  /** Newsletter opt-in (unticked by default). */
  newsletter: boolean
  shipFirstName: string
  shipLastName: string
  shipAddress: string
  shipAddress2: string
  shipCity: string
  shipPostal: string
  // Order
  notes: string
  delivery: Delivery
  acsPoint: string
  payment: Payment
}

export type OrderSnapshot = {
  id: string
  date: string
  items: CartItem[]
  subtotal: number
  shipping: number
  discount: number
  coupon: string | null
  total: number
  contact: Contact
}

const EMPTY: Contact = {
  firstName: '',
  lastName: '',
  phone: '',
  phoneCountry: DEFAULT_DIAL_COUNTRY,
  email: '',
  address: '',
  address2: '',
  city: '',
  postal: '',
  country: 'Κύπρος',
  company: '',
  vat: '',
  shipDifferent: false,
  newsletter: false,
  shipFirstName: '',
  shipLastName: '',
  shipAddress: '',
  shipAddress2: '',
  shipCity: '',
  shipPostal: '',
  notes: '',
  delivery: 'acs',
  acsPoint: '',
  payment: 'card',
}

/** Checkout: billing address + notes on the left; order summary with delivery,
 *  payment, totals and submit on the right. Mirrors the reference checkout's
 *  field set (in Greek). No real payment — places a local order snapshot. */
/**
 * Checkout shell. Owns the two early returns (cart still loading, cart empty) so
 * that `CheckoutFormInner` has none above its hooks — `useStripe()` and
 * `useElements()` must run unconditionally, and the inner form's derived totals
 * sit below where those returns used to be.
 */
export function CheckoutForm({
  noticeHandles = {},
}: {
  /** Per seasonal delivery notice showing now, the products it covers
   *  (holiday-notice.ts) — worked out on the server, where categories are known. */
  noticeHandles?: Partial<Record<SeasonalNoticeId, string[]>>
}) {
  const locale = useLocale()
  const t = getCheckoutUi(locale)
  const { items, ready } = useCart()

  if (!ready) return <div className="container-wide py-20" aria-hidden="true" />

  if (items.length === 0) {
    return (
      <div className="container-wide flex flex-col items-start gap-5 py-16 md:py-24">
        <p className="text-[17px] text-muted">{t.empty}</p>
        <Link
          href="/proionta"
          className="inline-flex items-center rounded-[4px] bg-accent px-5 py-3 text-[17px] text-white transition-colors hover:bg-foreground"
        >
          {t.continueShopping}
        </Link>
      </div>
    )
  }

  return (
    <StripeCheckoutProvider>
      <CheckoutFormInner noticeHandles={noticeHandles} />
    </StripeCheckoutProvider>
  )
}

function CheckoutFormInner({
  noticeHandles,
}: {
  noticeHandles: Partial<Record<SeasonalNoticeId, string[]>>
}) {
  const router = useRouter()
  const locale = useLocale()
  const t = getCheckoutUi(locale)
  const { items, subtotal, ready, clear, setQty, syncPrices } = useCart()
  // The cart keeps the price each product had when it was added; re-price it
  // against Medusa on arrival so a price changed since then cannot surface as
  // "your order total changed" at payment (see lib/medusa/cart-prices.ts).
  const [pricesUpdated, setPricesUpdated] = useState(false)
  const pricesChecked = useRef(false)
  useEffect(() => {
    if (!ready || pricesChecked.current || items.length === 0) return
    pricesChecked.current = true
    currentCartPrices(items).then((prices) => {
      if (syncPrices(prices)) setPricesUpdated(true)
    })
  }, [ready, items, syncPrices])
  // Google Analytics: checkout was started — once, on arrival.
  const checkoutTracked = useRef(false)
  useEffect(() => {
    if (!ready || checkoutTracked.current || items.length === 0) return
    checkoutTracked.current = true
    trackBeginCheckout(items.map((i) => shopItemFromCart(i, i.quantity)), toEuros(subtotal))
  }, [ready, items, subtotal])
  const stripe = useStripe()
  const elements = useElements()
  const [c, setC] = useState<Contact>(EMPTY)
  const [submitting, setSubmitting] = useState(false)
  const [phase, setPhase] = useState<'idle' | 'paying' | 'finalising'>('idle')
  const [orderError, setOrderError] = useState('')
  const [couponInput, setCouponInput] = useState('')
  // A code is a quote from Medusa for one exact cart (see lib/medusa/coupon-quote.ts):
  // `lines` is what it was priced on. Any change to the lines re-asks Medusa.
  const [quote, setQuote] = useState<{ code: string; discount: number; lines: string } | null>(null)
  const [quoting, setQuoting] = useState(false)
  const [couponError, setCouponError] = useState('')
  const coupon = quote?.code ?? null

  // A prepared Medusa cart + its Stripe client secret, kept across retries so a
  // declined card is re-confirmed against the SAME PaymentIntent instead of
  // stacking up a new cart and intent per attempt. `fingerprint` is what the
  // cart was prepared for; when it changes, the cart is re-priced.
  const prepared = useRef<{ cartId: string; clientSecret?: string; fingerprint: string } | null>(
    null,
  )
  /** Set once the card is charged — from then on, never re-enter the pay phase. */
  const paid = useRef(false)
  /** Elements forbids `update()` between submit() and confirmPayment(). */
  const submittingRef = useRef(false)

  // Refrigerated products (royal jelly / bee pollen) can only ship to a Cyprus
  // home address — never ACS pickup, never Paphos/Famagusta, never Greece.
  const refrigeratedItems = items.filter((i) => REFRIGERATED_HANDLES.includes(i.handle))
  const hasRefrigerated = refrigeratedItems.length > 0
  // Unique refrigerated products in the cart → the delivery notice sentence.
  const refrigeratedUnique = [...new Map(refrigeratedItems.map((i) => [i.handle, i])).values()]
  const refrigeratedNotice = t.refrigeratedNotice(
    refrigeratedUnique.map((i) => ({
      ...i,
      title: localizedProductTitle(i.handle, i.title, locale),
    })),
  )
  // Seasonal delivery notices for what is in the cart (e.g. pollen over Christmas).
  const seasonalNotices = (Object.keys(noticeHandles) as SeasonalNoticeId[]).filter((id) =>
    items.some((i) => noticeHandles[id]?.includes(i.handle)),
  )
  const inGreece = c.country === 'Ελλάδα'
  // Refrigerated orders force home delivery; everything else uses ACS pickup.
  const delivery: Delivery = hasRefrigerated ? 'home' : 'acs'
  // The city the parcel actually goes to (ship-to overrides billing).
  const deliveryCity = c.shipDifferent ? c.shipCity : c.city
  const refrigeratedBlocked =
    hasRefrigerated && (inGreece || REFRIGERATED_BLOCKED_DISTRICTS.includes(deliveryCity))

  // The lines a quote is for: variant, quantity and price — a re-priced line
  // changes what a percentage code takes off.
  const lineKey = items.map((i) => `${i.variantId}:${i.quantity}:${i.unitPrice}`).sort().join(',')
  const quoteStale = !!quote && quote.lines !== lineKey
  // Medusa's exact discount, in cents (may hold a fraction of a cent).
  const discountExact = quote && !quoteStale ? quote.discount * 100 : 0

  // Free shipping is earned on what the customer actually pays for the goods —
  // the subtotal AFTER any discount code, excluding shipping itself. A €72 cart
  // with a €5 coupon settles at €67 and so still pays shipping.
  const eligibleTotal = subtotal - discountExact
  // Free shipping applies to any Cyprus delivery over the threshold.
  const cyprusFree = !inGreece && earnsFreeShipping(eligibleTotal)

  const shipping = inGreece
    ? GREECE_SHIPPING
    : cyprusFree
      ? 0
      : delivery === 'acs'
        ? ACS_SHIPPING
        : HOME_SHIPPING

  // Exact Medusa shipping-option name to book for this choice.
  const shippingOptionName = inGreece
    ? 'Παράδοση Ελλάδα'
    : cyprusFree
      ? FREE_SHIPPING_OPTION_NAME
      : delivery === 'acs'
        ? 'ACS Κύπρος'
        : 'Παράδοση στο σπίτι'

  const remaining = Math.max(0, FREE_SHIPPING_THRESHOLD - eligibleTotal)
  const shippingProgress = Math.min(100, Math.round((eligibleTotal / FREE_SHIPPING_THRESHOLD) * 100))
  // Rounded once, half-up, as Stripe rounds — see totalCents().
  const total = totalCents(subtotal, shipping, discountExact / 100)
  // What the summary shows as the discount, so its rows add up to the total.
  const discount = subtotal + shipping - total

  /** Ask Medusa what `code` takes off the cart as it is now; null when it doesn't apply. */
  async function priceCode(code: string): Promise<string | null> {
    const policy = COUPONS[code.toUpperCase()]
    if (policy?.noSaleItems && (await cartHasSaleItems(items))) return t.couponSaleItemsError
    const lines = lineKey
    const q = await quoteCoupon(code, items, c.email)
    if (q.ok) {
      setQuote({ code: q.code, discount: q.discount, lines })
      return null
    }
    setQuote(null)
    if (q.reason === 'used') return t.couponUsedError
    if (policy?.minSubtotal && subtotal < policy.minSubtotal) return t.couponMinimum(formatCents(policy.minSubtotal))
    return t.couponError
  }

  async function applyCoupon() {
    const code = couponInput.trim()
    if (!code || quoting) return
    setQuoting(true)
    try {
      const error = await priceCode(code)
      if (error) setQuote(null)
      setCouponError(error ?? '')
    } finally {
      setQuoting(false)
    }
  }
  function removeCoupon() {
    setQuote(null)
    setCouponInput('')
    setCouponError('')
  }

  // The cart changed under an applied code (quantity, a line removed, a price
  // updated): ask Medusa again, and drop the code if it no longer applies.
  useEffect(() => {
    if (!quoteStale || quoting || !quote) return
    const code = quote.code
    setQuoting(true)
    priceCode(code)
      .then((error) => {
        if (error) {
          setQuote(null)
          setCouponError(t.couponDropped(code, error))
        }
      })
      .finally(() => setQuoting(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quoteStale, quoting, quote])

  const set = (k: keyof Contact) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setC((prev) => ({ ...prev, [k]: e.target.value }))
  const toggle = (k: keyof Contact) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setC((prev) => ({ ...prev, [k]: e.target.checked }))
  // Country drives the ACS store list, so clear a stale pickup point on change.
  const onCountry = (e: React.ChangeEvent<HTMLSelectElement>) =>
    // City is a select for Cyprus but free text for Greece — reset on switch.
    setC((prev) => ({ ...prev, country: e.target.value as Country, city: '', shipCity: '', acsPoint: '' }))

  /** Server order failures arrive as codes so they can be translated here. */
  const errorMessage = (e: OrderError): string => {
    switch (e.code) {
      case 'no_region': return t.noRegionError
      case 'empty_cart': return t.emptyCartError
      case 'free_shipping_lost': return t.freeShippingLostError
      case 'no_shipping': return t.noShippingError
      case 'no_payment_provider':
      case 'no_client_secret': return t.noPaymentError
      case 'coupon_rejected': return t.couponRejectedError
      case 'coupon_sale_items': return t.couponSaleItemsError
      case 'coupon_used': return t.couponUsedError
      case 'total_mismatch': return t.totalMismatchError
      default: return e.message || t.orderFailedError
    }
  }

  // Elements was seeded with the bare subtotal; the real charge includes
  // shipping and any discount, and changes as the customer edits the order.
  // Never while a submit is in flight — update() after submit() is illegal.
  useEffect(() => {
    if (!elements || submittingRef.current) return
    elements.update({ amount: Math.max(total, MIN_STRIPE_AMOUNT) })
  }, [elements, total])

  async function placeOrder(e: React.FormEvent) {
    e.preventDefault()
    setOrderError('')

    // Every line must carry a Medusa variant id to become a real order line.
    if (items.some((i) => !i.variantId)) {
      setOrderError(t.variantError)
      return
    }

    // Refrigerated products can't reach Paphos/Famagusta or Greece.
    if (refrigeratedBlocked) {
      setOrderError(t.refrigeratedBlockedError({ inGreece, city: deliveryCity }))
      return
    }

    setSubmitting(true)
    const countryCode = c.country === 'Κύπρος' ? ('cy' as const) : ('gr' as const)
    const phone = internationalPhone(c.phoneCountry, c.phone)
    const shippingAddr = {
      first_name: c.shipDifferent ? c.shipFirstName : c.firstName,
      last_name: c.shipDifferent ? c.shipLastName : c.lastName,
      address_1: c.shipDifferent ? c.shipAddress : c.address,
      address_2: c.shipDifferent ? c.shipAddress2 : c.address2,
      city: c.shipDifferent ? c.shipCity : c.city,
      postal_code: c.shipDifferent ? c.shipPostal : c.postal,
      country_code: countryCode,
      phone,
      company: c.company,
    }
    const billingAddr = {
      first_name: c.firstName,
      last_name: c.lastName,
      address_1: c.address,
      address_2: c.address2,
      city: c.city,
      postal_code: c.postal,
      country_code: countryCode,
      phone,
      company: c.company,
    }

    const orderInput = {
      items: items.map((i) => ({ variantId: i.variantId!, quantity: i.quantity })),
      email: c.email,
      shipping: shippingAddr,
      billing: billingAddr,
      shippingOptionName,
      coupon,
      expectedTotalCents: total,
      locale,
      metadata: {
        customer_name: `${c.firstName} ${c.lastName}`,
        phone,
        delivery,
        acs_point: c.acsPoint,
        payment_method: c.payment,
        vat: c.vat,
        company: c.company,
        notes: c.notes,
        // Medusa subscribes the customer to the newsletter (Klaviyo) when this is "true".
        marketing_opt_in: c.newsletter ? 'true' : 'false',
        // The invoice email (Medusa, src/lib/invoice) is written in this language.
        locale,
      },
    }

    /** Store the snapshot the confirmation page reads, then leave checkout. */
    const finish = (id: string) => {
      const snapshot: OrderSnapshot = { id, date: new Date().toISOString(), items, subtotal, shipping, discount, coupon, total, contact: { ...c, phone } }
      try {
        localStorage.setItem(`oros_order_${id}`, JSON.stringify(snapshot))
        localStorage.removeItem(`oros_pending_order_${prepared.current?.cartId}`)
      } catch {
        // ignore storage errors — confirmation page falls back gracefully
      }
      clear()
      router.push(`/order/${id}`)
    }

    const fail = (message: string) => {
      setSubmitting(false)
      submittingRef.current = false
      setPhase('idle')
      setOrderError(message)
    }
    // A total mismatch is most often a price changed while the customer was
    // here: re-price the cart, so the summary shows the real total and the next
    // press goes through.
    const failWith = async (e: OrderError) => {
      if (e.code === 'total_mismatch' && syncPrices(await currentCartPrices(items))) {
        setPricesUpdated(true)
        return fail(t.pricesUpdatedError)
      }
      fail(errorMessage(e))
    }

    // ── No card configured: the manual provider auto-authorizes, so prepare and
    //    complete run back to back exactly as they did before Stripe. ─────────
    if (!stripeConfigured) {
      const res = await placeMedusaOrder(orderInput)
      if ('error' in res) return failWith(res.error)
      finish(res.orderId)
      return
    }

    if (!stripe || !elements) return fail(t.cardDeclinedError)
    submittingRef.current = true

    // Already charged on a previous attempt that failed to finalise — never
    // re-open a payment session, only retry the completion.
    if (paid.current && prepared.current) {
      setPhase('finalising')
      const done = await completeMedusaOrder(prepared.current.cartId, locale)
      if ('error' in done) return fail(t.orderFinalisationError(prepared.current.cartId))
      finish(done.orderId)
      return
    }

    // 1. Validate the card fields before creating anything server-side.
    setPhase('paying')
    const submitRes = await elements.submit()
    if (submitRes.error) return fail(submitRes.error.message ?? t.cardDeclinedError)

    // 2. Price the cart and open the payment session — reusing the prepared
    //    cart when nothing that affects the total has changed.
    const fingerprint = JSON.stringify({
      items: items.map((i) => [i.variantId, i.quantity]),
      email: c.email,
      shippingOptionName,
      coupon,
      total,
      addr: shippingAddr,
    })
    let clientSecret = prepared.current?.clientSecret
    let cartId = prepared.current?.cartId

    if (!clientSecret || prepared.current?.fingerprint !== fingerprint) {
      // Reuse the cart id (re-prices it, cancels the superseded intent) unless
      // the line items themselves changed, which needs a fresh cart.
      const sameItems =
        prepared.current &&
        JSON.parse(prepared.current.fingerprint).items?.toString() ===
          items.map((i) => [i.variantId, i.quantity]).toString()

      const res = await prepareMedusaOrder({
        ...orderInput,
        cartId: sameItems ? prepared.current?.cartId : undefined,
      })
      if ('error' in res) return failWith(res.error)
      if (!res.clientSecret) return fail(t.noPaymentError)

      // Stripe's own figure is authoritative — if it ever disagrees with the
      // summary the customer read, stop before charging.
      if (res.serverAmountCents !== total) return fail(t.totalMismatchError)

      clientSecret = res.clientSecret
      cartId = res.cartId
      prepared.current = { cartId: res.cartId, clientSecret: res.clientSecret, fingerprint }
    }

    // 3. Keep enough to reconstruct the confirmation page if the tab dies
    //    between the charge and the order being created.
    try {
      const pending: OrderSnapshot = { id: cartId!, date: new Date().toISOString(), items, subtotal, shipping, discount, coupon, total, contact: { ...c, phone } }
      localStorage.setItem(`oros_pending_order_${cartId}`, JSON.stringify(pending))
    } catch {
      // non-fatal
    }

    // 4. Charge. `redirect: 'if_required'` keeps card payments on this page, so
    //    the snapshot above survives and no return_url round trip is needed.
    const { error: payError, paymentIntent } = await stripe.confirmPayment({
      elements,
      clientSecret: clientSecret!,
      confirmParams: { return_url: `${window.location.origin}/checkout` },
      redirect: 'if_required',
    })

    if (payError) {
      // Keep `prepared` — the same intent can be re-confirmed with another card.
      return fail(payError.message ?? t.cardDeclinedError)
    }
    if (paymentIntent && !['succeeded', 'requires_capture', 'processing'].includes(paymentIntent.status)) {
      return fail(t.cardDeclinedError)
    }
    paid.current = true

    // 5. Turn the paid cart into an order. Medusa's complete-cart workflow is
    //    idempotent, so a retry here returns the same order rather than charging
    //    again — but only retry when the request never landed.
    setPhase('finalising')
    let done = await completeMedusaOrder(cartId!, locale)
    if ('error' in done && done.error.code === 'unknown') {
      done = await completeMedusaOrder(cartId!, locale)
    }
    if ('error' in done) {
      return fail(t.orderFinalisationError(paymentIntent?.id ?? cartId!))
    }
    finish(done.orderId)
  }

  return (
    <form onSubmit={placeOrder} className="container-wide grid gap-10 py-12 md:py-16 lg:grid-cols-[1fr_400px]">
      {/* Billing details */}
      <fieldset className="flex min-w-0 flex-col gap-4">
        <legend className="mb-2 text-[20px] font-semibold text-foreground">{t.billingLegend}</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t.firstName} value={c.firstName} onChange={set('firstName')} required autoComplete="given-name" />
          <Field label={t.lastName} value={c.lastName} onChange={set('lastName')} required autoComplete="family-name" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <PhoneField
            country={c.phoneCountry}
            onCountry={set('phoneCountry')}
            value={c.phone}
            onChange={set('phone')}
          />
          <Field
            label={t.email}
            type="email"
            value={c.email}
            onChange={set('email')}
            // Klaviyo: identify the shopper and record Started Checkout (marketing consent only).
            onBlur={() => klaviyoStartedCheckout({ email: c.email, firstName: c.firstName, lastName: c.lastName }, items)}
            required
            autoComplete="email"
          />
        </div>

        <label className="flex flex-col gap-1.5">
          <span className="text-[14px] text-muted">
            {t.countryRegion}<Req />
          </span>
          <select
            value={c.country}
            onChange={onCountry}
            required
            className="w-full min-w-0 rounded-[4px] border border-border bg-white px-4 py-3 text-[16px] text-foreground outline-none focus:border-accent"
          >
            <option value="Κύπρος">{t.countryLabel('Κύπρος')}</option>
            <option value="Ελλάδα">{t.countryLabel('Ελλάδα')}</option>
          </select>
        </label>

        <Field
          label={t.address}
          value={c.address}
          onChange={set('address')}
          required
          autoComplete="address-line1"
          placeholder={t.streetPlaceholder}
        />
        <Field
          label=""
          aria-label={t.address2Placeholder}
          value={c.address2}
          onChange={set('address2')}
          autoComplete="address-line2"
          placeholder={t.address2Placeholder}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          {inGreece ? (
            <Field label={t.city} value={c.city} onChange={set('city')} required autoComplete="address-level2" />
          ) : (
            <label className="flex flex-col gap-1.5">
              <span className="text-[14px] text-muted">
                {t.city}<Req />
              </span>
              <select
                value={c.city}
                onChange={set('city')}
                required
                className="w-full min-w-0 rounded-[4px] border border-border bg-white px-4 py-3 text-[16px] text-foreground outline-none focus:border-accent"
              >
                <option value="">{t.selectCity}</option>
                {CY_CITIES.map((city) => (
                  <option key={city} value={city}>
                    {t.cityLabel(city)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <Field label={t.postal} value={c.postal} onChange={set('postal')} required autoComplete="postal-code" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t.company} value={c.company} onChange={set('company')} autoComplete="organization" />
          <Field label={t.vat} value={c.vat} onChange={set('vat')} />
        </div>

        <Checkbox checked={c.shipDifferent} onChange={toggle('shipDifferent')}>
          {t.shipDifferent}
        </Checkbox>

        {c.shipDifferent ? (
          <div className="mt-1 flex flex-col gap-4 border-l-2 border-accent/40 pl-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t.firstName} value={c.shipFirstName} onChange={set('shipFirstName')} required />
              <Field label={t.lastName} value={c.shipLastName} onChange={set('shipLastName')} required />
            </div>
            <Field label={t.address} value={c.shipAddress} onChange={set('shipAddress')} required placeholder={t.streetPlaceholder} />
            <Field
              label=""
              aria-label={t.address2Placeholder}
              value={c.shipAddress2}
              onChange={set('shipAddress2')}
              placeholder={t.address2Placeholder}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              {inGreece ? (
                <Field label={t.city} value={c.shipCity} onChange={set('shipCity')} required />
              ) : (
                <label className="flex flex-col gap-1.5">
                  <span className="text-[14px] text-muted">
                    {t.city}<Req />
                  </span>
                  <select
                    value={c.shipCity}
                    onChange={set('shipCity')}
                    required
                    className="w-full min-w-0 rounded-[4px] border border-border bg-white px-4 py-3 text-[16px] text-foreground outline-none focus:border-accent"
                  >
                    <option value="">{t.selectCity}</option>
                    {CY_CITIES.map((city) => (
                      <option key={city} value={city}>
                        {t.cityLabel(city)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <Field label={t.postal} value={c.shipPostal} onChange={set('shipPostal')} required />
            </div>
          </div>
        ) : null}

        <label className="mt-1 flex flex-col gap-1.5">
          <span className="text-[14px] text-muted">{t.notes}</span>
          <textarea
            value={c.notes}
            onChange={set('notes')}
            rows={3}
            placeholder={t.notesPlaceholder}
            className="w-full min-w-0 resize-y rounded-[4px] border border-border bg-white px-4 py-3 text-[16px] text-foreground outline-none transition-colors focus:border-accent"
          />
        </label>
      </fieldset>

      {/* Order summary — items, delivery, payment, totals, submit */}
      <aside className="flex h-fit min-w-0 flex-col gap-5 rounded-[4px] border border-border bg-white p-6">
        <h2 className="text-[20px] font-semibold text-foreground">{t.orderSummary}</h2>
        {pricesUpdated ? (
          <p className="rounded-[4px] bg-offwhite px-3 py-2.5 text-[13px] leading-[18px] text-foreground">
            {t.pricesUpdatedNotice}
          </p>
        ) : null}

        <div className="flex flex-col divide-y divide-border">
          {items.map((item) => (
            <div key={item.key} className="flex gap-3 py-3">
              <Link
                href={`/product/${item.handle}`}
                className="relative size-[52px] shrink-0 overflow-hidden rounded-[4px] bg-offwhite"
              >
                <Image
                  src={item.image}
                  alt={item.title}
                  fill
                  sizes="52px"
                  className="object-cover transition-transform duration-300 hover:scale-105"
                />
              </Link>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <Link
                  href={`/product/${item.handle}`}
                  className="text-[14px] font-medium leading-[18px] text-foreground transition-colors hover:text-accent"
                >
                  {isRefrigerated(item.handle) ? (
                    <span aria-hidden="true" className="mr-1">
                      ❄️
                    </span>
                  ) : null}
                  {localizedProductTitle(item.handle, item.title, locale)}
                </Link>
                {item.size ? <span className="text-[13px] text-muted">{item.size}</span> : null}
                <div className="mt-1 flex w-[88px] items-center justify-between rounded-[5px] border border-border px-2">
                  <button
                    type="button"
                    onClick={() => setQty(item.key, item.quantity - 1)}
                    aria-label={t.decreaseQty}
                    className="flex size-6 items-center justify-center text-foreground transition-colors hover:text-accent"
                  >
                    <Minus className="size-3.5" strokeWidth={2} />
                  </button>
                  <input
                    type="number"
                    min={1}
                    value={item.quantity}
                    onChange={(e) =>
                      setQty(item.key, Math.max(1, Math.floor(Number(e.target.value) || 1)))
                    }
                    aria-label={t.quantity}
                    className="w-8 bg-transparent text-center text-[14px] font-semibold text-foreground outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  />
                  <button
                    type="button"
                    onClick={() => setQty(item.key, item.quantity + 1)}
                    aria-label={t.increaseQty}
                    className="flex size-6 items-center justify-center text-foreground transition-colors hover:text-accent"
                  >
                    <Plus className="size-3.5" strokeWidth={2} />
                  </button>
                </div>
              </div>
              <span className="shrink-0 whitespace-nowrap text-[14px] text-foreground">
                {formatCents(item.unitPrice * item.quantity)}
              </span>
            </div>
          ))}
        </div>

        {/* Delivery method */}
        <fieldset className="flex flex-col gap-2.5 border-t border-border pt-4">
          <legend className="mb-1 text-[15px] font-semibold text-foreground">{t.deliveryLegend}</legend>

          {hasRefrigerated ? (
            <p className="rounded-[4px] bg-accent-soft px-3 py-2.5 text-[13px] font-semibold leading-[18px] text-foreground">
              ❄️ {refrigeratedNotice}
            </p>
          ) : null}

          {seasonalNotices.map((id) => (
            <p
              key={id}
              data-testid="checkout-holiday-notice"
              className="rounded-[4px] bg-accent-soft px-3 py-2.5 text-[13px] font-semibold leading-[18px] text-foreground"
            >
              {t.seasonalNotices[id]}
            </p>
          ))}

          {/* Greece → courier · Cyprus refrigerated → home only · otherwise ACS only */}
          {inGreece ? (
            <RadioRow
              name="delivery"
              checked={!refrigeratedBlocked}
              disabled={refrigeratedBlocked}
              readOnly
              onChange={() => {}}
              label={t.courierDelivery}
              price={formatCents(GREECE_SHIPPING)}
            />
          ) : hasRefrigerated ? (
            <RadioRow
              name="delivery"
              checked={!refrigeratedBlocked}
              disabled={refrigeratedBlocked}
              readOnly
              onChange={() => {}}
              label={t.homeDelivery}
              price={cyprusFree ? t.free : formatCents(HOME_SHIPPING)}
            />
          ) : (
            <RadioRow
              name="delivery"
              checked
              readOnly
              onChange={() => {}}
              label={t.acsPickup}
              price={cyprusFree ? t.free : formatCents(ACS_SHIPPING)}
            />
          )}

          {/* ACS pickup point — Cyprus ACS only */}
          {!inGreece && delivery === 'acs' ? (
            <label className="mt-0.5 flex flex-col gap-1.5">
              <span className="text-[13px] text-muted">
                {t.selectAcsPoint}<Req />
              </span>
              <select
                value={c.acsPoint}
                onChange={set('acsPoint')}
                required
                className="w-full min-w-0 rounded-[4px] border border-border bg-white px-3 py-2.5 text-[14px] text-foreground outline-none focus:border-accent"
              >
                <option value="">{t.selectAcsPointPlaceholder}</option>
                {ACS_STORES['Κύπρος'].map((group) => (
                  // Labels follow the locale; the values stay Greek, so the order
                  // and the admin always record one spelling of a pickup point.
                  <optgroup key={group.town} label={t.acsTownLabel(group.town)}>
                    {group.points.map((pt) => (
                      <option key={pt} value={pt}>
                        {t.acsPointLabel(pt)}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
          ) : null}

          {refrigeratedBlocked ? (
            <p className="text-[13px] leading-[18px] text-red-600">
              {t.refrigeratedBlockedNotice({ inGreece, city: deliveryCity })}
            </p>
          ) : null}
        </fieldset>

        {/* Coupon */}
        <div className="flex flex-col gap-2 border-t border-border pt-4">
          {coupon ? (
            <div className="flex items-center justify-between rounded-[4px] bg-success-soft px-3 py-2.5">
              <span className="flex items-center gap-2 text-[14px] text-success">
                <Tag className="size-4 text-success" aria-hidden="true" />
                {t.couponActive(coupon)}
              </span>
              <button
                type="button"
                onClick={removeCoupon}
                className="text-[13px] text-muted underline-offset-2 transition-colors hover:text-foreground hover:underline"
              >
                {t.remove}
              </button>
            </div>
          ) : (
            <>
              <span className="text-[14px] text-muted">{t.couponCode}</span>
              <div className="flex gap-2">
                <input
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      void applyCoupon()
                    }
                  }}
                  aria-label={t.couponCode}
                  className="min-w-0 flex-1 rounded-[4px] border border-border bg-white px-3 py-2.5 text-[15px] text-foreground outline-none transition-colors focus:border-accent"
                />
                <button
                  type="button"
                  onClick={() => void applyCoupon()}
                  className="shrink-0 rounded-[4px] border border-foreground px-4 py-2.5 text-[14px] font-medium text-foreground transition-colors hover:bg-foreground hover:text-white"
                >
                  {t.apply}
                </button>
              </div>
              {couponError ? <p className="text-[13px] text-red-600">{couponError}</p> : null}
            </>
          )}
        </div>

        {/* Totals */}
        <div className="flex flex-col gap-2 border-t border-border pt-4 text-[15px]">
          <Row label={t.subtotal} value={formatCents(subtotal)} />
          {discount > 0 ? <Row label={t.discount} value={`−${formatCents(discount)}`} accent /> : null}
          <Row label={t.shipping} value={shipping === 0 ? t.free : formatCents(shipping)} />
          {/* Free-shipping progress — Cyprus only (any method, over €70) */}
          {inGreece ? null : cyprusFree ? (
            <p className="flex items-center gap-2 pt-1 text-[13px] font-medium leading-[18px] text-success">
              <Check className="size-[18px] shrink-0" strokeWidth={2.5} aria-hidden="true" />
              {t.freeShippingEarned}
            </p>
          ) : (
            <div className="flex flex-col gap-2 pt-1">
              <p className="flex items-center gap-2 text-[13px] leading-[18px] text-foreground">
                <Truck className="size-[18px] shrink-0 text-accent" strokeWidth={2} aria-hidden="true" />
                <span>
                  {t.freeShippingRemaining.pre}
                  <span className="font-semibold">{formatCents(remaining)}</span>
                  {t.freeShippingRemaining.post}
                </span>
              </p>
              <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={shippingProgress}
                aria-label={t.freeShippingProgress}
                className="h-2 w-full overflow-hidden rounded-full bg-cream"
              >
                <div
                  className="h-full rounded-full bg-accent transition-[width] duration-500 ease-out"
                  style={{ width: `${shippingProgress}%` }}
                />
              </div>
            </div>
          )}
        </div>
        <div className="flex justify-between border-t border-border pt-4 text-[18px] font-semibold text-foreground">
          <span>{t.total}</span>
          <span>{formatCents(total)}</span>
        </div>

        {/* Payment method */}
        <fieldset className="flex flex-col gap-2.5 border-t border-border pt-4">
          <legend className="mb-1 text-[15px] font-semibold text-foreground">{t.paymentLegend}</legend>
          <RadioRow
            name="payment"
            checked={c.payment === 'card'}
            onChange={() => setC((p) => ({ ...p, payment: 'card' }))}
            label={t.cardPayment}
          />
          {stripeConfigured ? (
            <div className="flex flex-col gap-2 rounded-[4px] border border-border p-3">
              <span className="text-[14px] font-medium text-foreground">{t.cardDetails}</span>
              <PaymentElement
                options={{
                  layout: 'tabs',
                  // Apple/Google Pay ride on the card type rather than being
                  // methods of their own, so restricting the method list never
                  // removes them — they switch off here or not at all. Link stays:
                  // it is a faster path to the same card payment.
                  wallets: { applePay: 'never', googlePay: 'never' },
                }}
              />
              <span className="text-[12px] leading-[16px] text-muted">{t.securePaymentNote}</span>
            </div>
          ) : null}
        </fieldset>

        <div className="flex flex-col gap-3">
          <p className="text-[13px] leading-[19px] text-muted">
            {t.privacyPre}
            <Link
              href="/privacy-amp-cookie-policy"
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent underline underline-offset-2"
            >
              {t.privacyLink}
            </Link>
            {t.privacyPost}
          </p>
          {/* Newsletter opt-in, only where Klaviyo is configured (Medusa does the subscribing). */}
          {process.env.NEXT_PUBLIC_KLAVIYO_PUBLIC_KEY ? (
            <Checkbox checked={c.newsletter} onChange={toggle('newsletter')} name="newsletter">
              {t.newsletterOptIn}
            </Checkbox>
          ) : null}
          <Checkbox required name="terms">
            {t.termsPre}
            <Link
              href="/terms"
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent underline underline-offset-2"
            >
              {t.termsLink}
            </Link>
            {t.termsPost}
            <Req />
          </Checkbox>
        </div>

        {orderError ? (
          <p className="rounded-[4px] bg-red-50 px-3 py-2.5 text-[13px] leading-[18px] text-red-700">
            {orderError}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={submitting || quoting || quoteStale || refrigeratedBlocked || (stripeConfigured && !stripe)}
          className="flex w-full items-center justify-center rounded-[4px] bg-accent p-[15px] text-[17px] text-white transition-colors hover:bg-foreground disabled:cursor-not-allowed disabled:opacity-75"
        >
          {phase === 'paying'
            ? t.processingPayment
            : phase === 'finalising'
              ? t.finalisingOrder
              : submitting
                ? t.submitting
                : stripeConfigured
                  ? t.payAmount(formatCents(total))
                  : t.submit}
        </button>
        {/* The "no charge is taken" note is only true on the manual provider.
            With live keys there is no note at all — a real charge needs none. */}
        {!stripeConfigured || stripeTestMode ? (
          <p className="text-center text-[13px] leading-[18px] text-muted">
            {stripeConfigured ? t.stripeTestModeNote : t.testOrderNote}
          </p>
        ) : null}
      </aside>
    </form>
  )
}

/** Accent-coloured required marker. */
function Req() {
  return (
    <span className="ml-0.5 text-accent" aria-hidden="true">
      *
    </span>
  )
}

/**
 * The phone number with its country calling code in front. The code is a native
 * <select> laid invisibly over the flag and "+357" it shows, so phones keep their
 * own picker and a keyboard can jump to a country by typing its name. The order
 * records the two together (internationalPhone).
 */
function PhoneField({
  country,
  onCountry,
  value,
  onChange,
}: {
  country: string
  onCountry: React.ChangeEventHandler<HTMLSelectElement>
  value: string
  onChange: React.ChangeEventHandler<HTMLInputElement>
}) {
  const locale = useLocale()
  const t = getCheckoutUi(locale)
  const id = useId()
  const { suggested, others } = dialCountryGroups(locale)
  const option = (x: DialCountry) => (
    <option key={x.iso} value={x.iso}>
      {`${x.name} (+${x.dial})`}
    </option>
  )

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[14px] text-muted">
        {t.phone}
        <Req />
      </label>
      <div className="flex min-w-0 rounded-[4px] border border-border bg-white transition-colors focus-within:border-accent">
        <div className="relative flex shrink-0 items-center gap-1.5 border-r border-border pl-3 pr-2 text-[16px] text-foreground">
          <span aria-hidden="true">{flagOf(country)}</span>
          <span aria-hidden="true">+{dialCodeOf(country)}</span>
          <ChevronDown className="size-4 text-muted" aria-hidden="true" />
          <select
            aria-label={t.phoneCountry}
            value={country}
            onChange={onCountry}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
          >
            <optgroup label={t.phoneSuggested}>{suggested.map(option)}</optgroup>
            <optgroup label={t.phoneAllCountries}>{others.map(option)}</optgroup>
          </select>
        </div>
        <input
          id={id}
          type="tel"
          value={value}
          onChange={onChange}
          required
          autoComplete="tel"
          className="w-full min-w-0 bg-transparent px-4 py-3 text-[16px] text-foreground outline-none"
        />
      </div>
    </div>
  )
}

function Field({
  label,
  required,
  ...props
}: { label: string; required?: boolean } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex flex-col gap-1.5">
      {label ? (
        <span className="text-[14px] text-muted">
          {label}
          {required ? <Req /> : null}
        </span>
      ) : null}
      <input
        {...props}
        required={required}
        className="w-full min-w-0 rounded-[4px] border border-border bg-white px-4 py-3 text-[16px] text-foreground outline-none transition-colors focus:border-accent"
      />
    </label>
  )
}

function Checkbox({
  children,
  ...props
}: { children: React.ReactNode } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5">
      <input
        type="checkbox"
        {...props}
        className="mt-0.5 size-[18px] shrink-0 rounded-[3px] [accent-color:var(--color-accent)]"
      />
      <span className="text-[14px] leading-[20px] text-foreground">{children}</span>
    </label>
  )
}

function RadioRow({
  label,
  price,
  checked,
  disabled,
  ...props
}: { label: string; price?: string; checked: boolean } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label
      className={cn(
        'flex items-center gap-3 rounded-[4px] border px-4 py-3 transition-colors',
        disabled
          ? 'cursor-not-allowed border-border opacity-50'
          : cn(
              'cursor-pointer',
              checked ? 'border-accent bg-accent-soft' : 'border-border hover:border-border-strong',
            ),
      )}
    >
      <input type="radio" checked={checked} disabled={disabled} {...props} className="sr-only" />
      <span
        className={cn(
          'flex size-[18px] shrink-0 items-center justify-center rounded-full border',
          checked ? 'border-accent' : 'border-border-strong',
        )}
        aria-hidden="true"
      >
        {checked ? <span className="size-2.5 rounded-full bg-accent" /> : null}
      </span>
      <span className="flex-1 text-[15px] text-foreground">{label}</span>
      {price ? <span className="text-[14px] font-medium text-foreground">{price}</span> : null}
    </label>
  )
}

function Row({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="flex justify-between text-foreground">
      <span className="text-muted">{label}</span>
      <span className={accent ? 'text-accent' : undefined}>{value}</span>
    </div>
  )
}
