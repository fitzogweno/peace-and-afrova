export type NavItem = { href: string; label: string; i18nKey?: string }

// One list for every page, so the header never differs from page to page.
export const NAV_ITEMS: NavItem[] = [
  { href: '/destinations', label: 'Destinations' },
  { href: '/experiences', label: 'Experiences', i18nKey: 'nav.experiences' },
  { href: '/journeys', label: 'Journeys' },
  { href: '/bespoke', label: 'Bespoke Travel', i18nKey: 'nav.bespoke' },
  { href: '/about', label: 'About', i18nKey: 'nav.about' },
  { href: '/contact', label: 'Contact', i18nKey: 'nav.contact' },
  { href: '/partners', label: 'Travel Trade' },
]

export const isActive = (pathname: string, href: string) => pathname === href || pathname.startsWith(href + '/')

// Utility screens (admin, drivers, supplier offers, partner dashboard) do not show the marketing banner, footer or chat button.
export const isUtilityPath = (pathname: string) =>
  ['/admin', '/driver', '/offer', '/partners/dashboard'].some((base) => pathname === base || pathname.startsWith(base + '/'))
