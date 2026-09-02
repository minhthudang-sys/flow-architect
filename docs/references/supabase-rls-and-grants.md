# Reference: Supabase Row Level Security and table grants

**Source:** <https://supabase.com/docs/guides/database/postgres/row-level-security>
**Consulted:** 2 September 2026, before writing `supabase/migrations/20260902091857_create_sequences.sql`.

## Why this page was consulted

The `sequences` table holds one user's private class plans. The requirement was that a
signed-out visitor, and any signed-in user who is not the owner, can reach none of it —
enforced by the database rather than by application code. This page is the authority on
how that is expressed in Supabase, and it was read rather than recalled because the
platform's behaviour here changed recently.

## What the page states

- **RLS must be enabled explicitly:** `alter table public.<name> enable row level security`.
  Once enabled, no data is reachable through the API with a publishable key until a
  policy exists.
- **Owner scoping goes through `auth.uid()`.** The documented shape for user-owned rows
  is a policy whose expression compares `(select auth.uid())` to the row's `user_id`
  column. Wrapping the call in a `select` is the page's own performance recommendation,
  because it lets Postgres evaluate the function once rather than per row.
- **Grants and policies are two separate gates, and both are required.** The page is
  explicit that grants decide whether a role may run an operation on the table at all,
  while policies decide which rows that operation applies to — and that both must be set
  for every table you expose. Without the grant, a request fails with Postgres error
  `42501` *before* any policy is evaluated, so the policy never gets a chance to matter.

That last point is the one worth citing. It is easy to assume that enabling RLS and
writing a policy is sufficient; a table set up that way returns a permission error for
every request, and the failure looks like a broken policy rather than a missing grant.

## How this project applied it

`supabase/migrations/20260902091857_create_sequences.sql`:

```sql
alter table public.sequences enable row level security;

grant select, insert on public.sequences to authenticated;

create policy "select own sequences"
on public.sequences for select
to authenticated
using ( (select auth.uid()) = user_id );

create policy "insert own sequences"
on public.sequences for insert
to authenticated
with check ( (select auth.uid()) = user_id );
```

Three details follow directly from the page:

1. The grant names only `select, insert` — the operations the app actually performs —
   and is issued to `authenticated` only, never to `anon`.
2. There is no update or delete policy, because the app issues neither. An operation with
   no policy is denied, so the absence is the control.
3. `user_id` is always written from the server-verified JWT claim in
   `saveSequenceAction`, never from the client payload, so the `with check` expression
   cannot be satisfied by a forged owner.

Verified against the live project afterwards: an anonymous `select` returns `[]`, and an
anonymous `insert` fails with the `42501` RLS violation.
