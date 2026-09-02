create index if not exists sequences_user_id_created_at_idx
  on public.sequences (user_id, created_at desc);

alter table public.sequences
  drop constraint if exists sequences_user_id_fkey,
  add constraint sequences_user_id_fkey
    foreign key (user_id) references auth.users(id) on delete cascade;
