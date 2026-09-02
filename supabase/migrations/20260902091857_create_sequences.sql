create table public.sequences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  duration_minutes int not null,
  student_level text not null,
  peak_pose text not null,
  theme text,
  teaching_style text not null,
  additional_instructions text,
  generated_sequence jsonb not null,
  model text not null,
  created_at timestamptz not null default now()
);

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
