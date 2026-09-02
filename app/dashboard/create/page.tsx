import { CreateSequenceForm } from '@/components/create-sequence-form'

export default function CreateSequencePage() {
  return (
    <div>
      <header className="mb-12 max-w-xl">
        <p className="eyebrow">New</p>
        <h1 className="page-title mt-5">
          Create a sequence
        </h1>
        <p className="mt-5 leading-relaxed text-muted-foreground">
          Set the shape of the class. Nothing is saved until you say so.
        </p>
      </header>
      <CreateSequenceForm />
    </div>
  )
}
