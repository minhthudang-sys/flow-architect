import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { getSequence } from '@/data/sequences'
import { SequenceDisplay } from '@/components/sequence-display'
import { Badge } from '@/components/ui/badge'

const idSchema = z.string().uuid()

export default async function SequencePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const parsedId = idSchema.safeParse(id)
  if (!parsedId.success) notFound() // malformed id — explicit check rather than relying on the DB query to reject it

  const supabase = await createClient()
  const { data: claims, error } = await supabase.auth.getClaims()
  if (error || !claims) redirect('/auth/login')

  const sequence = await getSequence(claims.claims.sub as string, parsedId.data)
  if (!sequence) notFound() // also the non-owner case — RLS returns no row either way

  return (
    <div>
      <Link
        href="/dashboard/sequences"
        className="eyebrow inline-flex items-center gap-2 transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-3 w-3" aria-hidden="true" />
        Sequences
      </Link>

      <header className="mt-6 border-b pb-8">
        <h1 className="font-serif text-4xl italic leading-[1.15] tracking-tight">
          {sequence.peakPose}
        </h1>
        {sequence.theme && (
          <p className="mt-4 max-w-prose leading-relaxed text-muted-foreground">
            {sequence.theme}
          </p>
        )}
        <div className="mt-6 flex flex-wrap gap-2">
          <Badge variant="outline">{sequence.durationMinutes} min</Badge>
          <Badge variant="outline">{sequence.studentLevel}</Badge>
          <Badge variant="outline">{sequence.teachingStyle}</Badge>
        </div>
      </header>

      <div className="mt-12">
        <SequenceDisplay sequence={sequence.generatedSequence} />
      </div>
    </div>
  )
}
