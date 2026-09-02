import { CreateSequenceForm } from '@/components/create-sequence-form'

export default function CreateSequencePage() {
  return (
    <div>
      <header className="mb-12 max-w-xl">
        <p className="eyebrow">New</p>
        <h1 className="mt-5 font-serif text-4xl italic leading-[1.15] tracking-tight">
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
