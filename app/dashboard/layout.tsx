import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { LogoutButton } from '@/components/logout-button'
import { SiteHeader } from '@/components/site-header'

export const instant = false

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const { data, error } = await supabase.auth.getClaims()

  if (error || !data?.claims) {
    redirect('/auth/login')
  }

  return (
    <div className="min-h-svh">
      <SiteHeader>
        <LogoutButton />
      </SiteHeader>
      {/* single shared content column — pages no longer wrap themselves */}
      <main className="mx-auto w-full max-w-3xl px-6 py-14 md:px-8">
        {children}
      </main>
    </div>
  )
}
