import { z } from 'zod'

export const sequenceInputSchema = z.object({
  durationMinutes: z.number().int().min(15).max(120),
  studentLevel: z.enum(['beginner', 'intermediate', 'advanced']),
  peakPose: z.string().trim().min(1).max(200),
  theme: z.string().trim().max(500).optional(),
  teachingStyle: z.enum(['vinyasa', 'hatha', 'yin', 'restorative', 'power']),
  additionalInstructions: z.string().trim().max(1000).optional(),
})
export type SequenceInput = z.infer<typeof sequenceInputSchema>

export const generatedSequenceSchema = z.object({
  warmup: z.array(z.string().min(1).max(500)).min(1).max(50),
  peakPosePrep: z.array(z.string().min(1).max(500)).min(1).max(50),
  mainSequence: z.array(z.string().min(1).max(500)).min(1).max(50),
  cooldown: z.array(z.string().min(1).max(500)).min(1).max(50),
  savasana: z.string().min(1).max(500),
  notes: z.string().max(2000).optional(),
})
export type GeneratedSequence = z.infer<typeof generatedSequenceSchema>
