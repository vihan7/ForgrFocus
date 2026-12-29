-- FocusForger: private per-player play history
-- Run once in Supabase Dashboard -> SQL Editor.

create table if not exists public.play_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  mode text not null default 'campaign'
    check (mode in ('campaign', 'daily', 'multiplayer')),
  result text not null
    check (result in ('completed', 'failed')),
  world_number integer not null check (world_number between 1 and 5),
  level_number integer not null check (level_number between 1 and 5),
  level_name text not null,
  score integer not null default 0 check (score >= 0),
  accuracy numeric(5,2) not null default 0 check (accuracy >= 0 and accuracy <= 100),
  attempts integer not null default 0 check (attempts >= 0),
  correct_answers integer not null default 0 check (correct_answers >= 0),
  rounds_completed integer not null default 0 check (rounds_completed between 0 and 5),
  duration_seconds integer not null default 0 check (duration_seconds >= 0),
  stars_awarded integer not null default 0 check (stars_awarded between 0 and 3),
  xp_earned integer not null default 0 check (xp_earned >= 0),
  first_clear boolean not null default false,
  played_at timestamptz not null default now()
);

create index if not exists play_history_user_played_at_idx
  on public.play_history (user_id, played_at desc);

alter table public.play_history enable row level security;

grant select, insert on public.play_history to authenticated;

drop policy if exists "Players can read their own play history" on public.play_history;
create policy "Players can read their own play history"
  on public.play_history for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Players can insert their own play history" on public.play_history;
create policy "Players can insert their own play history"
  on public.play_history for insert to authenticated
  with check (auth.uid() = user_id);
