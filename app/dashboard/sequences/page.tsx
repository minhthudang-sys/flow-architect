import Link from 'next/link'
import { redirect } from 'next/navigation'

import { createClient } from '@/lib/supabase/server'
import { listSequences } from '@/data/sequences'
import { Button } from '@/components/ui/button'
import { PoseGlyph } from '@/components/pose-glyph'
import { SequenceList } from '@/components/sequence-list'

export default async function SequencesPage() {
  const supabase = await createClient()
  const { data: claims, error } = await supabase.auth.getClaims()
  if (error || !claims) redirect('/auth/login')

  const sequences = await listSequences(claims.claims.sub as string)

  return (
    <div>
      <header className="mb-12 max-w-xl">
        <p className="eyebrow">Library</p>
        <h1 className="mt-5 font-serif text-4xl italic leading-[1.15] tracking-tight">
          Your sequences
        </h1>
      </header>

      {sequences.length === 0 ? (
        <div className="border-t py-16">
          <div className="flex items-center gap-4">
            <PoseGlyph text="breath" className="h-6 w-6 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              Nothing saved yet.
            </p>
          </div>
          <Button className="mt-8" asChild>
            <Link href="/dashboard/create">Create your first sequence</Link>
          </Button>
        </div>
      ) : (
        <SequenceList sequences={sequences} />
      )}
    </div>
  )
}
