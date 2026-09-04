'use server'

import { createClient } from '@/lib/supabase/server'
import { sequenceInputSchema, generatedSequenceSchema, type GeneratedSequence, type SequenceInput } from '@/lib/schemas/sequence'
import { generateSequence } from '@/data/openrouter'
import { saveSequence } from '@/data/sequences'
import { checkRateLimit } from '@/lib/rate-limit'

export type ActionResult<T> =
  | ({ ok: true } & T)
  | { ok: false; error: 'unauthorized' | 'invalid_input' | 'invalid_sequence' | 'generation_failed' | 'save_failed' | 'rate_limited' }

// Each generation is a real, billed OpenRouter call — cap how often one
// authenticated user can trigger it. See lib/rate-limit.ts for caveats.
const GENERATE_RATE_LIMIT = 10
const GENERATE_RATE_WINDOW_MS = 60_000

export async function generateSequenceAction(
  rawInput: unknown
): Promise<ActionResult<{ input: SequenceInput; sequence: GeneratedSequence; model: string }>> {
  const supabase = await createClient()
  const { data: claims, error: authError } = await supabase.auth.getClaims()
  if (authError || !claims) return { ok: false, error: 'unauthorized' }

  const userId = claims.claims.sub as string
  if (!checkRateLimit(`generate:${userId}`, GENERATE_RATE_LIMIT, GENERATE_RATE_WINDOW_MS)) {
    return { ok: false, error: 'rate_limited' }
  }

  const parsedInput = sequenceInputSchema.safeParse(rawInput)
  if (!parsedInput.success) {
    console.error('generateSequenceAction: invalid_input — input validation failed', parsedInput.error.flatten())
    return { ok: false, error: 'invalid_input' }
  }

  let sequence: GeneratedSequence
  let model: string
  try {
    const result = await generateSequence(parsedInput.data)
    sequence = result.sequence
    model = result.model
  } catch (err) {
    console.error('generateSequenceAction: generation_failed', err)
    return { ok: false, error: 'generation_failed' }
  }

  const parsedSequence = generatedSequenceSchema.safeParse(sequence)
  if (!parsedSequence.success) {
    console.error('generateSequenceAction: invalid_sequence — sequence validation failed', parsedSequence.error.flatten())
    return { ok: false, error: 'invalid_sequence' }
  }

  return { ok: true, input: parsedInput.data, sequence: parsedSequence.data, model }
}

export async function saveSequenceAction(
  rawInput: unknown,
  rawSequence: unknown,
  rawModel: unknown
): Promise<ActionResult<{ id: string }>> {
  const supabase = await createClient()
  const { data: claims, error: authError } = await supabase.auth.getClaims()
  if (authError || !claims?.claims) return { ok: false, error: 'unauthorized' }

  const parsedInput = sequenceInputSchema.safeParse(rawInput)
  if (!parsedInput.success) {
    console.error('saveSequenceAction: invalid_input — input validation failed', parsedInput.error.flatten())
    return { ok: false, error: 'invalid_input' }
  }

  const parsedSequence = generatedSequenceSchema.safeParse(rawSequence)
  if (!parsedSequence.success) {
    console.error('saveSequenceAction: invalid_sequence — sequence validation failed', parsedSequence.error.flatten())
    return { ok: false, error: 'invalid_sequence' }
  }

  if (typeof rawModel !== 'string' || rawModel.trim().length === 0 || rawModel.length > 200) {
    console.error('saveSequenceAction: invalid_sequence — model field invalid')
    return { ok: false, error: 'invalid_sequence' }
  }

  const userId = claims.claims.sub as string // user_id NEVER read from the client payload

  try {
    const { id } = await saveSequence(userId, parsedInput.data, parsedSequence.data, rawModel)
    return { ok: true, id }
  } catch (err) {
    console.error('saveSequenceAction: save_failed', err)
    return { ok: false, error: 'save_failed' }
  }
}
