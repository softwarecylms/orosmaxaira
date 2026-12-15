/**
 * Who at the farm receives the site's notification emails.
 *
 * The lists are managed in the Medusa admin («Ρυθμίσεις → Email ειδοποιήσεων»,
 * medusa/apps/backend/src/lib/notification-recipients.ts). A list set there
 * replaces this server's own setting for that email; with none set — or if
 * Medusa cannot be reached, or MEDUSA_SECRET_API_KEY is missing — the server's
 * setting applies exactly as before:
 *   orders → ORDER_NOTIFICATION_EMAILS, else the forms list
 *   forms  → CONTACT_TO_EMAIL, else SMTP_USER
 *
 * Every lookup also reports this server's lists to Medusa, so the admin page
 * can show who receives the emails today. (Bookings are emailed by Medusa
 * itself and never pass through here.)
 */

export type TeamEmail = 'orders' | 'forms'

/** A comma-separated list of addresses from the environment, or [] when unset. */
export function addressList(value: string | undefined): string[] {
  return (value ?? '').split(',').map((a) => a.trim()).filter(Boolean)
}

/** This server's own lists — what applied before the admin page, and the fallback. */
export function serverLists(): Record<TeamEmail, string[]> {
  const forms = addressList(process.env.CONTACT_TO_EMAIL ?? process.env.SMTP_USER)
  const orders = addressList(process.env.ORDER_NOTIFICATION_EMAILS)
  return { forms, orders: orders.length ? orders : forms }
}

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string' && v.includes('@')) : []

/**
 * The lists set in the Medusa admin ([] = not set there), or null when they
 * cannot be read — the caller then keeps the server's lists.
 */
async function adminLists(): Promise<Record<TeamEmail, string[]> | null> {
  const key = process.env.MEDUSA_SECRET_API_KEY
  const base = process.env.MEDUSA_BACKEND_URL?.replace(/\/$/, '')
  if (!key || !base) return null
  try {
    const res = await fetch(`${base}/admin/notification-settings/resolve`, {
      method: 'POST',
      headers: {
        authorization: `Basic ${Buffer.from(`${key}:`).toString('base64')}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(serverLists()),
      cache: 'no-store',
      signal: AbortSignal.timeout(3000),
    })
    // 404 until the Medusa side is deployed: quietly keep the server's lists.
    if (!res.ok) {
      if (res.status !== 404) console.warn('[email] recipient lists from Medusa unavailable', res.status)
      return null
    }
    const body = (await res.json()) as { orders?: unknown; forms?: unknown }
    return { orders: strings(body.orders), forms: strings(body.forms) }
  } catch (err) {
    console.warn('[email] recipient lists from Medusa unavailable', (err as Error)?.message ?? err)
    return null
  }
}

/** Recipients for one of the farm's notification emails. Never throws. */
export async function teamRecipients(kind: TeamEmail): Promise<string[]> {
  const server = serverLists()
  const admin = await adminLists()
  const forms = admin?.forms.length ? admin.forms : server.forms
  if (kind === 'forms') return forms
  if (admin?.orders.length) return admin.orders
  const own = addressList(process.env.ORDER_NOTIFICATION_EMAILS)
  return own.length ? own : forms
}

/** Tell Medusa this server's lists (on start-up), so the admin page can show them. */
export async function reportServerLists(): Promise<void> {
  await adminLists()
}
