import Link from 'next/link'
import { redirect } from 'next/navigation'

import { createClient } from '@/lib/supabase/server'
import { listSequences } from '@/data/sequences'
import { Button } from '@/components/ui/button'
import { PoseGlyph } from '@/components/pose-glyph'
import { SequenceList } from '@/components/sequence-list'

// This page now reads the session and the user's sequences, so it blocks on
// the server — same opt-out the dashboard layout already uses.
export const instant = false

export default async function DashboardPage() {
  const supabase = await createClient()
  const { data: claims, error } = await supabase.auth.getClaims()
  if (error || !claims) redirect('/auth/login')

  const sequences = await listSequences(claims.claims.sub as string)
  const recent = sequences.slice(0, 5)

  return (
    <div>
      <header className="max-w-xl">
        <p className="eyebrow">Flow Architect</p>
        <h1 className="mt-5 font-serif text-4xl italic leading-[1.15] tracking-tight md:text-5xl">
          Build a class with intention.
        </h1>
        <p className="mt-5 leading-relaxed text-muted-foreground">
          Describe the practice you have in mind. Flow Architect drafts the
          sequence; you refine it and keep what works.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Button asChild>
            <Link href="/dashboard/create">Create a sequence</Link>
          </Button>
          {sequences.length > 0 && (
            <Button variant="outline" asChild>
              <Link href="/dashboard/sequences">All sequences</Link>
            </Button>
          )}
        </div>
      </header>

      <section className="mt-20">
        <div className="mb-5 flex items-baseline justify-between gap-4">
          <h2 className="eyebrow">Recent</h2>
          {sequences.length > recent.length && (
            <Link
              href="/dashboard/sequences"
              className="text-sm text-muted-foreground transition-colors hover:text-foreground"
            >
              View all {sequences.length}
            </Link>
          )}
        </div>

        {recent.length === 0 ? (
          <div className="flex items-center gap-4 border-t py-10">
            <PoseGlyph text="breath" className="h-6 w-6 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              Nothing yet. Your first sequence will rest here.
            </p>
          </div>
        ) : (
          <SequenceList sequences={recent} />
        )}
      </section>
    </div>
  )
}
