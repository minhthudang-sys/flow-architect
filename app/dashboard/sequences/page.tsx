import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { listSequences } from '@/data/sequences'

export default async function SequencesPage() {
  const supabase = await createClient()
  const { data: claims, error } = await supabase.auth.getClaims()
  if (error || !claims) redirect('/auth/login')

  const sequences = await listSequences(claims.claims.sub as string)

  return (
    <div className="mx-auto max-w-2xl p-8">
      <h1 className="text-2xl font-semibold mb-6">My Sequences</h1>
      {sequences.length === 0 && <p className="text-sm text-muted-foreground">No sequences yet.</p>}
      <ul className="flex flex-col gap-2">
        {sequences.map((s) => (
          <li key={s.id}>
            <Link href={`/dashboard/sequences/${s.id}`} className="underline">
              {s.peakPose} — {s.durationMinutes} min ({new Date(s.createdAt).toLocaleDateString()})
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
