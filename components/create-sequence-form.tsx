'use client'

import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { sequenceInputSchema, type SequenceInput, type GeneratedSequence } from '@/lib/schemas/sequence'
import { generateSequenceAction, saveSequenceAction } from '@/app/dashboard/create/actions'
import { SequenceDisplay } from '@/components/sequence-display'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from '@/components/ui/form'
import { useRouter } from 'next/navigation'

type Preview = { input: SequenceInput; sequence: GeneratedSequence; model: string }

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
    <div className="flex flex-col gap-6">
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onGenerate)} className="flex flex-col gap-4">
          <FormField
            control={form.control}
            name="durationMinutes"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Duration (minutes)</FormLabel>
                <FormControl>
                  <Input
                    type="number"
                    {...field}
                    onChange={(e) => field.onChange(e.target.valueAsNumber)}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="studentLevel"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Student level</FormLabel>
                <Select onValueChange={field.onChange} defaultValue={field.value}>
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue placeholder="Select level" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="beginner">Beginner</SelectItem>
                    <SelectItem value="intermediate">Intermediate</SelectItem>
                    <SelectItem value="advanced">Advanced</SelectItem>
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="peakPose"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Peak pose</FormLabel>
                <FormControl>
                  <Input {...field} />
                </FormControl>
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
                  <Input {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="teachingStyle"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Teaching style</FormLabel>
                <Select onValueChange={field.onChange} defaultValue={field.value}>
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue placeholder="Select style" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="vinyasa">Vinyasa</SelectItem>
                    <SelectItem value="hatha">Hatha</SelectItem>
                    <SelectItem value="yin">Yin</SelectItem>
                    <SelectItem value="restorative">Restorative</SelectItem>
                    <SelectItem value="power">Power</SelectItem>
                  </SelectContent>
                </Select>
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
                  <Textarea {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <Button type="submit" disabled={pending}>
            {preview ? 'Regenerate' : 'Generate sequence'}
          </Button>
        </form>
      </Form>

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
