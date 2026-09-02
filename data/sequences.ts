import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { generatedSequenceSchema, type GeneratedSequence, type SequenceInput } from '@/lib/schemas/sequence'

export type SequenceRow = SequenceInput & {
  id: string
  generatedSequence: GeneratedSequence
  model: string
  createdAt: string
}

export async function saveSequence(
  userId: string,
  input: SequenceInput,
  sequence: GeneratedSequence,
  model: string
): Promise<{ id: string }> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('sequences')
    .insert({
      user_id: userId,
      duration_minutes: input.durationMinutes,
      student_level: input.studentLevel,
      peak_pose: input.peakPose,
      theme: input.theme ?? null,
      teaching_style: input.teachingStyle,
      additional_instructions: input.additionalInstructions ?? null,
      generated_sequence: sequence,
      model,
    })
    .select('id')
    .single()

  if (error || !data) throw new Error('Failed to save sequence')
  return { id: data.id }
}

function toSequenceRow(row: Record<string, unknown>): SequenceRow | null {
  const parsed = generatedSequenceSchema.safeParse(row.generated_sequence)
  if (!parsed.success) return null

  return {
    id: row.id as string,
    durationMinutes: row.duration_minutes as number,
    studentLevel: row.student_level as SequenceInput['studentLevel'],
    peakPose: row.peak_pose as string,
    theme: (row.theme as string | null) ?? undefined,
    teachingStyle: row.teaching_style as SequenceInput['teachingStyle'],
    additionalInstructions: (row.additional_instructions as string | null) ?? undefined,
    generatedSequence: parsed.data,
    model: row.model as string,
    createdAt: row.created_at as string,
  }
}

// `userId` MUST come from a verified `supabase.auth.getClaims()`/`getUser()`
// call made by the caller (e.g. `claims.claims.sub`) — never from a route
// param, request body, or other client-supplied value. This function trusts
// its argument; it does not re-derive or re-verify identity itself.
export async function getSequence(userId: string, id: string): Promise<SequenceRow | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('sequences')
    .select('*')
    .eq('id', id)
    .eq('user_id', userId) // belt-and-suspenders on top of RLS, not a substitute for it
    .maybeSingle()

  if (error || !data) return null
  return toSequenceRow(data)
}

// Same `userId` contract as `getSequence` above — must be verified by the
// caller, never trusted from client input.
export async function listSequences(userId: string): Promise<SequenceRow[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('sequences')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })

  if (error || !data) return []
  return data.map(toSequenceRow).filter((row): row is SequenceRow => row !== null)
}
