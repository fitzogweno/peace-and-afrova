import { makeRef } from '../../../lib/refs'
import { requireAdmin } from '../../../lib/auth-admin'
import { supabaseAdmin } from '../../../lib/supabase-admin'
import { NextResponse } from 'next/server'
import { errMsg } from '../../../lib/errors'

export async function POST(req: Request) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return auth.response

  try {
    const body = await req.json()
    const supabase = supabaseAdmin()

    if (!Array.isArray(body.items) || body.items.length === 0) {
      return NextResponse.json({ error: 'A quote needs at least one line item' }, { status: 400 })
    }
    const sub = Number(body.subtotal), vat = Number(body.vat), total = Number(body.total)
    if (![sub, vat, total].every(Number.isFinite) || sub < 0 || Math.abs(sub + vat - total) > 0.05) {
      return NextResponse.json({ error: 'Totals do not add up (subtotal + VAT must equal total)' }, { status: 400 })
    }
    // VAT is charged once, on the discounted subtotal. A total that carries VAT twice (or none) is refused here, not sent to the guest.
    if (Math.abs(vat - sub * 0.15) > 1) {
      return NextResponse.json({ error: 'VAT must be 15% of the subtotal, charged once' }, { status: 400 })
    }
    const clean = body.items.map((item: any) => ({
      desc: String(item.desc ?? '').slice(0, 300),
      pax: Math.max(1, Math.floor(Number(item.pax) || 1)),
      cost: Number(item.cost) || 0,
      sell: Number(item.sell) || 0,
    }))
    const toRow = (quotationId: string, item: { desc: string; pax: number; cost: number; sell: number }) => ({
      quotation_id: quotationId,
      description: item.desc,
      pax: item.pax,
      supplier_cost: item.cost,
      sell_price: item.sell,
      vat_amount: (item.sell * item.pax) * 0.15,
      total_line: (item.sell * item.pax)
    })

    // Saving again updates the same quote. Before, every Save created a second quote and left the guest's draft untouched.
    const existingRef = typeof body.existing_ref === 'string' ? body.existing_ref.trim() : ''
    if (existingRef && body.enquiry_id) {
      const { data: existing } = await supabase
        .from('quotations').select('id, booking_ref')
        .eq('booking_ref', existingRef).eq('enquiry_id', body.enquiry_id).maybeSingle()
      if (existing) {
        const { data: booked } = await supabase.from('bookings').select('id').eq('quotation_id', existing.id).maybeSingle()
        if (booked) {
          return NextResponse.json({ error: 'The client has already accepted this quote, so it can no longer be edited.' }, { status: 409 })
        }
        // A DRAFT- reference is internal only (the portal refuses it), so it becomes a real client reference on the first save.
        const ref = existing.booking_ref.startsWith('DRAFT-') ? makeRef('PA') : existing.booking_ref
        const { data: oldItems } = await supabase.from('quotation_items').select('id').eq('quotation_id', existing.id)
        const { error: upErr } = await supabase.from('quotations').update({
          booking_ref: ref, travel_start: body.travel_start, travel_end: body.travel_end || null,
          subtotal: body.subtotal, vat: body.vat, total: body.total,
          currency: body.currency, exchange_rate: body.exchange_rate,
        }).eq('id', existing.id)
        if (upErr) throw upErr
        // Insert the new lines first and remove the old ones after, so a failure can never leave the quote empty.
        const { error: insErr } = await supabase.from('quotation_items').insert(clean.map((it: any) => toRow(existing.id, it)))
        if (insErr) throw insErr
        const oldIds = (oldItems || []).map((r: any) => r.id)
        if (oldIds.length) await supabase.from('quotation_items').delete().in('id', oldIds)
        return NextResponse.json({ success: true, ref, updated: true })
      }
    }

    const ref = makeRef('PA')

    // 1. Save the main Quotation (with the chosen currency and locked FX rate)
    const { data: quotation, error: quoteError } = await supabase
      .from('quotations')
      .insert({
        booking_ref: ref,
        enquiry_id: body.enquiry_id,
        travel_start: body.travel_start,
        travel_end: body.travel_end || null,
        subtotal: body.subtotal,
        vat: body.vat,
        total: body.total,
        currency: body.currency,
        exchange_rate: body.exchange_rate,
        status: 'draft',
        quote_status: 'Draft'
      })
      .select()
      .single()

    if (quoteError) throw quoteError

    // 2. Save the Line Items
    const { error: itemsError } = await supabase
      .from('quotation_items')
      .insert(clean.map((it: any) => toRow(quotation.id, it)))

    if (itemsError) throw itemsError

    return NextResponse.json({ success: true, ref })
  } catch (error) {
    console.error('QUOTE SAVE ERROR:', error)
    return NextResponse.json({ error: errMsg(error) }, { status: 500 })
  }
}