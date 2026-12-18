import type { ReactNode } from 'react'
import { Link } from '@/i18n/navigation'
import Image from 'next/image'
import { getTranslations } from 'next-intl/server'
import { Phone, User, Heart } from 'lucide-react'
import { CartBadge } from '@/components/commerce/cart-badge'
import type { Locale } from '@/i18n/routing'
import { HeaderSearch } from './header-search'
import { HeaderMobile } from './header-mobile'
import { HeaderNav } from './header-nav'
import { HeaderScrollShadow } from './header-scroll-shadow'
import { HeaderReveal } from './header-reveal'
import { AnnouncementRotator } from './announcement-rotator'
import { LanguageSwitcher } from './language-switcher'
import { loadSiteContent } from '@/lib/content/load'
import { listShopProducts } from '@/lib/medusa/shop'
import { partnerMenu } from '@/components/shop/shop-content'
import { activeNotices, type SeasonalNoticeId } from '@/components/shop/holiday-notice'

type SiteHeaderProps = {
  locale: Locale
}

/**
 * OROS MACHAIRA header (Figma 156:1218): announcement bar + utility row
 * (search, phone, language, account, wishlist, cart) + nav row. Search /
 * wishlist are visual stubs; the cart pill (<CartBadge>) reads the client-side
 * honey cart. Content comes from loadSiteContent(locale).
 */
/** `<b>` inside an announcement string — the threshold or the discount code. */
const emphasis = (chunks: ReactNode) => <strong className="font-bold">{chunks}</strong>

/** The strip's wording per seasonal notice (`header.*` in messages/*.json). */
const NOTICE_KEYS = {
  pollen: { bold: 'noticePollenBold', rest: 'noticePollenRest', short: 'noticePollenRestShort', icon: 'calendar' },
  packages: { bold: 'noticePackagesBold', rest: 'noticePackagesRest', short: 'noticePackagesRestShort', icon: 'gift' },
} as const satisfies Record<SeasonalNoticeId, { bold: string; rest: string; short: string; icon: string }>

