"use client"

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Menu, X } from 'lucide-react'
import { useApp } from '../context/AppContext'
import GlobalPreferences from './GlobalPreferences'
import { NAV_ITEMS, isActive } from './nav-items'
import { whatsappLink } from '../../lib/features'

// Full-screen menu for phones and tablets (below 1024px). Closes on Escape, on navigation and on tap of a link.
export default function MobileMenu() {
  const [open, setOpen] = useState(false)
  const [mounted, setMounted] = useState(false)
  const pathname = usePathname()
  const { t } = useApp()
  const openBtn = useRef<HTMLButtonElement>(null)
  const closeBtn = useRef<HTMLButtonElement>(null)

  useEffect(() => setMounted(true), [])
  useEffect(() => setOpen(false), [pathname])

  useEffect(() => {
    if (!open) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeBtn.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    const trigger = openBtn.current
    return () => {
      document.body.style.overflow = previous
      window.removeEventListener('keydown', onKey)
      trigger?.focus()
    }
  }, [open])

  return (
    <div className="lg:hidden">
      <button
        ref={openBtn}
        type="button"
        aria-label="Open menu"
        aria-expanded={open}
        aria-controls="mobile-menu"
        onClick={() => setOpen(true)}
        className="text-white p-2 -mr-2"
      >
        <Menu size={28} />
      </button>

      {mounted && open && createPortal(
        <div id="mobile-menu" role="dialog" aria-modal="true" aria-label="Main menu"
             className="fixed inset-0 z-[100] bg-[#1B4D3E] text-white flex flex-col px-8 py-6 overflow-y-auto font-sans">
          <div className="flex justify-between items-center mb-10">
            <div>
              <div className="text-xs tracking-[0.3em] uppercase opacity-90 font-light">Peace and Afrova</div>
              <div className="text-xl font-serif tracking-wide">Group Company Ltd</div>
            </div>
            <button ref={closeBtn} type="button" aria-label="Close menu" onClick={() => setOpen(false)} className="p-2 -mr-2">
              <X size={28} />
            </button>
          </div>

          <nav className="flex flex-col gap-1">
            <Link href="/" onClick={() => setOpen(false)} className="font-serif text-3xl py-3 border-b border-white/10 hover:text-[#C9A961] transition-colors">Home</Link>
            {NAV_ITEMS.map((item) => {
              const active = isActive(pathname, item.href)
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  aria-current={active ? 'page' : undefined}
                  className={`font-serif text-3xl py-3 border-b border-white/10 transition-colors ${active ? 'text-[#C9A961]' : 'hover:text-[#C9A961]'}`}
                >
                  {item.i18nKey ? t(item.i18nKey) : item.label}
                </Link>
              )
            })}
          </nav>

          <div className="mt-8 flex items-center gap-4">
            <GlobalPreferences />
          </div>

          <div className="mt-auto pt-10">
            <a
              href={whatsappLink('Hello Peace and Afrova, I would like some help.')}
              target="_blank" rel="noopener noreferrer"
              className="block text-center bg-[#C9A961] text-[#1B4D3E] px-6 py-4 text-xs tracking-widest uppercase font-bold"
            >
              Chat on WhatsApp
            </a>
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}
