import { NextResponse } from 'next/server'
import { unsubscribeByToken } from '../../../lib/marketing'
import { rateLimit } from '../../../lib/rate-limit'

// One-click unsubscribe. Works from the page button and from the mail app's own Unsubscribe button (List-Unsubscribe-Post).
// The token is the personal 64-character code in the guest's link, so it needs no login. Never blocked by the tour operator switch.
export async function POST(req: Request) {
  const limited = await rateLimit(req, 'unsubscribe', 30, 600)
  if (limited) return limited
  let token = new URL(req.url).searchParams.get('t') || ''
  if (!token) {
    try { token = String(((await req.json()) as any)?.token || '') } catch { /* form post from a mail app carries the token in the URL */ }
  }
  const ok = await unsubscribeByToken(token.trim())
  return NextResponse.json({ ok }, { status: ok ? 200 : 404 })
}
