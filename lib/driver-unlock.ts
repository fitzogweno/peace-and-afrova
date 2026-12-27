import { mauritiusToday } from './service-guarantee'

/** Driver name, plate and phone are shown to the guest from this many days before arrival. */
export const DRIVER_UNLOCK_DAYS = 10

/**
 * Business rule, enforced on the server: driver details unlock 10 days before arrival and stay unlocked during and after the trip.
 * (The first version also required daysToGo >= 0, which hid the driver again from the day after arrival, in the middle of a trip.)
 * Unknown or unparseable dates stay locked.
 */
export function driverUnlocked(travelStart: unknown): boolean {
  if (!travelStart) return false
  const travel = Date.parse(String(travelStart).slice(0, 10) + 'T00:00:00Z')
  if (Number.isNaN(travel)) return false
  const today = Date.parse(mauritiusToday() + 'T00:00:00Z')
  return Math.round((travel - today) / 86_400_000) <= DRIVER_UNLOCK_DAYS
}
