import { supabaseAdmin } from './supabase-admin'
import { logJourney } from './journey-log'
import { sendGuestAck } from './guest-ack'
import { sendTripPush } from './push'
import { formatQuoteMoney } from './quote-money'

/**
 * Tells the guest what happened to their "tailor this proposal" request: email (with their security code) plus a push alert
 * if they turned alerts on. The address comes from our records. Returns whether the email went out, so callers can warn the admin.
 */
export async function notifyProposalResult(quoteId: string, outcome: 'updated' | 'declined'): Promise<{ emailed: boolean; pushed: number }> {
  try {
    const { data: q } = await supabaseAdmin()
      .from('quotations')
      .select('booking_ref, total, currency, exchange_rate, amendment_request, bookings ( service_credit ), enquiries ( customers ( full_name, email ) )')
      .eq('id', quoteId).maybeSingle()
    if (!q) return { emailed: false, pushed: 0 }
    const e: any = Array.isArray((q as any).enquiries) ? (q as any).enquiries[0] : (q as any).enquiries
    const c: any = Array.isArray(e?.customers) ? e.customers[0] : e?.customers
    const b: any = Array.isArray((q as any).bookings) ? (q as any).bookings[0] : (q as any).bookings
    const ref = String((q as any).booking_ref)
    const total = Number((q as any).total) - (Number(b?.service_credit) || 0)
    const path = `/portal/quote?ref=${encodeURIComponent(ref)}`
    const updated = outcome === 'updated'

    const emailed = await sendGuestAck({
      to: c?.email, name: c?.full_name, bookingRef: ref,
      from: 'Peace and Afrova <bookings@peaceandafrova.com>',
      subject: updated ? `Your tailored proposal is ready - Ref: ${ref}` : `An update on your request - Ref: ${ref}`,
      heading: updated ? 'Your tailored proposal is ready' : 'An update on your request',
      intro: updated
        ? 'We have gone through your request and updated your proposal. Please review the new details and total.'
        : 'Thank you for your request. We could not change the proposal this time, so it stays as originally quoted. You can still accept it, or reply to this email and we will find a way together.',
      details: [
        { label: 'Your request', value: String((q as any).amendment_request || '') },
        ...(updated ? [{ label: 'Updated total', value: formatQuoteMoney(total, (q as any).currency, Number((q as any).exchange_rate)) }] : []),
      ],
      button: { label: updated ? 'Review your proposal' : 'Open your proposal', path },
      footer: 'You can accept it from the same page whenever you are ready.',
    })
    const pushed = await sendTripPush(ref, {
      title: updated ? 'Your tailored proposal is ready' : 'An update on your request',
      body: updated ? 'We updated your proposal. Tap to review the new total.' : 'Tap to see our reply.',
      url: path, tag: 'proposal-update',
    })
    await logJourney({ ref, kind: updated ? 'proposal_updated' : 'proposal_declined', actor: 'admin', detail: emailed ? 'Guest emailed' : 'Email failed' })
    return { emailed, pushed }
  } catch (err) {
    console.error('PROPOSAL RESULT NOTIFY FAILED:', err)
    return { emailed: false, pushed: 0 }
  }
}
