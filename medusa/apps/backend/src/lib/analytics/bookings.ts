import type { MedusaContainer } from "@medusajs/framework/types"
import { BOOKINGS_MODULE } from "../../modules/bookings"
import type BookingsModuleService from "../../modules/bookings/service"
import { bucketKey, bucketsFor, localDateHour, reportFrame, type DateRange } from "./dates"
import type { AnalyticsSettings } from "./settings"

/**
 * «Αναλύσεις → Κρατήσεις»: the activity and workshop bookings, which are paid
 * outside the shop's orders (bookings module, lib/booking-payment.ts) and so
 * appear in no other report. Same frame as every report (range, comparison,
 * totals per day/week/month), its own figures:
 *
 *  - bookings      confirmed (paid) bookings
 *  - people        adults + children + infants on them
 *  - revenue       what those bookings were paid (prices include VAT)
 *  - cancellations bookings paid and then cancelled in the admin — the refund
 *                  is done in Stripe, so they are left out of the revenue
 *
 * A booking never paid (the customer left the payment page) is not counted.
 * Neither is a booking of a hidden activity (the €1 test activity).
 *
 * `basis` picks which date a booking falls on: the day it was made ("booked",
 * like an order) or the day of the visit ("visit", to see who is coming).
 */

export const BASES = ["booked", "visit"] as const
export type Basis = (typeof BASES)[number]

type Kind = "activity" | "workshop"

export type BookingFact = {
  id: string
  reference: string
  created_at: string
  /** The day it falls on for the report's basis, in Cyprus time, and its hour. */
  date: string
  hour: number
  booked_date: string
  visit_date: string | null
  visit_time: string | null
  status: "confirmed" | "cancelled"
  programme_key: string
  programme_id: string | null
  kind: Kind | null
  programme: string
  combo_label: string | null
  customer: string
  email: string
  phone: string
  adults: number
  children: number
  infants: number
  people: number
  amount: number
  locale: string
}

const money = (n: number) => Math.round(n * 100) / 100
const str = (v: unknown) => (typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim())
const BATCH = 500

async function loadBookingFacts(container: MedusaContainer, basis: Basis): Promise<BookingFact[]> {
  const service = container.resolve<BookingsModuleService>(BOOKINGS_MODULE)
  const rows: any[] = []
  for (let skip = 0; ; skip += BATCH) {
    const page = await service.listBookings(
      { status: ["confirmed", "cancelled"] },
      { relations: ["slot", "activity", "workshop"], skip, take: BATCH, order: { created_at: "ASC" } }
    )
    rows.push(...page)
    if (page.length < BATCH) break
  }

  const facts: BookingFact[] = []
  for (const b of rows) {
    if (b.activity?.hidden) continue
    // A cancelled booking counts only if it had been paid (cancelled in the admin).
    if (b.status === "cancelled" && !b.payment_id) continue
    const booked = localDateHour(new Date(b.created_at))
    const visitDate = str(b.slot?.date) || null
    const visitTime = str(b.slot?.start_time) || null
    if (basis === "visit" && !visitDate) continue
    const kind: Kind | null = b.activity_id ? "activity" : b.workshop_id ? "workshop" : null
    const programme_id = b.activity_id ?? b.workshop_id ?? null
    const adults = Number(b.adults) || 0
    const children = Number(b.children) || 0
    const infants = Number(b.infants) || 0
    facts.push({
      id: b.id,
      reference: str(b.reference),
      created_at: new Date(b.created_at).toISOString(),
      date: basis === "visit" ? visitDate! : booked.date,
      hour: basis === "visit" ? Number(visitTime?.slice(0, 2)) || 0 : booked.hour,
      booked_date: booked.date,
      visit_date: visitDate,
      visit_time: visitTime,
      status: b.status,
      programme_key: programme_id ?? "deleted",
      programme_id,
      kind,
      programme: str(b.activity?.title) || str(b.workshop?.title) || "Διαγραμμένη δραστηριότητα",
      combo_label: str(b.combo_label) || null,
      customer: str(b.customer_name),
      email: str(b.email).toLowerCase(),
      phone: str(b.phone),
      adults,
      children,
      infants,
      people: adults + children + infants,
      amount: Number(b.total_amount) || 0,
      locale: str(b.locale) || "el",
    })
  }
  return facts
}

const inRange = (r: DateRange) => (f: BookingFact) => f.date >= r.from && f.date <= r.to

