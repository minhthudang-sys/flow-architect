import type { GeneratedSequence } from '@/lib/schemas/sequence'
import { PoseGlyph } from '@/components/pose-glyph'

/**
 * The sequence reads as one continuous arc rather than four separate lists:
 * a single hairline runs the full height, and each stage is a tick on it.
 */
export function SequenceDisplay({ sequence }: { sequence: GeneratedSequence }) {
  const stages = [
    { title: 'Warm-up', items: sequence.warmup },
    { title: 'Peak pose prep', items: sequence.peakPosePrep },
    { title: 'Main sequence', items: sequence.mainSequence },
    { title: 'Cooldown', items: sequence.cooldown },
    { title: 'Savasana', items: [sequence.savasana] },
  ]

  return (
    <div>
      <div className="relative">
        {/* the arc itself */}
        <div
          aria-hidden="true"
          className="absolute bottom-3 left-0 top-2 w-px bg-border"
        />
        {stages.map((stage) => (
          <section key={stage.title} className="relative pb-10 pl-8 last:pb-0">
            <span
              aria-hidden="true"
              className="absolute left-0 top-[0.3rem] h-1.5 w-1.5 -translate-x-[0.1875rem] rounded-full bg-primary ring-4 ring-background"
            />
            {/* foreground, not muted: these are the sequence's primary
                structure for a teacher scanning it mid-class */}
            <h3 className="eyebrow text-foreground">{stage.title}</h3>
            <ul className="mt-4 flex flex-col gap-3">
              {stage.items.map((item, i) => (
                <li key={i} className="flex items-start gap-3.5">
                  <PoseGlyph
                    text={item}
                    className="mt-0.5 text-muted-foreground"
                  />
                  <span className="text-[0.9375rem] leading-relaxed">
                    {item}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      {sequence.notes && (
        <aside className="mt-10 border-t pt-6">
          <h3 className="eyebrow">Notes</h3>
          <p className="mt-3 max-w-prose text-[0.9375rem] leading-relaxed text-muted-foreground">
            {sequence.notes}
          </p>
        </aside>
      )}
    </div>
  )
}
