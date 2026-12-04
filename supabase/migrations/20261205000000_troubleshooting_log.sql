-- Phase 1: troubleshooting log.
-- Tables: profiles, printers, issues, entries, reports (problem reports from anyone, readable by all), feedback.
-- Storage: `media` (manager uploads, public read) and `report-photos` (anyone uploads, public read).
-- Access rules are documented in context/data_model.md.
-- Additive only: creates new objects, changes nothing that exists.

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.user_role as enum ('user', 'manager');
create type public.printer_status as enum ('ok', 'degraded', 'down', 'maintenance');
create type public.issue_status as enum ('open', 'resolved');
create type public.entry_kind as enum ('note', 'tried', 'result', 'fix', 'ai');
create type public.report_status as enum ('new', 'accepted', 'dismissed');
create type public.feedback_status as enum ('new', 'done');

-- ---------------------------------------------------------------------------
-- Shared trigger: keep updated_at current
-- ---------------------------------------------------------------------------
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Profiles: one per signed-in person, created automatically on first sign-in
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '' check (char_length(name) <= 100),
  email text,
  role public.user_role not null default 'user',
  created_at timestamptz not null default now()
);

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, name, email)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''), 100),
    new.email
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- True when the current user is a manager. Security definer so policies can
-- call it without recursing into the profiles policies.
create function public.is_manager()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'manager'
  );
$$;

-- Managers change roles through this function only (the role column itself is not writable).
create function public.set_user_role(target uuid, new_role public.user_role)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_manager() then
    raise exception 'Only managers can change roles';
  end if;
  if target = auth.uid() and new_role <> 'manager' then
    raise exception 'Managers cannot remove their own manager role';
  end if;
  update public.profiles set role = new_role where id = target;
end;
$$;

-- Managers see everyone's email (needed to pick who to promote); nobody else does.
create function public.list_users()
returns table (id uuid, name text, email text, role public.user_role, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_manager() then
    raise exception 'Only managers can list users';
  end if;
  return query
    select p.id, p.name, p.email, p.role, p.created_at
    from public.profiles p
    order by p.created_at;
end;
$$;

alter table public.profiles enable row level security;

-- Signed-in users can see names and roles (to show who wrote an entry); emails stay hidden.
-- Supabase grants every table to anon/authenticated by default, which would override
-- the column limits below, so take that away first.
revoke all on public.profiles from anon, authenticated;
-- anon gets the column grant but no policy, so it sees no rows: entries load for
-- everyone, and author names come back empty when not signed in.
grant select (id, name, role, created_at) on public.profiles to anon, authenticated;
grant update (name) on public.profiles to authenticated;

create policy "Signed-in users read profiles"
  on public.profiles for select to authenticated
  using (true);

create policy "Users edit their own name"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Printers
-- ---------------------------------------------------------------------------
create table public.printers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 100),
  model text not null default '',
  location text not null default '',
  status public.printer_status not null default 'ok',
  notes text not null default '',
  archived boolean not null default false,
  legacy_id text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger printers_updated_at
  before update on public.printers
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Issues: a problem on one printer, open until resolved with a one-line summary
-- ---------------------------------------------------------------------------
create table public.issues (
  id uuid primary key default gen_random_uuid(),
  -- restrict: a printer with history can't be deleted by accident; archive it instead.
  printer_id uuid not null references public.printers (id) on delete restrict,
  title text not null check (char_length(title) between 1 and 200),
  description text not null default '',
  status public.issue_status not null default 'open',
  resolution text not null default '',
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  legacy_id text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz
);

create index issues_printer_id_idx on public.issues (printer_id, status, updated_at desc);

