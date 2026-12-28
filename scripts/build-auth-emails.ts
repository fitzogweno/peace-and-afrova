/**
 * Builds the three sign-in emails Supabase sends, from the same layout the Resend emails use.
 * Run:  npx tsx scripts/build-auth-emails.ts
 * Then paste each file into Supabase: Authentication > Emails > Templates. {{ .ConfirmationURL }} is filled in by Supabase.
 */
import { writeFileSync, mkdirSync } from 'fs'
import { emailLayout } from '../lib/email-layout'

const URL = '{{ .ConfirmationURL }}'
mkdirSync('supabase/email-templates', { recursive: true })

const templates = {
  'magic-link': emailLayout({
    preheader: 'Your secure sign-in link. It works once and expires shortly.',
    heading: 'Sign in to your private portal',
    bodyHtml: '<p style="margin:0 0 12px 0;">Use the button below to sign in. No password is needed.</p><p style="margin:0;">For your security, this link works only once and expires shortly.</p>',
    button: { label: 'Sign in securely', url: URL },
    afterButtonHtml: 'Did you not ask for this? You can ignore this email. Nobody can sign in without this link, so please do not forward it.',
    showFallbackLink: true, showSafetyBox: true,
  }),
  'confirm-signup': emailLayout({
    preheader: 'Confirm your email address to finish creating your account.',
    heading: 'Confirm your email address',
    bodyHtml: '<p style="margin:0 0 12px 0;">Welcome to Peace and Afrova. Please confirm that this is your email address to finish creating your account.</p>',
    button: { label: 'Confirm my email', url: URL },
    afterButtonHtml: 'If you did not create an account, you can ignore this email and nothing will happen.',
    showFallbackLink: true, showSafetyBox: true,
  }),
  'reset-password': emailLayout({
    preheader: 'Use this link to choose a new password.',
    heading: 'Reset your password',
    bodyHtml: '<p style="margin:0 0 12px 0;">We received a request to reset the password for your account. Use the button below to choose a new one.</p><p style="margin:0;">This link works only once and expires shortly.</p>',
    button: { label: 'Choose a new password', url: URL },
    afterButtonHtml: 'If you did not ask for this, your password has not changed and you can ignore this email.',
    showFallbackLink: true, showSafetyBox: true,
  }),
}
for (const [name, html] of Object.entries(templates)) writeFileSync(`supabase/email-templates/${name}.html`, html)
console.log('wrote', Object.keys(templates).join(', '))
