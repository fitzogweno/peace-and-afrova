import { NextResponse } from 'next/server'
import { Resend } from 'resend'
import { supabaseAdmin } from '../../../../lib/supabase-admin'
import { esc } from '../../../../lib/html'
import { emailLayout } from '../../../../lib/email-layout'
import { errMsg } from '../../../../lib/errors'

// Safety net: every morning, if any guest "tailor this proposal" request is still open, the admin gets one email listing them.
// It stops by itself once the requests are closed (send the revised proposal, or use the buttons on the admin dashboard).
export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET
  if (!cronSecret || request.headers.get('authorization') !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  try {
    const { data, error } = await supabaseAdmin()
      .from('quotations')
      .select('booking_ref, amendment_request, enquiries ( customers ( full_name ) )')
      .eq('counter_offer_status', 'Pending')
      .neq('quote_status', 'Accepted')
    if (error) throw error
    const rows = (data || []) as any[]
    if (rows.length === 0) return NextResponse.json({ waiting: 0 })
    if (!process.env.RESEND_API_KEY) return NextResponse.json({ waiting: rows.length, emailed: false })

    const list = rows.map((r) => {
      const e: any = Array.isArray(r.enquiries) ? r.enquiries[0] : r.enquiries
      const c: any = Array.isArray(e?.customers) ? e.customers[0] : e?.customers
      return `<p style="margin:0 0 12px 0;"><strong style="color:#4B2A48;">${esc(r.booking_ref)}</strong> ${esc(c?.full_name || 'Guest')}<br><span style="color:#6B6B6B;">${esc(String(r.amendment_request || '').slice(0, 300))}</span></p>`
    }).join('')
    const { error: mailErr } = await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: 'Peace and Afrova <bookings@peaceandafrova.com>',
      to: [process.env.ADMIN_ALERT_EMAIL || 'hello@peaceandafrova.com'],
      subject: `${rows.length} guest request${rows.length === 1 ? '' : 's'} waiting for a reply`,
      html: emailLayout({
        preheader: 'A guest asked us to tailor their proposal and is waiting.',
        heading: `${rows.length} guest request${rows.length === 1 ? '' : 's'} waiting`,
        bodyHtml: `<p style="margin:0 0 14px 0;">These guests cannot accept their proposal until you reply. Open the quote, edit and press Send: the guest is emailed and alerted automatically.</p>${list}`,
        button: { label: 'Open the admin dashboard', url: 'https://peaceandafrova.com/admin' },
      }),
    })
    if (mailErr) throw mailErr
    return NextResponse.json({ waiting: rows.length, emailed: true })
  } catch (err) {
    console.error('TAILOR WATCH FAILED:', err)
    return NextResponse.json({ error: errMsg(err) }, { status: 500 })
  }
}