function bookingTotals(facts: BookingFact[]) {
  const t = {
    bookings: 0,
    people: 0,
    adults: 0,
    children: 0,
    infants: 0,
    booking_revenue: 0,
    avg_booking_value: 0,
    cancellations: 0,
    cancelled_amount: 0,
  }
  for (const f of facts) {
    if (f.status === "cancelled") {
      t.cancellations++
      t.cancelled_amount += f.amount
      continue
    }
    t.bookings++
    t.people += f.people
    t.adults += f.adults
    t.children += f.children
    t.infants += f.infants
    t.booking_revenue += f.amount
  }
  t.avg_booking_value = t.bookings ? t.booking_revenue / t.bookings : 0
  return Object.fromEntries(Object.entries(t).map(([k, v]) => [k, money(v)]))
}

function programmeRows(facts: BookingFact[]) {
  const groups = new Map<string, { facts: BookingFact[]; first: BookingFact }>()
  for (const f of facts) {
    const g = groups.get(f.programme_key) ?? { facts: [], first: f }
    g.facts.push(f)
    groups.set(f.programme_key, g)
  }
  return [...groups.entries()].map(([key, g]) => ({
    id: key,
    programme_id: g.first.programme_id,
    kind: g.first.kind,
    title: g.first.programme,
    ...bookingTotals(g.facts),
  }))
}

function bookingRows(facts: BookingFact[]) {
  return [...facts]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map(({ programme_key: _key, date: _date, hour: _hour, ...f }) => f)
}

export async function buildBookingsReport(
  container: MedusaContainer,
  q: { period?: unknown; compare?: unknown; after?: unknown; before?: unknown; interval?: unknown; programme?: unknown; basis?: unknown },
  settings: AnalyticsSettings
) {
  const { period, compare, range, previousRange, interval, allowed } = reportFrame(q, settings)
  const basis: Basis = BASES.includes(q.basis as Basis) ? (q.basis as Basis) : "booked"
  const programme = typeof q.programme === "string" && q.programme ? q.programme : null

  const service = container.resolve<BookingsModuleService>(BOOKINGS_MODULE)
  const [all, activities, workshops] = await Promise.all([
    loadBookingFacts(container, basis),
    service.listActivities({ hidden: false }, { select: ["id", "title"] }),
    service.listWorkshops({}, { select: ["id", "title"] }),
  ])

  const ofProgramme = (f: BookingFact) => !programme || f.programme_key === programme
  const current = all.filter((f) => inRange(range)(f) && ofProgramme(f))
  const previous = all.filter((f) => inRange(previousRange)(f) && ofProgramme(f))

  const byBucket = (facts: BookingFact[]) => {
    const map = new Map<string, BookingFact[]>()
    for (const f of facts) {
      const key = bucketKey(f.date, f.hour, interval)
      const list = map.get(key)
      if (list) list.push(f)
      else map.set(key, [f])
    }
    return map
  }
  const currentByBucket = byBucket(current)
  const previousByBucket = byBucket(previous)
  const previousBuckets = bucketsFor(previousRange, interval)
  const intervals = bucketsFor(range, interval).map((b, i) => {
    const pb = previousBuckets[i]
    return {
      key: b.key,
      from: b.from,
      to: b.to,
      current: bookingTotals(currentByBucket.get(b.key) ?? []),
      previous_from: pb?.from ?? null,
      previous_to: pb?.to ?? null,
      previous: pb ? bookingTotals(previousByBucket.get(pb.key) ?? []) : null,
    }
  })

  const byTitle = (a: { title: string }, b: { title: string }) => a.title.localeCompare(b.title, "el")
  return {
    report: "bookings",
    period,
    compare,
    range,
    compare_range: previousRange,
    interval,
    intervals_allowed: allowed,
    product_id: null,
    vat_rate: 0,
    totals: { current: bookingTotals(current), previous: bookingTotals(previous) },
    intervals,
    rows: programmeRows(current),
    rows_kind: "programmes",
    bookings: bookingRows(current),
    basis,
    programme,
    programmes: [
      ...(activities as any[]).map((a) => ({ id: a.id, title: str(a.title), kind: "activity" as const })).sort(byTitle),
      ...(workshops as any[]).map((w) => ({ id: w.id, title: str(w.title), kind: "workshop" as const })).sort(byTitle),
    ],
  }
}
