import Link from 'next/link'
import { Button } from '@/components/ui/button'

export default function DashboardPage() {
  return (
    <div className="mx-auto max-w-2xl p-8 flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Flow Architect</h1>
      <div className="flex gap-3">
        <Button asChild>
          <Link href="/dashboard/create">Create Sequence</Link>
        </Button>
        <Button variant="outline" asChild>
          <Link href="/dashboard/sequences">My Sequences</Link>
        </Button>
      </div>
    </div>
  )
}
