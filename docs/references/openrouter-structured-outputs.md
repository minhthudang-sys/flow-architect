# Reference: OpenRouter structured outputs and `response_format`

**Source:** <https://openrouter.ai/docs/features/structured-outputs>
**Consulted:** 2 September 2026, while debugging `data/openrouter.ts`'s JSON parsing.

## Why this page was consulted

The app renders a generated class as discrete stages — warm-up, peak-pose prep, main
sequence, cooldown, savasana — so the model's reply has to be structured data, not prose.
The request therefore asks for JSON via `response_format` and validates the result against
`generatedSequenceSchema` before anything is rendered or stored.

In practice the model sometimes returned valid JSON *wrapped in a* ` ```json ` *markdown
fence*, despite `response_format` being set and the system prompt saying "no markdown
fences, no commentary". This page was read to establish whether that was a bug on our side
or expected provider behaviour.

## What the page states

- `response_format` with `"type": "json_schema"` is the documented way to enforce a JSON
  Schema on a response; the request carries a `json_schema` object holding the schema.
- **Enforcement is not uniform.** The page states that enforcement varies by provider —
  some guarantee schema-conforming output, while others translate the schema into their own
  structured-output format or treat it as a strong hint, so exact compliance is not
  guaranteed on every endpoint.
- Strict modes may restrict which JSON Schema features are usable.
- `require_parameters: true` can be used to route only to endpoints that support
  structured outputs.

## How this project applied it

The relevant conclusion is the second point: a requested response format is a request, not
a guarantee, once a provider is in the routing path. So the client treats the model's reply
as untrusted text and does two things before it becomes application data:

1. **Tolerate the fence.** `stripMarkdownFences()` in `data/openrouter.ts` removes one
   surrounding ` ```json ` fence if present and otherwise returns the text unchanged. The
   regex is deliberately not end-anchored, so trailing commentary after the fence does not
   defeat it.
2. **Validate, never trust.** The parsed object goes through
   `generatedSequenceSchema.safeParse()`. A reply that parses as JSON but is the wrong
   shape is rejected as `invalid_sequence` rather than persisted or rendered. The schema
   also bounds every string and array length, so an authenticated caller re-submitting a
   payload directly cannot store unbounded data.

The app currently sends `response_format: { type: 'json_object' }` with the required shape
described in the system prompt, rather than a full `json_schema` payload. Given the page's
caveat that compliance is not guaranteed either way, the parse-and-validate step is what
actually makes the output safe to use; moving to `json_schema` would reduce how often the
model needs correcting, not remove the need to validate.
