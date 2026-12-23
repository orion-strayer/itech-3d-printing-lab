-- Troubleshooter: one case graph per issue, plus the answers given in the app. Additive only.
-- The graph is built outside the app for now (prototypes/diagnosis-engine/build-graph.mjs) and
-- uploaded by a manager; the engine runs in the browser. Answers that are real results are also
-- written to the log as ordinary entries, so the log stays the record; `answers` only lets the
-- engine replay them against this graph (a new graph starts with no answers).

create table public.diagnoses (
  issue_id uuid primary key references public.issues (id) on delete cascade,
  graph jsonb not null check (jsonb_typeof(graph) = 'object' and pg_column_size(graph) < 2000000),
  -- [{ action, outcome, note?, entry_id?, at }]
  answers jsonb not null default '[]' check (jsonb_typeof(answers) = 'array' and jsonb_array_length(answers) <= 200),
  built_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid() references public.profiles (id) on delete set null
);

alter table public.diagnoses enable row level security;
create policy "Anyone reads diagnoses" on public.diagnoses for select to anon, authenticated using (true);
create policy "Managers add diagnoses" on public.diagnoses for insert to authenticated with check ((select public.is_manager()));
create policy "Managers edit diagnoses" on public.diagnoses for update to authenticated using ((select public.is_manager())) with check ((select public.is_manager()));
create policy "Managers delete diagnoses" on public.diagnoses for delete to authenticated using ((select public.is_manager()));

alter publication supabase_realtime add table public.diagnoses;
