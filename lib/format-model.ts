/**
 * Turn an OpenRouter model slug into something readable in the UI.
 *
 *   anthropic/claude-sonnet-4.5 → "Claude Sonnet 4.5 · Anthropic"
 *   test-mode                   → "Test Mode"
 *
 * The stored value comes from OpenRouter's own response (`body.model`), so it
 * reflects the model that actually served the request, including any
 * provider-side routing. Anything unrecognised is title-cased and shown as-is
 * rather than hidden — an unfamiliar slug is still information.
 */
export function formatModelSlug(slug: string): string {
  const [provider, name] = slug.includes('/') ? slug.split('/', 2) : [null, slug]
  return provider ? `${titleCase(name)} · ${titleCase(provider)}` : titleCase(name)
}

function titleCase(value: string): string {
  return value
    .split(/[-_]/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}
