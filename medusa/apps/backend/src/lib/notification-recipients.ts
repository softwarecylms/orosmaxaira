import type { MedusaContainer } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"

/**
 * Who at the farm receives the shop's notification emails — «Ρυθμίσεις →
 * Email ειδοποιήσεων» in this admin.
 *
 * Three lists: new shop orders, activity/workshop bookings, enquiry forms.
 * A list set here replaces the server's own setting for that email
 * (ORDER_NOTIFICATION_EMAILS and CONTACT_TO_EMAIL on the storefront,
 * BOOKING_ADMIN_EMAIL here). A list left empty — or never saved — means the
 * server's setting still applies, so nothing changes until someone saves a
 * list, and no email is ever left without a recipient.
 *
 * Orders and forms are emailed by the storefront. It asks for these lists
 * through POST /admin/notification-settings/resolve (with its secret API key)
 * and, in the same call, reports its own server lists, so this page can show
 * who receives those emails today and start from that list.
 *
 * Kept in the store's metadata: `notifications` (set here) and
 * `notifications_site` (what the storefront last reported).
 */

export const KINDS = ["orders", "bookings", "forms"] as const
export type Kind = (typeof KINDS)[number]
export type RecipientLists = Record<Kind, string[]>

export type SiteReport = { orders: string[]; forms: string[]; reported_at: string }

export type NotificationSettings = {
  /** Lists set in the admin; [] = not set here, the server's setting applies. */
  lists: RecipientLists
  updated_at: string | null
  /** The storefront's own lists for orders and forms, as it last reported them. */
  site: SiteReport | null
  /** BOOKING_ADMIN_EMAIL — the bookings list when none is set here. */
  server_bookings: string[]
}

const MAX_ADDRESSES = 20
const EMAIL = /^[^\s@,;<>"']+@[^\s@,;<>"']+\.[^\s@,;<>"']{2,}$/
/** The storefront reports its lists at most this often unless they change. */
const REPORT_EVERY_MS = 6 * 60 * 60 * 1000

/** A comma-separated string or an array → trimmed, non-empty entries. */
function entries(value: unknown): string[] {
  const raw = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : []
  return raw.map((v) => (typeof v === "string" ? v.trim() : "")).filter(Boolean)
}

/** Valid addresses only, lower-cased, without repeats. */
export function cleanList(value: unknown): string[] {
  const seen = new Set<string>()
  for (const address of entries(value)) {
    const a = address.toLowerCase()
    if (EMAIL.test(a) && a.length <= 254) seen.add(a)
  }
  return [...seen].slice(0, MAX_ADDRESSES)
}

/**
 * BOOKING_ADMIN_EMAIL, split exactly as the booking email always has — the
 * fallback stays what it was before this page existed.
 */
export function serverBookingList(): string[] {
  return (process.env.BOOKING_ADMIN_EMAIL || "info@orosmaxaira.com")
    .split(",")
    .map((address) => address.trim())
    .filter(Boolean)
}

function readLists(stored: unknown): { lists: RecipientLists; updated_at: string | null } {
  const s = (stored && typeof stored === "object" ? stored : {}) as Record<string, unknown>
  return {
    lists: { orders: cleanList(s.orders), bookings: cleanList(s.bookings), forms: cleanList(s.forms) },
    updated_at: typeof s.updated_at === "string" ? s.updated_at : null,
  }
}

function readSite(stored: unknown): SiteReport | null {
  if (!stored || typeof stored !== "object") return null
  const s = stored as Record<string, unknown>
  if (typeof s.reported_at !== "string") return null
  return {
    orders: entries(s.orders).slice(0, MAX_ADDRESSES),
    forms: entries(s.forms).slice(0, MAX_ADDRESSES),
    reported_at: s.reported_at,
  }
}

async function theStore(container: MedusaContainer) {
  const stores = container.resolve(Modules.STORE)
  const [store] = await stores.listStores({}, { take: 1, select: ["id", "metadata"] })
  if (!store) throw new Error("Δεν βρέθηκε κατάστημα.")
  return { stores, store, metadata: (store.metadata ?? {}) as Record<string, unknown> }
}

export async function getNotificationSettings(container: MedusaContainer): Promise<NotificationSettings> {
  const { metadata } = await theStore(container)
  const { lists, updated_at } = readLists(metadata.notifications)
  return { lists, updated_at, site: readSite(metadata.notifications_site), server_bookings: serverBookingList() }
}

/** Save the three lists. Any invalid address refuses the whole save, naming it. */
export async function saveNotificationLists(container: MedusaContainer, input: unknown): Promise<NotificationSettings> {
  const body = (input && typeof input === "object" ? input : {}) as Record<string, unknown>
  const invalid = KINDS.flatMap((kind) => entries(body[kind]).filter((a) => !cleanList([a]).length))
  if (invalid.length) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Μη έγκυρη διεύθυνση email: ${invalid.join(", ")}`
    )
  }
  if (KINDS.some((kind) => entries(body[kind]).length > MAX_ADDRESSES)) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, `Έως ${MAX_ADDRESSES} διευθύνσεις ανά λίστα.`)
  }
  const lists = { orders: cleanList(body.orders), bookings: cleanList(body.bookings), forms: cleanList(body.forms) }
  // Read the metadata right before writing; every other key is kept as it is.
  const { stores, store, metadata } = await theStore(container)
  await stores.updateStores(store.id, {
    metadata: { ...metadata, notifications: { ...lists, updated_at: new Date().toISOString() } },
  })
  return getNotificationSettings(container)
}

/**
 * For the storefront: the orders and forms lists set here ([] = not set), after
 * noting the storefront's own lists (`reported`) for the admin page. The note
 * is written only when it changed or is older than a few hours, so sending an
 * email does not mean a write.
 */
export async function resolveForSite(
  container: MedusaContainer,
  reported: unknown
): Promise<{ orders: string[]; forms: string[] }> {
  const { stores, store, metadata } = await theStore(container)
  const { lists } = readLists(metadata.notifications)

  const r = (reported && typeof reported === "object" ? reported : {}) as Record<string, unknown>
  const next = { orders: entries(r.orders).slice(0, MAX_ADDRESSES), forms: entries(r.forms).slice(0, MAX_ADDRESSES) }
  const previous = readSite(metadata.notifications_site)
  const same =
    previous &&
    previous.orders.join(",") === next.orders.join(",") &&
    previous.forms.join(",") === next.forms.join(",") &&
    Date.now() - Date.parse(previous.reported_at) < REPORT_EVERY_MS
  if (!same && (next.orders.length || next.forms.length)) {
    await stores.updateStores(store.id, {
      metadata: { ...metadata, notifications_site: { ...next, reported_at: new Date().toISOString() } },
    })
  }
  return { orders: lists.orders, forms: lists.forms }
}

/**
 * Who gets the farm's copy of a booking: the list set in the admin, else
 * BOOKING_ADMIN_EMAIL. Never throws — a settings problem falls back to the
 * server list, so a confirmed booking is always announced.
 */
export async function bookingRecipients(container: MedusaContainer): Promise<string[]> {
  try {
    const { lists } = await getNotificationSettings(container)
    if (lists.bookings.length) return lists.bookings
  } catch (e: unknown) {
    container
      .resolve("logger")
      .warn(`Booking recipients: admin list unavailable, using BOOKING_ADMIN_EMAIL (${(e as Error)?.message ?? e})`)
  }
  return serverBookingList()
}
