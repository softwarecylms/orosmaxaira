import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { resolveForSite } from "../../../../lib/notification-recipients"

/**
 * POST /admin/notification-settings/resolve — called by the storefront (secret
 * API key, like /admin/order-counts) when it emails the team. Body: its own
 * server lists { orders, forms }. Answers the lists set in the admin
 * { orders, forms } ([] = not set: the storefront keeps its own list).
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  res.json(await resolveForSite(req.scope, req.body))
}
