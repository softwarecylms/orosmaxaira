/**
 * Christmas 2026: bee pollen and royal jelly ordered after 20 December are
 * delivered after the holidays (the farm's request, 2026-12-17).
 *
 * The notice shows in the announcement bar, on the two products' pages and at
 * checkout when one of them is in the cart — and disappears by itself at
 * `HOLIDAY_NOTICE_UNTIL`, so nothing has to be taken down in January. Every
 * page under [locale] renders per request (the layout is force-dynamic), so the
 * date is checked on each visit, not frozen into a cached page.
 */

/** The products the notice is about: Γύρη Μελισσών and Βασιλικός πολτός. */
export const HOLIDAY_NOTICE_HANDLES = ['gyri-oros-machaira', 'vasilikos-poltos-oros-machaira']

/** Hidden from midnight 7 January 2027, Cyprus time (after Epiphany). */
export const HOLIDAY_NOTICE_UNTIL = Date.parse('2027-01-07T00:00:00+02:00')

export const holidayNoticeActive = (now = Date.now()) => now < HOLIDAY_NOTICE_UNTIL

/** Whether this product's page and checkout line carry the notice right now. */
export const hasHolidayNotice = (handle: string, now = Date.now()) =>
  holidayNoticeActive(now) && HOLIDAY_NOTICE_HANDLES.includes(handle)
