import 'server-only'
import { generatedSequenceSchema, type GeneratedSequence, type SequenceInput } from '@/lib/schemas/sequence'

const SYSTEM_PROMPT = `You are an expert yoga teacher and sequencing coach. Given class parameters, design a complete, structured yoga class.

Return ONLY a JSON object with this exact shape, no markdown fences, no commentary:
{
  "warmup": string[],
  "peakPosePrep": string[],
  "mainSequence": string[],
  "cooldown": string[],
  "savasana": string,
  "notes": string
}

Each array item is one instruction a teacher could read aloud (pose name plus a brief cue). Pace the whole sequence to fit the requested class duration and teaching style. Build logically toward the peak pose, then safely back down through the cooldown into savasana.`

function buildUserPrompt(input: SequenceInput): string {
  return `Duration: ${input.durationMinutes} minutes
Student level: ${input.studentLevel}
Peak pose: ${input.peakPose}
Teaching style: ${input.teachingStyle}
Theme: ${input.theme ?? 'none specified'}
Additional instructions: ${input.additionalInstructions ?? 'none'}`
}

const TEST_SEQUENCE: GeneratedSequence = {
  warmup: ["Child's pose, 5 breaths", 'Cat-cow, 8 rounds'],
  peakPosePrep: ['Low lunge, 5 breaths each side', 'Half split, 5 breaths each side'],
  mainSequence: ['Peak pose, 5 breaths', 'Counter pose, 5 breaths'],
  cooldown: ['Seated forward fold, 8 breaths', 'Supine twist, 5 breaths each side'],
  savasana: 'Rest in savasana for 5 minutes.',
  notes: 'Deterministic test-mode sequence — not from a real model call.',
}

export async function generateSequence(
  input: SequenceInput
): Promise<{ sequence: GeneratedSequence; model: string }> {
  if (process.env.OPENROUTER_TEST_MODE === '1') {
    return { sequence: TEST_SEQUENCE, model: 'test-mode' }
  }

  const apiKey = process.env.OPENROUTER_API_KEY
  if (!apiKey) throw new Error('OPENROUTER_API_KEY is not set')

  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'anthropic/claude-sonnet-4.5',
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: buildUserPrompt(input) },
      ],
    }),
  })

  if (!response.ok) {
    const errorBody = await response.text().catch(() => '')
    throw new Error(`OpenRouter request failed: ${response.status} ${errorBody}`)
  }

  const body = await response.json()
  const content = body.choices?.[0]?.message?.content
  const model: string = body.model ?? 'unknown'

  if (typeof content !== 'string' || !content) {
    throw new Error('OpenRouter returned no content')
  }

  let raw: unknown
  try {
    raw = JSON.parse(stripMarkdownFences(content))
  } catch {
    throw new Error('OpenRouter response was not valid JSON')
  }

  const parsed = generatedSequenceSchema.safeParse(raw)
  if (!parsed.success) throw new Error('OpenRouter response failed schema validation')

  return { sequence: parsed.data, model }
}

// Anthropic models routed through OpenRouter (confirmed here via Amazon
// Bedrock) do not reliably honor response_format: { type: 'json_object' }
// or an explicit "no markdown fences" prompt instruction — they still
// sometimes wrap the JSON in a ```json ... ``` code fence. Strip one if
// present; otherwise return the text unchanged.
function stripMarkdownFences(text: string): string {
  const trimmed = text.trim()
  const match = trimmed.match(/^```(?:json)?\s*\n?([\s\S]*?)\n?```/)
  return match ? match[1] : trimmed
}
