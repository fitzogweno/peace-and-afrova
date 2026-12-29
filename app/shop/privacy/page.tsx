import type { Metadata } from 'next'
import { BUSINESS } from '../../../lib/features'
import ShopHeader from '../ShopHeader'

export const metadata: Metadata = { title: 'Privacy Policy', description: 'How we use and protect your personal data.' }

const H = ({ children }: { children: React.ReactNode }) => <h2 className="font-serif text-2xl text-[#4B2A48] mt-10 mb-3">{children}</h2>

export default function ShopPrivacy() {
  return (
    <main className="bg-[#F5F0E6] text-[#1A1A1A] font-sans min-h-screen">
      <ShopHeader />
      <div className="max-w-3xl mx-auto px-6 py-20 text-sm text-[#4A4A4A] font-light leading-relaxed">
        <h1 className="font-serif text-4xl text-[#4B2A48] mb-6">Privacy Policy</h1>
        <p>{BUSINESS.legalName} (we) respects your privacy. This policy explains what personal data we collect when you contact us or buy from us, and what we do with it.</p>

        <H>What we collect</H>
        <p>Your name, phone number and email address, your delivery address, the details of your order, and any photos or messages you send us (for example a picture of a hairstyle). We do not store card numbers: card payments, when offered, are handled by a licensed payment provider.</p>

        <H>Why we use it</H>
        <p>To answer your questions, recommend products, take and deliver your order, take payment, keep the records that tax and company law require, and improve our range. We do not sell your data.</p>

        <H>Who we share it with</H>
        <p>Only with those who help us serve you: couriers (name, phone and address, to deliver), payment providers, our bank, and our accountant. We share what they need and no more. We may also disclose data where the law requires it.</p>

        <H>How long we keep it</H>
        <p>We keep order and payment records for as long as the law requires. Other messages and photos are deleted when they are no longer needed for your request.</p>

        <H>Your rights</H>
        <p>You may ask us to show you the personal data we hold about you, correct it, or delete it where the law allows. You may also object to marketing messages at any time. Write to {BUSINESS.email}. If you are not satisfied with our reply, you may complain to the data protection authority in Mauritius.</p>

        <H>Security</H>
        <p>We limit who can see your data, keep it on secure systems, and take care when sharing it with others.</p>

        <H>Contact</H>
        <p>{BUSINESS.legalName}, {BUSINESS.address}. Email: {BUSINESS.email}.</p>
      </div>
    </main>
  )
}
