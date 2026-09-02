'use client'

import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { sequenceInputSchema, type SequenceInput, type GeneratedSequence } from '@/lib/schemas/sequence'
import { generateSequenceAction, saveSequenceAction } from '@/app/dashboard/create/actions'
import { SequenceDisplay } from '@/components/sequence-display'
import { formatModelSlug } from '@/lib/format-model'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from '@/components/ui/form'
import { useRouter } from 'next/navigation'

type Preview = { input: SequenceInput; sequence: GeneratedSequence; model: string }

// Typed against the schema so a renamed or added enum member fails the build
// here rather than silently dropping an option from the control.
const LEVELS: { value: SequenceInput['studentLevel']; label: string }[] = [
  { value: 'beginner', label: 'Beginner' },
  { value: 'intermediate', label: 'Intermediate' },
  { value: 'advanced', label: 'Advanced' },
]

const STYLES: { value: SequenceInput['teachingStyle']; label: string }[] = [
  { value: 'vinyasa', label: 'Vinyasa' },
  { value: 'hatha', label: 'Hatha' },
  { value: 'yin', label: 'Yin' },
  { value: 'restorative', label: 'Restorative' },
  { value: 'power', label: 'Power' },
]

export function CreateSequenceForm() {
  const router = useRouter()
  const [preview, setPreview] = useState<Preview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  const form = useForm<SequenceInput>({
    resolver: zodResolver(sequenceInputSchema),
    defaultValues: {
      durationMinutes: 60,
      studentLevel: 'beginner',
      teachingStyle: 'vinyasa',
      peakPose: '',
      theme: '',
      additionalInstructions: '',
    },
  })

  async function onGenerate(values: SequenceInput) {
    setPending(true)
    setError(null)
    const result = await generateSequenceAction(values)
    setPending(false)
    if (!result.ok) {
      if (result.error === 'unauthorized') {
        router.push('/auth/login')
        return
      }
      if (result.error === 'rate_limited') {
        setError('Too many generations in a short time — wait a minute and try again.')
        return
      }
      setError('Generation failed — try again.')
      return
    }
    setPreview({ input: result.input, sequence: result.sequence, model: result.model })
  }

  async function onSave() {
    if (!preview) return
    setPending(true)
    setError(null)
    const result = await saveSequenceAction(preview.input, preview.sequence, preview.model)
    setPending(false)
    if (!result.ok) {
      if (result.error === 'unauthorized') {
        router.push('/auth/login')
        return
      }
      setError('Save failed — try again.')
      return
    }
    router.push(`/dashboard/sequences/${result.id}`)
  }

  return (
    <div>
      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(onGenerate)}
          className="flex max-w-xl flex-col gap-7"
        >
          <FormField
            control={form.control}
            name="peakPose"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Peak pose</FormLabel>
                <FormControl>
                  <Input placeholder="Half Moon" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="durationMinutes"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Duration (minutes)</FormLabel>
                <FormControl>
                  <Input
                    type="number"
                    className="max-w-32"
                    {...field}
                    onChange={(e) => field.onChange(e.target.valueAsNumber)}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          {/* Not FormLabel/FormControl: those pair <label htmlFor> with an id
              on the control, which only associates for labelable elements.
              A radiogroup renders a <div>, so it takes aria-labelledby. */}
          <FormField
            control={form.control}
            name="studentLevel"
            render={({ field }) => (
              <FormItem>
                <span id="student-level-label" className="eyebrow">
                  Student level
                </span>
                <SegmentedControl
                  aria-labelledby="student-level-label"
                  options={LEVELS}
                  name={field.name}
                  value={field.value}
                  onValueChange={field.onChange}
                  onBlur={field.onBlur}
                />
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="teachingStyle"
            render={({ field }) => (
              <FormItem>
                <span id="teaching-style-label" className="eyebrow">
                  Teaching style
                </span>
                <SegmentedControl
                  aria-labelledby="teaching-style-label"
                  options={STYLES}
                  name={field.name}
                  value={field.value}
                  onValueChange={field.onChange}
                  onBlur={field.onBlur}
                />
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="theme"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Theme (optional)</FormLabel>
                <FormControl>
                  <Input placeholder="Steadiness through transition" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="additionalInstructions"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Additional instructions (optional)</FormLabel>
                <FormControl>
                  <Textarea
                    placeholder="Avoid deep wrist loading. One student is pregnant."
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <div className="mt-1 flex items-center gap-5">
            <Button type="submit" disabled={pending}>
              {preview ? 'Regenerate' : 'Generate sequence'}
            </Button>
            {pending && (
              <span className="flex items-center gap-3 text-sm text-muted-foreground">
                <span className="relative block h-px w-9 bg-border">
                  <span className="absolute inset-y-0 left-0 block w-1/3 animate-drift bg-primary" />
                </span>
                Composing…
              </span>
            )}
          </div>
        </form>
      </Form>

      {error && <p className="mt-6 max-w-xl text-sm text-destructive">{error}</p>}

      {preview && (
        <section className="mt-16 border-t pt-10">
          <div className="mb-8 flex items-baseline justify-between gap-4">
            <h2 className="eyebrow">Preview</h2>
            <div className="flex items-baseline gap-4">
              <span className="eyebrow">{formatModelSlug(preview.model)}</span>
              <Badge variant="outline">Not saved</Badge>
            </div>
          </div>
          <SequenceDisplay sequence={preview.sequence} />
          <Button className="mt-12" onClick={onSave} disabled={pending}>
            Save sequence
          </Button>
        </section>
      )}
    </div>
  )
}
