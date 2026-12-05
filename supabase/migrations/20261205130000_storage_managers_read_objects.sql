-- Storage only deletes files the caller can also select in storage.objects.
-- Without this, managers' deletes of media and report photos silently removed
-- nothing. Files stay publicly readable through the public bucket URLs either
-- way; this only lets managers list and delete them through the API.
create policy "Managers read media and report photo objects" on storage.objects
  for select to authenticated
  using (bucket_id in ('media', 'report-photos') and (select public.is_manager()));
