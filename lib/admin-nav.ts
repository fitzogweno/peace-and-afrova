// One source of truth for admin navigation. Related screens are grouped under ONE entry with tabs, so the sidebar
// stays short and nothing is listed twice. Every route here must be unique (checked by a unit test).

export type NavTab = { label: string; href: string }
export type NavItem = {
  key: string; label: string; href: string; group: 'Operate' | 'Money' | 'Network' | 'Manage'
  icon: 'gauge' | 'route' | 'calendar' | 'dispatch' | 'inbox' | 'money' | 'partners' | 'rates' | 'reviews' | 'careers'
  tabs?: NavTab[]       // sibling screens shown as tabs inside this entry
  also?: string[]       // other routes that belong to this entry without being a tab (for the highlight)
  shortcut: string      // press "g" then this key
  blurb: string
}

export const NAV: NavItem[] = [
  { key: 'mission', label: 'Mission control', href: '/admin', group: 'Operate', icon: 'gauge', shortcut: 'd', blurb: 'Today at a glance: arrivals, alerts and what needs you' },
  { key: 'trips', label: 'Trips', href: '/admin/journeys', group: 'Operate', icon: 'route', also: ['/admin/quote'], shortcut: 't', blurb: 'Every enquiry from first contact to closed' },
  { key: 'bookings', label: 'Bookings', href: '/admin/bookings', group: 'Operate', icon: 'calendar', shortcut: 'b', blurb: 'Confirmed bookings: suppliers, flights, portal invites',
    tabs: [{ label: 'Operations desk', href: '/admin/bookings' }, { label: 'Branding approvals', href: '/admin/branding' }] },
  { key: 'dispatch', label: 'Dispatch', href: '/admin/dispatch', group: 'Operate', icon: 'dispatch', shortcut: 'x', blurb: 'Live pickups and automatic driver offers',
    tabs: [{ label: 'Live board', href: '/admin/dispatch' }, { label: 'Auto-dispatch', href: '/admin/auto-dispatch' }] },
  { key: 'requests', label: 'Requests', href: '/admin/requests', group: 'Operate', icon: 'inbox', shortcut: 'i', blurb: 'Concierge, upsell and partner service requests' },
  { key: 'money', label: 'Money', href: '/admin/payments', group: 'Money', icon: 'money', shortcut: 'm', blurb: 'Guest payments to confirm, cash and profit',
    tabs: [{ label: 'Payments', href: '/admin/payments' }, { label: 'Finance', href: '/admin/finance' }] },
  { key: 'partners', label: 'Partners', href: '/admin/partners', group: 'Network', icon: 'partners', shortcut: 'p', blurb: 'Partner directory, applications and supplier scorecard',
    tabs: [{ label: 'Directory and applications', href: '/admin/partners' }, { label: 'Supplier scorecard', href: '/admin/suppliers' }] },
  { key: 'rates', label: 'Rate catalog', href: '/admin/rates', group: 'Manage', icon: 'rates', shortcut: 'r', blurb: 'Services and prices used by the quote builder' },
  { key: 'reviews', label: 'Reviews', href: '/admin/reviews', group: 'Manage', icon: 'reviews', shortcut: 'v', blurb: 'Approve guest reviews for the site' },
  { key: 'offers', label: 'Offers', href: '/admin/offers', group: 'Manage', icon: 'inbox', shortcut: 'o', blurb: 'Email offers to guests who opted in' },
  { key: 'careers', label: 'Careers', href: '/admin/careers', group: 'Manage', icon: 'careers', shortcut: 'c', blurb: 'Job applications and CVs' },
]
export const ACCOUNT_HREF = '/admin/account'
export const GROUPS: NavItem['group'][] = ['Operate', 'Money', 'Network', 'Manage']

export const routesOf = (n: NavItem): string[] => [...new Set([n.href, ...(n.tabs || []).map((t) => t.href), ...(n.also || [])])]
export const allRoutes = (): string[] => NAV.flatMap(routesOf).concat(ACCOUNT_HREF)

/** The entry a path belongs to (for the highlight, the tab strip and the breadcrumb). */
export function navFor(pathname: string): NavItem | null {
  const hit = (base: string) => pathname === base || pathname.startsWith(base + '/')
  let best: { item: NavItem; len: number } | null = null
  for (const n of NAV) {
    for (const base of [n.href, ...(n.tabs || []).map((t) => t.href), ...(n.also || [])]) {
      if (base === '/admin' ? pathname === '/admin' : hit(base)) if (!best || base.length > best.len) best = { item: n, len: base.length }
    }
  }
  return best ? best.item : null
}
