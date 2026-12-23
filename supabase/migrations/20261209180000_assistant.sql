-- Phase 2: diagnosis assistant. Additive only.
-- 1. help_links: curated troubleshooting pages, matched by printer model and symptom tags.
-- 2. assistant_requests + assistant_take_quota(): a daily request limit for the shared free API keys.
-- The assistant's answer is saved to the log as an ordinary `ai` entry, so entries need no change.

create table public.help_links (
  id uuid primary key default gen_random_uuid(),
  -- Empty: applies to every printer. Otherwise matched case-insensitively against printers.model.
  model text not null default '' check (char_length(model) <= 100),
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  url text not null check (url ~ '^https?://' and char_length(url) <= 1000),
  title text not null default '' check (char_length(title) <= 200),
  notes text not null default '' check (char_length(notes) <= 2000),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.help_links enable row level security;
create policy "Anyone reads help links" on public.help_links for select to anon, authenticated using (true);
create policy "Managers add help links" on public.help_links for insert to authenticated with check ((select public.is_manager()));
create policy "Managers edit help links" on public.help_links for update to authenticated using ((select public.is_manager())) with check ((select public.is_manager()));
create policy "Managers delete help links" on public.help_links for delete to authenticated using ((select public.is_manager()));

-- One row per assistant request. Nobody reads or writes it directly; only through the function below.
create table public.assistant_requests (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  issue_id uuid references public.issues (id) on delete set null,
  created_at timestamptz not null default now()
);
create index assistant_requests_created_at_idx on public.assistant_requests (created_at);
alter table public.assistant_requests enable row level security;
revoke all on public.assistant_requests from anon, authenticated;

-- Called by the Edge Function with the signed-in user's token. Managers only; at most
-- 40 requests across the whole lab per rolling 24 hours (the API keys are shared).
-- Returns how many requests are left after this one.
create function public.assistant_take_quota(issue uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  per_day constant int := 40;
  used int;
begin
  if not public.is_manager() then
    raise exception 'Only managers can ask the assistant' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('assistant_quota'));
  select count(*) into used from public.assistant_requests where created_at > now() - interval '24 hours';
  if used >= per_day then
    raise exception 'Daily assistant limit reached' using errcode = 'P0429';
  end if;
  insert into public.assistant_requests (user_id, issue_id) values (auth.uid(), issue);
  return per_day - used - 1;
end;
$$;

revoke all on function public.assistant_take_quota(uuid) from public, anon;
grant execute on function public.assistant_take_quota(uuid) to authenticated;
