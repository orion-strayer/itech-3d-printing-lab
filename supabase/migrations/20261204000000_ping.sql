-- Tiny function the daily keep-alive job calls (app/api/keepalive.ts).
-- A request that reaches the database counts as activity, so the free
-- Supabase project never sits idle long enough (7 days) to be paused.
-- The home page also calls it to show whether the database is reachable.
create or replace function public.ping()
returns text
language sql
stable
as $$
  select 'ok'::text;
$$;

grant execute on function public.ping() to anon, authenticated;
