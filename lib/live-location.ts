/** Live Arrival rules shared by the driver and guest routes. */

/** A job shares location only between acceptance and pickup. */
export const SHARING_STATUSES = ['Accepted', 'En Route']

/** The guest sees a position only if it is at most this old. A phone that goes quiet stops showing, instead of showing a stale dot. */
export const LIVE_FRESH_SECONDS = 180

/** Rows older than this are deleted (opportunistically, on later driver posts). */
export const LIVE_PURGE_HOURS = 24

export type Point = { lat: number; lng: number; accuracy_m: number | null; heading: number | null; speed_mps: number | null }

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** Returns a clean point, or null if the body is not a usable position. */
export function parsePoint(body: any): Point | null {
  const lat = num(body?.lat)
  const lng = num(body?.lng)
  if (lat === null || lng === null || lat < -90 || lat > 90 || lng < -180 || lng > 180) return null
  const round = (v: number | null, digits: number) => (v === null ? null : Number(v.toFixed(digits)))
  return {
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
    accuracy_m: round(num(body?.accuracy), 1),
    heading: round(num(body?.heading), 0),
    speed_mps: round(num(body?.speed), 1),
  }
}
