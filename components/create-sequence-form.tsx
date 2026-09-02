'use client'

import { useState } from 'react'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { sequenceInputSchema, type SequenceInput, type GeneratedSequence } from '@/lib/schemas/sequence'
import { generateSequenceAction, saveSequenceAction } from '@/app/dashboard/create/actions'
import { SequenceDisplay } from '@/components/sequence-display'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useRouter } from 'next/navigation'

type Preview = { input: SequenceInput; sequence: GeneratedSequence; model: string }

export function CreateSequenceForm() {
  const router = useRouter()
  const [preview, setPreview] = useState<Preview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  const form = useForm<SequenceInput>({
    resolver: zodResolver(sequenceInputSchema),
    defaultValues: { durationMinutes: 60, studentLevel: 'beginner', teachingStyle: 'vinyasa', peakPose: '' },
  })

  async function onGenerate(values: SequenceInput) {
    setPending(true)
    setError(null)
    const result = await generateSequenceAction(values)
    setPending(false)
    if (!result.ok) {
      setError(result.error === 'unauthorized' ? 'Your session expired — please sign in again.' : 'Generation failed — try again.')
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
      setError(result.error === 'unauthorized' ? 'Your session expired — please sign in again.' : 'Save failed — try again.')
      return
    }
    router.push(`/dashboard/sequences/${result.id}`)
  }

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={form.handleSubmit(onGenerate)} className="flex flex-col gap-4">
        <div>
          <Label htmlFor="durationMinutes">Duration (minutes)</Label>
          <Input id="durationMinutes" type="number" {...form.register('durationMinutes', { valueAsNumber: true })} />
        </div>
        <div>
          <Label htmlFor="studentLevel">Student level</Label>
          <Controller
            name="studentLevel"
            control={form.control}
            render={({ field }) => (
              <Select onValueChange={field.onChange} defaultValue={field.value}>
                <SelectTrigger id="studentLevel">
                  <SelectValue placeholder="Select level" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="beginner">Beginner</SelectItem>
                  <SelectItem value="intermediate">Intermediate</SelectItem>
                  <SelectItem value="advanced">Advanced</SelectItem>
                </SelectContent>
              </Select>
            )}
          />
        </div>
        <div>
          <Label htmlFor="peakPose">Peak pose</Label>
          <Input id="peakPose" {...form.register('peakPose')} />
        </div>
        <div>
          <Label htmlFor="theme">Theme (optional)</Label>
          <Input id="theme" {...form.register('theme')} />
        </div>
        <div>
          <Label htmlFor="teachingStyle">Teaching style</Label>
          <Controller
            name="teachingStyle"
            control={form.control}
            render={({ field }) => (
              <Select onValueChange={field.onChange} defaultValue={field.value}>
                <SelectTrigger id="teachingStyle">
                  <SelectValue placeholder="Select style" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="vinyasa">Vinyasa</SelectItem>
                  <SelectItem value="hatha">Hatha</SelectItem>
                  <SelectItem value="yin">Yin</SelectItem>
                  <SelectItem value="restorative">Restorative</SelectItem>
                  <SelectItem value="power">Power</SelectItem>
                </SelectContent>
              </Select>
            )}
          />
        </div>
        <div>
          <Label htmlFor="additionalInstructions">Additional instructions (optional)</Label>
          <Textarea id="additionalInstructions" {...form.register('additionalInstructions')} />
        </div>
        <Button type="submit" disabled={pending}>
          {preview ? 'Regenerate' : 'Generate sequence'}
        </Button>
      </form>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {preview && (
        <div className="flex flex-col gap-4">
          <SequenceDisplay sequence={preview.sequence} />
          <Button onClick={onSave} disabled={pending}>
            Save sequence
          </Button>
        </div>
      )}
    </div>
  )
}
