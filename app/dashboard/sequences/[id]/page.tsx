import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getSequence } from '@/data/sequences'
import { SequenceDisplay } from '@/components/sequence-display'

export default async function SequencePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: claims, error } = await supabase.auth.getClaims()
  if (error || !claims) redirect('/auth/login')

  const sequence = await getSequence(claims.claims.sub as string, id)
  if (!sequence) notFound() // also the non-owner case — RLS returns no row either way

  return (
    <div className="mx-auto max-w-2xl p-8">
      <h1 className="text-2xl font-semibold mb-6">{sequence.peakPose}</h1>
      <SequenceDisplay sequence={sequence.generatedSequence} />
    </div>
  )
}
