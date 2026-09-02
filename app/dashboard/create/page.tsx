import { CreateSequenceForm } from '@/components/create-sequence-form'

export default function CreateSequencePage() {
  return (
    <div className="mx-auto max-w-2xl p-8">
      <h1 className="text-2xl font-semibold mb-6">Create a sequence</h1>
      <CreateSequenceForm />
    </div>
  )
}
