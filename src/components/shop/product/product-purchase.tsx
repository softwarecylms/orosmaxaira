'use client'

import { useEffect, useId, useState } from 'react'
import Image from 'next/image'
import { useLocale } from 'next-intl'
import { Link, useRouter } from '@/i18n/navigation'
import { motion, useAnimate, useReducedMotion } from 'framer-motion'
import { AlertCircle, Minus, Plus, ShoppingCart, Check } from 'lucide-react'
import { EASE, DURATION } from '@/lib/motion'
import type { ShopProduct, ShopProductDetail, ShopVariationSize } from '../shop-content'
import { isRefrigerated, displaySizeLabel } from '../shop-content'
import { productNotices } from '../holiday-notice'
import { getProductUi } from './product-ui'
import { useCart, parsePrice } from '@/components/commerce/cart-store'
import { displayPrice, cn } from '@/lib/utils'
import { SalePrice } from '../sale-price'
import { RevealGroup, RevealItem } from '@/components/home/reveal-up'
import { DescriptionBody } from './description-body'
import { CertificationsNote } from '@/components/certificates/certifications-note'
import {
  FacebookSolid,
  InstagramSolid,
  LinkedinSolid,
} from '@/components/layout/social-icons'

export type AddonProduct = {
  handle: string
  title: string
  image: string
  price: string
  /** Medusa variant id (default variant) for add-to-cart. */
  variantId?: string
}

