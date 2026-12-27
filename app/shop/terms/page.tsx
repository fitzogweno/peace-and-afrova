import type { Metadata } from 'next'
import { BUSINESS } from '../../../lib/features'
import ShopHeader from '../ShopHeader'

export const metadata: Metadata = { title: 'Terms of Sale', description: 'Terms of sale, delivery, returns and company details.' }

const H = ({ children }: { children: React.ReactNode }) => <h2 className="font-serif text-2xl text-[#1B4D3E] mt-10 mb-3">{children}</h2>

export default function ShopTerms() {
  return (
    <main className="bg-[#F5F0E6] text-[#1A1A1A] font-sans min-h-screen">
      <ShopHeader />
      <div className="max-w-3xl mx-auto px-6 py-20 text-sm text-[#4A4A4A] font-light leading-relaxed">
        <h1 className="font-serif text-4xl text-[#1B4D3E] mb-6">Terms of Sale and Legal Notice</h1>
        <p>These terms apply to purchases of hair products, perfumery and cosmetic articles from {BUSINESS.legalName} (Business Registration Number {BUSINESS.brn}), {BUSINESS.address}.</p>

        <H>Orders and prices</H>
        <p>Prices are in Mauritian rupees and include any taxes that apply. We confirm the full price, including delivery, before you pay. An order is accepted when we confirm it and receive your payment. Stock is limited, and we will tell you promptly if an item is unavailable.</p>

        <H>Payment</H>
        <p>We confirm the payment method with you when we confirm your order. We do not accept cash on delivery unless we agree it with you in writing.</p>

        <H>Delivery</H>
        <p>We deliver in Mauritius by courier. We give an estimated delivery time with your order confirmation. Delivery times are estimates, not guarantees. Please check the order when it arrives and tell us within 24 hours if anything is damaged or wrong.</p>

        <H>Returns and refunds</H>
        <p>You may return an item within 7 days of delivery if it is unused, unopened and in its original packaging. For hygiene reasons we cannot take back opened cosmetics, opened fragrances, or wigs, hair or accessories that have been worn or used, unless they are faulty. If an item is faulty, damaged or not what you ordered, we will replace it or refund you. Refunds are made to the original payment method.</p>

        <H>Product information</H>
        <p>We describe products as accurately as we can. Colours may look slightly different on screen. Please tell us about any allergies before you buy cosmetic products, and read the label before use.</p>

        <H>Liability</H>
        <p>Nothing in these terms limits any right you have under Mauritian law. Subject to that, our liability for an order is limited to the price you paid for it.</p>

        <H>Governing law</H>
        <p>These terms are governed by the laws of Mauritius.</p>

        <H>Contact</H>
        <p>{BUSINESS.legalName}, {BUSINESS.address}. Email: {BUSINESS.email}. WhatsApp: {BUSINESS.whatsappDisplay}.</p>
      </div>
    </main>
  )
}
