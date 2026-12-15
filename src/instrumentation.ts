/**
 * Runs once when the server starts. Tells Medusa this server's notification
 * lists, so «Email ειδοποιήσεων» in the Medusa admin shows who receives the
 * emails today (src/lib/notification-lists.ts). Best effort: never throws,
 * never delays start-up, skipped during `next build`.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  if (process.env.NEXT_PHASE === 'phase-production-build') return
  const timer = setTimeout(() => {
    import('./lib/notification-lists')
      .then((m) => m.reportServerLists())
      .catch(() => {})
  }, 15_000)
  timer.unref?.()
}