/** Right-hand purchase panel of the product page (Figma 239:1022). */
export function ProductPurchase({
  handle,
  product,
  detail,
  addons,
  size,
  selected,
  onSelectSize,
}: {
  handle: string
  product: ShopProduct
  detail: ShopProductDetail
  addons: AddonProduct[]
  size: string | null
  selected: ShopVariationSize | null
  onSelectSize: (label: string | null) => void
}) {
  const router = useRouter()
  const locale = useLocale()
  const ui = getProductUi(locale)
  const { addItem, flashDrawer } = useCart()
  const reduce = useReducedMotion()

  const sizes = detail.variations?.sizes ?? []
  const hasVariations = sizes.length > 0
  const pickPrompt = detail.variations?.choice === 'colour' ? ui.selectColour : ui.selectSize

  const [qty, setQty] = useState(1)
  const [added, setAdded] = useState(false)

  const enabled = hasVariations ? selected !== null : product.inStock
  // No size picked yet. The buy buttons stay clickable so a click can point at
  // the size chips instead of silently doing nothing.
  const needsSize = hasVariations && selected === null
  const [sizeNudge, setSizeNudge] = useState(0)
  const sizeHintId = useId()
  const showSizeError = needsSize && sizeNudge > 0
  const [sizesScope, animateSizes] = useAnimate<HTMLDivElement>()
  // Once a size is picked the warning is done; un-picking it later shouldn't
  // bring the red state back until the next click.
  useEffect(() => {
    if (selected) setSizeNudge(0)
  }, [selected])

  function nudgeSize() {
    setSizeNudge((n) => n + 1)
    const el = sizesScope.current
    if (!el) return
    const r = el.getBoundingClientRect()
    // Bring the chips into view when they're under the sticky header or off screen.
    if (r.top < 100 || r.bottom > window.innerHeight) {
      el.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' })
    }
    if (!reduce) {
      animateSizes(el, { x: [0, -6, 6, -4, 4, 0] }, { duration: DURATION.base, ease: EASE.soft })
    }
  }
  const cheapest = hasVariations
    ? sizes.reduce((a, b) => (b.sortPrice < a.sortPrice ? b : a))
    : null
  const phone = '+357 25 622 305'

  // Title price: the selected variant's price once chosen, else "Από €<min>"
  // for ranges/variations, else the single price — each with its regular price
  // struck through when it is a discount.
  const titlePrice = selected ? (
    <SalePrice price={selected.price} compareAt={selected.compareAt} locale={locale} />
  ) : hasVariations ? (
    <SalePrice prefix={ui.fromPrice} price={cheapest!.price} compareAt={cheapest!.compareAt} locale={locale} />
  ) : (
    <SalePrice price={product.price} compareAt={product.compareAt} locale={locale} />
  )

  function buildItem() {
    if (hasVariations && selected) {
      return {
        handle,
        title: product.title,
        image: product.image,
        size: selected.label,
        container: selected.container,
        priceLabel: selected.price,
        unitPrice: selected.sortPrice,
        variantId: selected.variantId,
      }
    }
    return {
      handle,
      title: product.title,
      image: product.image,
      priceLabel: displayPrice(product.price, locale),
      unitPrice: product.sortPrice,
      variantId: product.variantId,
    }
  }

  function addToCart() {
    if (needsSize) return nudgeSize()
    if (!enabled) return
    addItem(buildItem(), qty)
    flashDrawer()
    setAdded(true)
    window.setTimeout(() => setAdded(false), 2500)
  }

  function buyNow() {
    if (needsSize) return nudgeSize()
    if (!enabled) return
    addItem(buildItem(), qty)
    router.push('/checkout')
  }

  const loop = (keyframes: Record<string, number[]>) =>
    reduce
      ? undefined
      : { animate: keyframes, transition: { duration: 2, repeat: Infinity, ease: 'easeInOut' } }

  return (
    <RevealGroup className="flex flex-col gap-5 pt-1 lg:pt-5" stagger={0.06}>
      <RevealItem>
        <h1 className="font-display text-[28px] font-semibold leading-[1.06] text-foreground md:text-[41px] md:leading-[40px]">
          {product.title}
        </h1>
      </RevealItem>

      <RevealItem>
        <p className="text-[22px] font-medium leading-[26.4px] text-accent">{titlePrice}</p>
      </RevealItem>

      {detail.description ? (
        <RevealItem>
          <DescriptionBody text={detail.description} />
        </RevealItem>
      ) : null}

      {/* Seasonal delivery notices (holiday-notice.ts): when orders will arrive */}
      {productNotices({ handle, category: product.category }).map((id) => (
        <RevealItem key={id}>
          <p
            data-testid="holiday-notice"
            className="rounded-[4px] bg-accent-soft px-3 py-2.5 text-[14px] font-semibold leading-[20px] text-foreground"
          >
            {ui.seasonalNotices[id]}
          </p>
        </RevealItem>
      ))}

      {/* Refrigerated products: quiet delivery caveat */}
      {isRefrigerated(handle) ? (
        <RevealItem>
          <p className="flex items-start gap-2 text-[13px] leading-[19px] text-muted">
            <span aria-hidden="true">❄️</span>
            <span>
              <strong className="font-semibold text-foreground">{ui.refrigerated.label}</strong>{' '}
              {ui.refrigerated.note}
            </span>
          </p>
        </RevealItem>
      ) : null}

      {/* Size variations */}
      {hasVariations ? (
        <RevealItem className="flex flex-col gap-3">
          <div ref={sizesScope} className="flex flex-wrap gap-2.5" data-testid="size-options">
            {sizes.map((s) => {
              const active = s.label === size
              return (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => onSelectSize(active ? null : s.label)}
                  aria-pressed={active}
                  className={cn(
                    'rounded-[4px] border bg-white px-[15px] py-[13px] text-[17px] leading-[24px] transition-colors',
                    active
                      ? 'border-accent text-accent'
                      : showSizeError
                        ? 'border-red-600 text-red-700 hover:border-foreground hover:text-foreground'
                        : 'border-muted text-muted hover:border-foreground hover:text-foreground',
                  )}
                >
                  {displaySizeLabel(s.label)}
                </button>
              )
            })}
          </div>
          {/* Keyed on the attempt so each click is announced again. */}
          {showSizeError ? (
            <p
              key={sizeNudge}
              id={sizeHintId}
              role="alert"
              className="flex items-center gap-1.5 text-[14px] font-medium leading-[21px] text-red-700"
            >
              <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
              {pickPrompt}
            </p>
          ) : null}
          {selected ? (
            <p className="flex items-center gap-2.5">
              {selected.container ? (
                <>
                  <span className="text-[17px] leading-[24px] text-muted">{selected.container}</span>
                  <span className="text-[17px] leading-[24px] text-muted">/</span>
                </>
              ) : null}
              <span className="text-[22px] font-medium leading-[26.4px] text-accent">
                <SalePrice price={selected.price} compareAt={selected.compareAt} locale={locale} />
              </span>
            </p>
          ) : null}
        </RevealItem>
      ) : null}

      {/* Quantity + add to cart */}
      <RevealItem className="flex items-stretch gap-5">
        <div className="flex w-[104px] shrink-0 items-center justify-between rounded-[5px] border border-muted px-2">
          <button
            type="button"
            onClick={() => setQty((q) => Math.max(1, q - 1))}
            aria-label={ui.qty.decrease}
            className="flex size-7 items-center justify-center text-foreground transition-colors hover:text-accent"
          >
            <Minus className="size-3.5" strokeWidth={2} />
          </button>
          <input
            type="number"
            min={1}
            value={qty}
            onChange={(e) => setQty(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
            aria-label={ui.qty.label}
            className="w-9 bg-transparent text-center text-[15px] font-semibold text-foreground outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          />
          <button
            type="button"
            onClick={() => setQty((q) => q + 1)}
            aria-label={ui.qty.increase}
            className="flex size-7 items-center justify-center text-foreground transition-colors hover:text-accent"
          >
            <Plus className="size-3.5" strokeWidth={2} />
          </button>
        </div>

        <button
          type="button"
          onClick={addToCart}
          disabled={!enabled && !needsSize}
          aria-describedby={needsSize ? sizeHintId : undefined}
          className={cn(
            'flex flex-1 items-center justify-center gap-3 rounded-[4px] border border-accent p-[15px] text-[17px] leading-[24px] text-accent transition-colors',
            enabled
              ? 'hover:border-foreground hover:bg-foreground hover:text-white'
              : needsSize
                ? 'opacity-75'
                : 'cursor-not-allowed opacity-75',
          )}
        >
          {added ? (
            <Check className="size-[18px]" strokeWidth={2} aria-hidden="true" />
          ) : (
            <ShoppingCart className="size-[18px]" strokeWidth={1.8} aria-hidden="true" />
          )}
          {added ? (
            ui.added
          ) : (
            <>
              {/* Mobile: short label; md+: full "…στο καλάθι". */}
              <span className="md:hidden">{ui.addToCartShort}</span>
              <span className="hidden md:inline">{ui.addToCart}</span>
            </>
          )}
        </button>
      </RevealItem>

      {/* Buy now */}
      <RevealItem>
        <button
          type="button"
          onClick={buyNow}
          disabled={!enabled && !needsSize}
          aria-describedby={needsSize ? sizeHintId : undefined}
          className={cn(
            'flex w-full items-center justify-center gap-3 rounded-[4px] bg-accent p-[15px] text-[17px] leading-[24px] text-white transition-colors',
            enabled ? 'hover:bg-foreground' : needsSize ? 'opacity-75' : 'cursor-not-allowed opacity-75',
          )}
        >
          {ui.buyNow}
        </button>
        {needsSize && !showSizeError ? (
          <p id={sizeHintId} className="mt-2 text-[14px] leading-[21px] text-muted">
            {pickPrompt}
          </p>
        ) : null}
      </RevealItem>

      {/* Cross-sell */}
      {addons.length ? (
        <RevealItem className="flex flex-col gap-[15px]">
          <h2 className="text-[18px] font-semibold leading-[21.6px] text-foreground">
            {ui.crossSellHeading}
          </h2>
          <div className="rounded-[4px] border border-border px-5">
            {addons.map((a, i) => (
              <div
                key={a.handle}
                className={cn(
                  'flex items-center justify-between gap-4 py-[15px]',
                  i > 0 && 'border-t border-border',
                )}
              >
                <Link href={`/product/${a.handle}`} className="group flex flex-1 items-center gap-2.5">
                  <span className="relative size-[59px] shrink-0 overflow-hidden rounded-[4px] bg-offwhite">
                    <Image src={a.image} alt={a.title} fill sizes="59px" className="object-cover" />
                  </span>
                  <span className="flex flex-col gap-[5px]">
                    <span className="text-[17px] font-medium leading-[24px] text-foreground transition-colors group-hover:text-accent">
                      {a.title}
                    </span>
                    <span className="text-[14px] leading-[21px] text-accent">
                      {displayPrice(a.price, locale)}
                    </span>
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    addItem({
                      handle: a.handle,
                      title: a.title,
                      image: a.image,
                      priceLabel: displayPrice(a.price, locale),
                      unitPrice: parsePrice(a.price),
                      variantId: a.variantId,
                    })
                    flashDrawer()
                  }}
                  aria-label={ui.addonAria(a.title)}
                  className="flex items-center gap-2 rounded-[4px] bg-accent px-[15px] py-2.5 text-[15px] leading-[20px] text-white transition-colors hover:bg-foreground"
                >
                  <Plus className="size-4" strokeWidth={2} aria-hidden="true" />
                  {/* Mobile: icon only; md+: show the label. */}
                  <span className="hidden md:inline">{ui.addToCartShort}</span>
                </button>
              </div>
            ))}
          </div>
        </RevealItem>
      ) : null}

      {/* Certifications — discreet, links to the certificates page */}
      <RevealItem>
        <CertificationsNote />
      </RevealItem>

      {/* Delivery keypoints — animated icons */}
      <RevealItem className="flex flex-col gap-4 border-y border-border-strong py-[15px] sm:flex-row sm:items-center sm:gap-5">
        {/* The notes wrap: the free-shipping line is wider than a phone, and a
            no-wrap line pushed the whole page sideways (and the cart drawer off
            the right edge with it). */}
        <div className="flex min-w-0 items-center gap-[15px]">
          <motion.span className="block shrink-0" initial={false} {...(loop({ x: [0, 4, 0] }) ?? {})}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/icons/delivery-truck.svg" alt="" className="h-[15px] w-[26px]" />
          </motion.span>
          <span className="min-w-0 text-[13px] leading-[19px] text-muted">
            {ui.delivery.reach}
          </span>
        </div>
        <div className="flex min-w-0 items-center gap-[15px]">
          <motion.span className="block shrink-0" initial={false} {...(loop({ y: [0, -3, 0] }) ?? {})}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/icons/free-shipping.svg" alt="" className="h-[24px] w-[26px]" />
          </motion.span>
          <span className="min-w-0 text-[13px] leading-[19px] text-muted">
            {ui.delivery.free}
          </span>
        </div>
      </RevealItem>

      {/* Help box */}
      <RevealItem className="flex flex-col gap-2 rounded-[4px] bg-cream p-6 sm:flex-row sm:items-center sm:justify-between sm:p-[35px]">
        <p className="text-[22px] font-medium leading-[26.4px] text-foreground">{ui.help.title}</p>
        <p className="text-[17px] leading-[24px]">
          <span className="text-muted">{ui.help.call}</span>
          <a href={`tel:${phone.replace(/\s/g, '')}`} className="text-accent hover:underline">
            {phone}
          </a>
        </p>
      </RevealItem>

      {/* Share */}
      <RevealItem className="flex items-center justify-between gap-4">
        <span className="text-[18px] font-semibold text-foreground">{ui.share.title}</span>
        <div className="flex items-center gap-1.5">
          {[FacebookSolid, InstagramSolid, LinkedinSolid].map((Icon, i) => (
            <a
              key={i}
              href="#"
              aria-label={ui.share.aria}
              className="flex size-8 items-center justify-center text-foreground transition-colors hover:text-accent"
            >
              <Icon className="size-7" />
            </a>
          ))}
        </div>
      </RevealItem>
    </RevealGroup>
  )
}
