import { createHmac } from 'crypto'

/**
 * A short security code per booking, for example "K7M-Q4R". It is worked out from the booking reference with a server-side secret,
 * so nothing is stored and a scammer who only knows a reference cannot produce it. We print it in every email and alert about a booking
 * and show it on the guest's own pages: a message that claims to be us but lacks the code is not from us.
 * The secret is GUEST_CODE_SECRET, or the Supabase service key when that is not set. Server only.
 */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789' // no 0/O, 1/I/L

export function guestCode(bookingRef: string | null | undefined): string {
  const ref = String(bookingRef || '').trim()
  const secret = process.env.GUEST_CODE_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!ref || !secret) return ''
  const bytes = createHmac('sha256', secret).update(`guest-code:${ref}`).digest()
  let out = ''
  for (let i = 0; i < 6; i++) out += ALPHABET[bytes[i] % ALPHABET.length]
  return `${out.slice(0, 3)}-${out.slice(3)}`
}
