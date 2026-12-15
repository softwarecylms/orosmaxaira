import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { getNotificationSettings, saveNotificationLists } from "../../../lib/notification-recipients"

/** GET /admin/notification-settings — the recipient lists and the server's own (src/lib/notification-recipients.ts). */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  res.json({ settings: await getNotificationSettings(req.scope) })
}

/** POST /admin/notification-settings — { orders, bookings, forms }: save the lists; [] = use the server's setting. */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  res.json({ settings: await saveNotificationLists(req.scope, req.body) })
}
