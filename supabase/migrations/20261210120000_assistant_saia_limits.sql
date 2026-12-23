-- The assistant's limits now match SAIA's own for our key (owner, 2026-12-10): 1 request a second,
-- 400 an hour, 800 a day. The old cap of 40 a day was a pointless bottleneck for one manager in the lab
-- about 5 hours a week. Same name and signature; still managers only; still returns what is left today.
-- A second request within the same second waits a moment instead of failing (builds call it in a row).

create or replace function public.assistant_take_quota(issue uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  per_hour constant int := 400;
  per_day constant int := 800;
  used_day int;
  used_hour int;
  last_at timestamptz;
begin
  if not public.is_manager() then
    raise exception 'Only managers can ask the assistant' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('assistant_quota'));
  select count(*), count(*) filter (where created_at > now() - interval '1 hour'), max(created_at)
    into used_day, used_hour, last_at
    from public.assistant_requests where created_at > now() - interval '24 hours';
  if used_day >= per_day then
    raise exception 'Daily assistant limit reached (% a day)', per_day using errcode = 'P0429';
  end if;
  if used_hour >= per_hour then
    raise exception 'Hourly assistant limit reached (% an hour)', per_hour using errcode = 'P0429';
  end if;
  -- 1 a second: wait out the rest of the second (clock_timestamp moves during the wait; now() doesn't).
  if last_at is not null and clock_timestamp() - last_at < interval '1 second' then
    perform pg_sleep(extract(epoch from (interval '1 second' - (clock_timestamp() - last_at))));
  end if;
  insert into public.assistant_requests (user_id, issue_id, created_at) values (auth.uid(), issue, clock_timestamp());
  return per_day - used_day - 1;
end;
$$;

revoke all on function public.assistant_take_quota(uuid) from public, anon;
grant execute on function public.assistant_take_quota(uuid) to authenticated;
