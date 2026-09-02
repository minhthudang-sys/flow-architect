import Link from 'next/link'

import type { SequenceRow } from '@/data/sequences'

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

/**
 * Rows separated by hairlines and alignment — no cards, no elevation.
 * Metadata stays a quiet text line here; the chips are saved for the
 * detail page where they have room to be a focal element.
 */
export function SequenceList({ sequences }: { sequences: SequenceRow[] }) {
  return (
    <ul>
      {sequences.map((sequence) => (
        <li key={sequence.id} className="border-t last:border-b">
          <Link
            href={`/dashboard/sequences/${sequence.id}`}
            className="group -mx-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 rounded-md px-3 py-5 transition-colors hover:bg-accent/50"
          >
            <span className="font-serif text-xl leading-tight tracking-tight transition-colors group-hover:text-primary">
              {sequence.peakPose}
            </span>
            <span className="eyebrow ml-auto shrink-0">
              {formatDate(sequence.createdAt)}
            </span>
            <span className="w-full text-sm text-muted-foreground">
              {sequence.durationMinutes} min &middot; {sequence.studentLevel}{' '}
              &middot; {sequence.teachingStyle}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
