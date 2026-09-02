import { cn } from '@/lib/utils'

/**
 * Abstract line-art marks for the shape of a movement — not literal figures.
 *
 * Generated sequence items are free text ("Warrior II, hold 5 breaths"), so
 * rather than an icon per pose we classify each line into a movement family
 * and draw one mark per family. Unknown text falls back to a neutral mark,
 * so the column always reads as a deliberate system.
 */
export type PoseCategory =
  | 'breath'
  | 'rest'
  | 'flow'
  | 'inversion'
  | 'balance'
  | 'twist'
  | 'backbend'
  | 'fold'
  | 'seated'
  | 'supine'
  | 'standing'
  | 'neutral'

// Order is priority order: the first family whose keywords match wins, so
// more specific families ("Warrior III" is a balance, "Supine twist" is a
// twist) sit above broader ones ("Warrior" is standing).
//
// `breath` sits near the bottom and matches only named breathing practices.
// Matching a bare "breath" would swallow almost the entire sequence, since
// nearly every instruction ends in "5 breaths".
const KEYWORDS: [PoseCategory, string[]][] = [
  // 'rest in'/'resting', never a bare 'rest' — that substring also matches
  // "restorative", which would mask the actual shape of a restorative pose.
  ['rest', ['savasana', 'shavasana', 'corpse', "child's pose", 'childs pose', 'balasana', 'rest in', 'resting', 'stillness']],
  ['inversion', ['down dog', 'downward', 'adho mukha', 'headstand', 'shoulderstand', 'handstand', 'inversion', 'sirsasana', 'sarvangasana', 'legs up', 'halasana', 'plow']],
  ['balance', ['tree pose', 'vrksasana', 'eagle', 'garudasana', 'half moon', 'ardha chandrasana', 'dancer', 'natarajasana', 'balance', 'crow', 'bakasana', 'warrior iii', 'warrior 3', 'airplane']],
  ['twist', ['twist', 'revolved', 'parivrtta', 'marichyasana', 'bharadvaja']],
  ['backbend', ['cobra', 'bhujangasana', 'upward dog', 'urdhva', 'camel', 'ustrasana', 'bridge', 'setu', 'wheel', 'locust', 'salabhasana', 'backbend', 'sphinx', 'bow pose', 'dhanurasana']],
  ['fold', ['forward fold', 'uttanasana', 'paschimottanasana', 'fold', 'split', 'ragdoll', 'rag doll', 'head to knee', 'janu sirsasana', 'wide-legged', 'prasarita']],
  ['flow', ['sun salutation', 'surya', 'vinyasa', 'flow', 'cat-cow', 'cat cow', 'marjaryasana', 'bitilasana', 'transition', 'rounds', 'chaturanga']],
  ['seated', ['seated', 'sukhasana', 'easy pose', 'staff pose', 'dandasana', 'butterfly', 'baddha konasana', 'hero pose', 'virasana', 'lotus', 'padmasana', 'cross-legged', 'cross legged']],
  ['supine', ['supine', 'reclined', 'reclining', 'supta', 'happy baby', 'ananda balasana', 'knees to chest', 'apanasana']],
  ['standing', ['warrior', 'virabhadrasana', 'mountain', 'tadasana', 'chair pose', 'utkatasana', 'triangle', 'trikonasana', 'lunge', 'crescent', 'anjaneyasana', 'side angle', 'standing', 'goddess', 'pyramid', 'parsvottanasana', 'plank']],
  ['breath', ['pranayama', 'ujjayi', 'nadi shodhana', 'kapalabhati', 'bhramari', 'breathwork', 'breath work', 'breathing exercise', 'box breathing']],
]

export function poseCategory(text: string): PoseCategory {
  const haystack = text.toLowerCase()
  for (const [category, keywords] of KEYWORDS) {
    if (keywords.some((keyword) => haystack.includes(keyword))) return category
  }
  return 'neutral'
}

// Every mark is drawn on the same 24-unit grid at the same stroke weight so
// the column reads as one hand.
const GLYPHS: Record<PoseCategory, React.ReactNode> = {
  // Expanding rings — the breath opening outward.
  breath: (
    <>
      <circle cx="12" cy="12" r="3" />
      <circle cx="12" cy="12" r="6.5" />
      <circle cx="12" cy="12" r="10" />
    </>
  ),
  // Stacked horizontals — the body laid down and level.
  rest: (
    <>
      <path d="M8 8h8" />
      <path d="M5 13h14" />
      <path d="M3 18h18" />
    </>
  ),
  // One continuous stroke carrying through — movement linking shapes.
  flow: (
    <>
      <path d="M2.5 16.5C7 16.5 7 7.5 12 7.5s5 9 9.5 9" />
      <path d="M2.5 20C7 20 7 11 12 11s5 9 9.5 9" opacity="0.4" />
    </>
  ),
  // Apex up, base wide — the inverted V of weight over the hands.
  inversion: (
    <>
      <path d="M3 20 12 4l9 16" />
      <path d="M8 20h8" opacity="0.45" />
    </>
  ),
  // Mass gathered over a single point of contact.
  balance: (
    <>
      <circle cx="12" cy="8.5" r="5" />
      <path d="M12 13.5V20" />
      <path d="M7 20h10" />
    </>
  ),
  // Two rings counter-rotated against each other.
  twist: (
    <>
      <ellipse cx="12" cy="12" rx="9.5" ry="4" transform="rotate(28 12 12)" />
      <ellipse cx="12" cy="12" rx="9.5" ry="4" transform="rotate(-28 12 12)" />
    </>
  ),
  // Nested arcs opening upward — the front body lengthening.
  backbend: (
    <>
      <path d="M3 19c0-8 18-8 18 0" />
      <path d="M7 19c0-4.5 10-4.5 10 0" opacity="0.55" />
    </>
  ),
  // Nested arcs closing downward — the fold over the legs.
  fold: (
    <>
      <path d="M3 6c0 9 18 9 18 0" />
      <path d="M7 6c0 5 10 5 10 0" opacity="0.55" />
    </>
  ),
  // An upright dome rooted on a base line.
  seated: (
    <>
      <path d="M4 19h16" />
      <path d="M7 19c0-9 10-9 10 0" />
    </>
  ),
  // Level ground with the knees drawn in.
  supine: (
    <>
      <path d="M3 18h18" />
      <path d="M8 18c0-5 8-5 8 0" opacity="0.55" />
    </>
  ),
  // A standing column over a grounded base.
  standing: (
    <>
      <ellipse cx="12" cy="11.5" rx="4.5" ry="8" />
      <path d="M12 3.5v17" />
      <path d="M5 20.5h14" />
    </>
  ),
  neutral: <circle cx="12" cy="12" r="7.5" />,
}

export function PoseGlyph({
  text,
  category,
  className,
}: {
  text?: string
  /** Pick a mark directly, for decorative use where there is no pose text. */
  category?: PoseCategory
  className?: string
}) {
  const resolved = category ?? (text ? poseCategory(text) : 'neutral')

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn('h-5 w-5 shrink-0', className)}
    >
      {GLYPHS[resolved]}
    </svg>
  )
}
