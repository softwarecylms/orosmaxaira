import { defineWidgetConfig } from "@medusajs/admin-sdk"

/**
 * The shop sells in euro only, so the promotion form's «Currency Code» rule
 * (Promotions → Create, and editing a promotion's conditions) is chosen for the
 * admin and hidden.
 *
 * It cannot simply be removed: a fixed-amount promotion needs a currency, which
 * Medusa saves from that required rule as `application_method.currency_code`;
 * without it the «Promotion Value» field falls back to USD and stays disabled.
 * Nor can the backend pre-fill it — the rule's value field clears itself when it
 * mounts on a form already being edited (right after a promotion type is picked).
 * So, the way a person would: once the row is on screen, pick «Euro» in it (only
 * if it is not already picked — the picked option carries a check mark), and
 * hide the row together with the "and" divider next to it.
 *
 * The create form is its own page, not inside the Promotions list, so no widget
 * zone is on screen there. Widget modules are loaded when the admin starts, so
 * the watcher below is installed at module load and covers every page; the
 * component itself renders nothing.
 *
 * Matched on the rule row's locked field reading "Currency Code" — that label
 * comes from Medusa's backend (rule-attributes-map), so it is the same whatever
 * the admin language. The option is matched on its value label "Euro", from the
 * same backend.
 */

const LABEL = "Currency Code"
const EURO = "Euro"
const ROW = "div.rounded-xl.border.flex-row"
const MARK = "data-oros-euro-hidden"

const text = (el: Element | null) => el?.textContent?.trim() ?? ""

function isCurrencyRow(row: Element) {
  return Array.from(row.querySelectorAll("*")).some((el) => el.childElementCount === 0 && text(el) === LABEL)
}

/** The "and" badge row between two rules: after this one, or — when it is the last rule — before it. */
const isDivider = (el: Element | null): el is HTMLElement =>
  !!el && !el.matches(ROW) && text(el).length > 0 && text(el).length < 12

function pickEuro(row: Element) {
  const euro = Array.from(row.querySelectorAll<HTMLElement>("[role=option]")).find((o) => text(o) === EURO)
  // Not loaded yet: the observer comes back when the options arrive.
  if (euro && !euro.querySelector("svg")) euro.click()
}

function handleCurrencyRows() {
  if (!location.pathname.includes("/promotions")) return
  document.querySelectorAll<HTMLElement>(ROW).forEach((row) => {
    if (!row.hasAttribute(MARK)) {
      if (!isCurrencyRow(row)) return
      row.setAttribute(MARK, "")
      row.style.display = "none"
      const next = row.nextElementSibling
      const prev = row.previousElementSibling
      if (isDivider(next)) next.style.display = "none"
      else if (isDivider(prev)) prev.style.display = "none"
    }
    pickEuro(row)
  })
}

if (typeof window !== "undefined" && !(window as any).__orosEuroOnly) {
  ;(window as any).__orosEuroOnly = true
  const start = () => {
    handleCurrencyRows()
    new MutationObserver(handleCurrencyRows).observe(document.body, { childList: true, subtree: true })
  }
  if (document.body) start()
  else window.addEventListener("DOMContentLoaded", start)
}

const PromotionEuroOnly = () => null

export const config = defineWidgetConfig({
  zone: "promotion.list.before",
})

export default PromotionEuroOnly
