-- Trustpilot invitation tracking for the FocusForger Email Center.
-- Run once in Supabase Dashboard -> SQL Editor.
alter table public.email_preferences
  add column if not exists trustpilot_invited_at timestamptz;

create index if not exists email_preferences_trustpilot_invited_idx
  on public.email_preferences(trustpilot_invited_at);
