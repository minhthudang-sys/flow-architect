import type { GeneratedSequence } from '@/lib/schemas/sequence'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

function Section({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <h3 className="font-medium">{title}</h3>
      <ul className="list-disc pl-5 text-sm">
        {items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    </div>
  )
}

export function SequenceDisplay({ sequence }: { sequence: GeneratedSequence }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Your sequence</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <Section title="Warm-up" items={sequence.warmup} />
        <Section title="Peak pose prep" items={sequence.peakPosePrep} />
        <Section title="Main sequence" items={sequence.mainSequence} />
        <Section title="Cooldown" items={sequence.cooldown} />
        <div>
          <h3 className="font-medium">Savasana</h3>
          <p className="text-sm">{sequence.savasana}</p>
        </div>
        {sequence.notes && (
          <div>
            <h3 className="font-medium">Notes</h3>
            <p className="text-sm">{sequence.notes}</p>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
