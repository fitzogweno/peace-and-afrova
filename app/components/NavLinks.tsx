"use client"

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useApp } from '../context/AppContext'
import GlobalPreferences from './GlobalPreferences'
import { NAV_ITEMS, isActive } from './nav-items'

// Desktop navigation (from 1024px up). Below that, MobileMenu takes over.
export default function NavLinks({ withPreferences = false }: { withPreferences?: boolean }) {
  const pathname = usePathname()
  const { t } = useApp()

  return (
    <div className="hidden lg:flex items-center gap-8 text-white text-xs tracking-[0.2em] uppercase font-light">
      {NAV_ITEMS.map((item) => {
        const active = isActive(pathname, item.href)
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={active ? 'text-[#C9A961]' : 'hover:text-[#C9A961] transition-colors'}
          >
            {item.i18nKey ? t(item.i18nKey) : item.label}
          </Link>
        )
      })}
      {withPreferences && (
        <div className="border-l border-white/30 pl-8">
          <GlobalPreferences />
        </div>
      )}
    </div>
  )
}