create trigger issues_updated_at
  before update on public.issues
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Entries: the timeline of an issue (Note / Tried / Result / Fix / AI suggestion)
-- attachments: [{ bucket, path, name, type, size }]
-- ---------------------------------------------------------------------------
create table public.entries (
  id uuid primary key default gen_random_uuid(),
  issue_id uuid not null references public.issues (id) on delete cascade,
  kind public.entry_kind not null default 'note',
  body text not null default '',
  attachments jsonb not null default '[]'::jsonb check (jsonb_typeof(attachments) = 'array'),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  legacy_id text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index entries_issue_id_idx on public.entries (issue_id, created_at);

create trigger entries_updated_at
  before update on public.entries
  for each row execute function public.set_updated_at();

-- A new entry moves its issue to the top of "recently updated".
create function public.touch_issue()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.issues set updated_at = now() where id = new.issue_id;
  return new;
end;
$$;

create trigger entries_touch_issue
  after insert on public.entries
  for each row execute function public.touch_issue();

-- ---------------------------------------------------------------------------
-- Reports: "something's wrong with this printer" from anyone, no sign-in needed.
-- Managers accept (turn into or attach to an issue) or dismiss them.
-- ---------------------------------------------------------------------------
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  printer_id uuid not null references public.printers (id) on delete cascade,
  description text not null check (char_length(description) between 1 and 2000),
  reporter_name text not null default '' check (char_length(reporter_name) <= 100),
  attachments jsonb not null default '[]'::jsonb check (jsonb_typeof(attachments) = 'array' and jsonb_array_length(attachments) <= 3),
  status public.report_status not null default 'new',
  issue_id uuid references public.issues (id) on delete set null,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index reports_status_idx on public.reports (status, created_at desc);

-- ---------------------------------------------------------------------------
-- Feedback: from the button on every page
-- ---------------------------------------------------------------------------
create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  message text not null check (char_length(message) between 1 and 5000),
  page_url text not null default '' check (char_length(page_url) <= 500),
  user_agent text not null default '' check (char_length(user_agent) <= 500),
  status public.feedback_status not null default 'new',
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Row-level security
-- Everyone (signed in or not) reads printers, issues and entries.
-- Only managers write them. Anyone can file and read reports; only managers handle them.
-- Anyone can send feedback; only managers read it.
-- ---------------------------------------------------------------------------
alter table public.printers enable row level security;
alter table public.issues enable row level security;
alter table public.entries enable row level security;
alter table public.reports enable row level security;
alter table public.feedback enable row level security;

grant select on public.printers, public.issues, public.entries, public.reports to anon, authenticated;
grant insert, update, delete on public.printers, public.issues, public.entries to authenticated;
grant insert on public.reports, public.feedback to anon, authenticated;
grant update, delete on public.reports to authenticated;
grant select, update, delete on public.feedback to authenticated;

create policy "Anyone reads printers" on public.printers for select to anon, authenticated using (true);
create policy "Managers add printers" on public.printers for insert to authenticated with check ((select public.is_manager()));
create policy "Managers edit printers" on public.printers for update to authenticated using ((select public.is_manager())) with check ((select public.is_manager()));
create policy "Managers delete printers" on public.printers for delete to authenticated using ((select public.is_manager()));

create policy "Anyone reads issues" on public.issues for select to anon, authenticated using (true);
create policy "Managers add issues" on public.issues for insert to authenticated with check ((select public.is_manager()));
create policy "Managers edit issues" on public.issues for update to authenticated using ((select public.is_manager())) with check ((select public.is_manager()));
create policy "Managers delete issues" on public.issues for delete to authenticated using ((select public.is_manager()));

create policy "Anyone reads entries" on public.entries for select to anon, authenticated using (true);
create policy "Managers add entries" on public.entries for insert to authenticated with check ((select public.is_manager()));
create policy "Managers edit entries" on public.entries for update to authenticated using ((select public.is_manager())) with check ((select public.is_manager()));
create policy "Managers delete entries" on public.entries for delete to authenticated using ((select public.is_manager()));

create policy "Anyone files a new report" on public.reports for insert to anon, authenticated
  with check (
    status = 'new' and issue_id is null
    and (created_by is null or created_by = (select auth.uid()))
  );
create policy "Anyone reads reports" on public.reports for select to anon, authenticated using (true);
create policy "Managers handle reports" on public.reports for update to authenticated using ((select public.is_manager())) with check ((select public.is_manager()));
create policy "Managers delete reports" on public.reports for delete to authenticated using ((select public.is_manager()));

create policy "Anyone sends feedback" on public.feedback for insert to anon, authenticated
  with check (
    status = 'new'
    and (created_by is null or created_by = (select auth.uid()))
  );
create policy "Managers read feedback" on public.feedback for select to authenticated using ((select public.is_manager()));
create policy "Managers handle feedback" on public.feedback for update to authenticated using ((select public.is_manager())) with check ((select public.is_manager()));
create policy "Managers delete feedback" on public.feedback for delete to authenticated using ((select public.is_manager()));

-- ---------------------------------------------------------------------------
-- Search: issues whose title, description, resolution or any entry contains the text.
-- Plain substring match: the lab log is small, and "buzz" should find "buzzing".
-- Runs with the caller's permissions, so row-level security still applies.
-- ---------------------------------------------------------------------------
create function public.search_issues(q text)
returns setof public.issues
language sql
stable
set search_path = ''
as $$
  select i.*
  from public.issues i
  where length(trim(q)) >= 2
    and (
      i.title ilike '%' || trim(q) || '%'
      or i.description ilike '%' || trim(q) || '%'
      or i.resolution ilike '%' || trim(q) || '%'
      or exists (
        select 1 from public.entries e
        where e.issue_id = i.id and e.body ilike '%' || trim(q) || '%'
      )
    )
  order by i.updated_at desc
  limit 50;
$$;

grant execute on function public.search_issues(text) to anon, authenticated;
grant execute on function public.set_user_role(uuid, public.user_role) to authenticated;
grant execute on function public.list_users() to authenticated;

-- ---------------------------------------------------------------------------
-- Live sync: send row changes to connected browsers (row-level security still applies)
-- ---------------------------------------------------------------------------
alter publication supabase_realtime
  add table public.printers, public.issues, public.entries, public.reports, public.feedback;

-- ---------------------------------------------------------------------------
-- Storage
-- media: photos and videos managers attach to entries. Public read (the log is public).
-- report-photos: photos attached to problem reports by anyone. Public read, images only, 10 MB.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('media', 'media', true, 52428800, array['image/*', 'video/*']),
  ('report-photos', 'report-photos', true, 10485760, array['image/*']);

create policy "Managers upload media" on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and (select public.is_manager()));
create policy "Managers update media" on storage.objects for update to authenticated
  using (bucket_id = 'media' and (select public.is_manager()));
create policy "Managers delete media" on storage.objects for delete to authenticated
  using (bucket_id = 'media' and (select public.is_manager()));

create policy "Anyone uploads report photos" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'report-photos');
create policy "Managers delete report photos" on storage.objects for delete to authenticated
  using (bucket_id = 'report-photos' and (select public.is_manager()));
