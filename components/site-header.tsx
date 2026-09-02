'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

import { cn } from '@/lib/utils'

const LINKS = [
  { href: '/dashboard', label: 'Overview', exact: true },
  { href: '/dashboard/create', label: 'Create' },
  { href: '/dashboard/sequences', label: 'Sequences' },
]

/**
 * A top bar rather than a sidebar — there are three destinations, and chrome
 * should stay out of the way. Active state is a hairline rule, not a pill.
 */
export function SiteHeader({ children }: { children?: React.ReactNode }) {
  const pathname = usePathname()

  return (
    <header className="sticky top-0 z-20 border-b bg-background">
      <div className="mx-auto flex h-16 w-full max-w-3xl items-center gap-8 px-6 md:px-8">
        <Link
          href="/dashboard"
          className="font-serif text-lg italic leading-none tracking-tight"
        >
          Flow Architect
        </Link>
        <nav className="flex items-center gap-6">
          {LINKS.map((link) => {
            const active = link.exact
              ? pathname === link.href
              : pathname.startsWith(link.href)
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'border-b py-1 text-sm transition-colors',
                  active
                    ? 'border-primary text-foreground'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                {link.label}
              </Link>
            )
          })}
        </nav>
        <div className="ml-auto">{children}</div>
      </div>
    </header>
  )
}