export async function SiteHeader({ locale }: SiteHeaderProps) {
  const t = await getTranslations('header')
  const tNav = await getTranslations('nav')
  const { NAV, ADOPT_LINK, CONTACT, MEGA_MENU, SEARCH_PLACEHOLDERS } = await loadSiteContent(locale)
  const notices = activeNotices()

  // The partner brands' products get their own part of the products menu, built
  // from what the shop lists (their brands and categories), never mixed into
  // Όρος Μαχαιρά's. On mobile, «Προϊόντα» then opens as titled groups, each
  // brand with its categories under it — as on desktop.
  const catalogue = await listShopProducts().catch(() => null)
  const partners = catalogue ? partnerMenu(catalogue.products, locale) : null
  const mobileNav = partners
    ? NAV.map((item) =>
        item.href === '/proionta'
          ? {
              ...item,
              children: undefined,
              groups: [
                { title: tNav('ownProducts'), links: item.children ?? [] },
                {
                  title: partners.title,
                  links: [
                    { label: tNav('partnerAll'), href: partners.href },
                    ...partners.brands.map((b) => ({ label: b.label, href: b.href, links: b.categories })),
                  ],
                },
              ],
            }
          : item,
      )
    : NAV

  return (
    <>
      {/* Seasonal delivery notices (holiday-notice.ts) — their own strip above
          the offers, taking turns like them (one notice = no rotation); each
          disappears after its date. */}
      {notices.length ? (
        <HeaderReveal className="bg-accent-soft text-foreground">
          <AnnouncementRotator
            testId="seasonal-notices"
            messages={notices.map((id) => ({
              bold: t(NOTICE_KEYS[id].bold),
              rest: t.rich(NOTICE_KEYS[id].rest, { b: emphasis }),
              restShort: t.rich(NOTICE_KEYS[id].short, { b: emphasis }),
              icon: NOTICE_KEYS[id].icon,
            }))}
          />
        </HeaderReveal>
      ) : null}
      {/* Announcement bar — scrolls away with the page; it is intentionally
          NOT part of the sticky header below. The offers rotate client-side;
          the strings are resolved here so the first one — the discount — is
          in the server-rendered HTML.
          `<b>` in the message marks the part that carries the offer — the
          threshold, the code — so translators keep the emphasis with the words
          it belongs to rather than us slicing sentences up by position. */}
      <HeaderReveal className="bg-accent text-white">
        <AnnouncementRotator
          testId="announcement-bar"
          messages={[
            {
              bold: t('couponBold'),
              rest: t.rich('couponRest', { b: emphasis }),
              restShort: t.rich('couponRestShort', { b: emphasis }),
              icon: 'tag',
            },
            {
              bold: t('freeShippingBold'),
              rest: t.rich('freeShippingRest', { b: emphasis }),
              restShort: t.rich('freeShippingRestShort', { b: emphasis }),
              icon: 'truck',
            },
          ]}
        />
      </HeaderReveal>

      <header
        data-testid="site-header"
        className="sticky top-0 z-40 bg-white transition-shadow duration-300 data-[scrolled=true]:shadow-[0_6px_24px_-14px_rgba(35,31,32,0.22)]"
      >
        <HeaderScrollShadow />
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-full focus:bg-foreground focus:px-4 focus:py-2 focus:text-white"
        >
          {t('skipToContent')}
        </a>

        <div className="container-wide">
        {/* Utility row */}
        <HeaderReveal
          delay={0.08}
          className="flex items-center justify-between gap-6 border-b border-border py-[15px]"
        >
          <Link href="/" aria-label={t('logoHome')} className="shrink-0">
            <Image
              src="/images/home/logo.svg"
              alt={t('logoAlt')}
              width={165}
              height={59}
              priority
              className="h-[42px] w-auto lg:h-[59px]"
            />
          </Link>

          {/* Desktop utilities */}
          <div className="hidden items-center gap-5 lg:flex">
            <HeaderSearch placeholders={SEARCH_PLACEHOLDERS} className="w-[280px] xl:w-[463px]" />

            <a
              data-edit="CONTACT"
              href={CONTACT.phoneHref}
              className="flex h-[47px] items-center justify-center gap-2.5 whitespace-nowrap rounded-[8px] border border-paper px-4 text-[14px] text-foreground transition-colors hover:border-accent hover:text-accent"
            >
              <Phone className="size-5 text-accent" aria-hidden="true" />
              {CONTACT.phone}
            </a>

            <LanguageSwitcher />

            <span className="h-9 w-px bg-border" aria-hidden="true" />

            <Link href="/account" aria-label={t('account')} className="text-foreground hover:text-accent">
              <User className="size-6" aria-hidden="true" />
            </Link>

            <button
              type="button"
              aria-label={t('wishlist')}
              className="relative text-foreground hover:text-accent"
            >
              <Heart className="size-6" aria-hidden="true" />
              <span className="absolute -right-1.5 -top-1 flex size-[15px] items-center justify-center rounded-full bg-accent text-[10px] font-medium text-white">
                0
              </span>
            </button>

            <span className="h-9 w-px bg-border" aria-hidden="true" />

            <CartBadge variant="desktop" />
          </div>

          {/* Mobile utilities */}
          <div className="flex items-center gap-4 lg:hidden">
            <CartBadge variant="mobile" />
            <Link href="/account" aria-label={t('account')} className="text-foreground">
              <User className="size-6" aria-hidden="true" />
            </Link>
            <HeaderMobile
              nav={mobileNav}
              adopt={ADOPT_LINK}
              phone={{ label: CONTACT.phone, href: CONTACT.phoneHref }}
              searchPlaceholders={SEARCH_PLACEHOLDERS}
            />
          </div>
        </HeaderReveal>

        {/* Nav row with the Προϊόντα mega menu */}
        <HeaderReveal delay={0.16} editKey="NAV">
          <HeaderNav nav={NAV} adopt={ADOPT_LINK} mega={MEGA_MENU} partners={partners} />
        </HeaderReveal>
        </div>
      </header>
    </>
  )
}
