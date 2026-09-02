'use client'

import { RadioGroup } from 'radix-ui'

import { cn } from '@/lib/utils'

/**
 * A closed set of choices shown in full rather than hidden behind a dropdown —
 * direct manipulation, the way a tool behaves. Built on Radix RadioGroup, so
 * arrow-key navigation and radio semantics come for free.
 */
export function SegmentedControl({
  options,
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof RadioGroup.Root> & {
  options: { value: string; label: string }[]
}) {
  return (
    <RadioGroup.Root
      className={cn('flex flex-wrap gap-1 rounded-md border border-input p-1', className)}
      {...props}
    >
      {options.map((option) => (
        <RadioGroup.Item
          key={option.value}
          value={option.value}
          // ring-offset matters here: the checked item is the one roving
          // tabindex lands on, and ring-on-primary alone is only 1.75:1.
          className="flex-1 whitespace-nowrap rounded-[0.1875rem] px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground"
        >
          {option.label}
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  )
}
