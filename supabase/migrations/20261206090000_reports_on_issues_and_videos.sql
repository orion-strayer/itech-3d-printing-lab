-- Lets anyone add a report to an open issue, and attach videos to reports.
--
-- 1. A new report may name an open issue of the same printer (issue_id). Until a manager
--    handles it, issue_id is the issue the reporter meant; once accepted, the issue it went into.
-- 2. The report-photos bucket also takes videos, up to 50 MB like log entries. The bucket keeps
--    its name; renaming a bucket would break the stored attachment paths.

drop policy "Anyone files a new report" on public.reports;
create policy "Anyone files a new report" on public.reports for insert to anon, authenticated
  with check (
    status = 'new'
    and (
      issue_id is null
      or exists (
        select 1 from public.issues i
        where i.id = issue_id and i.printer_id = reports.printer_id and i.status = 'open'
      )
    )
    and (created_by is null or created_by = (select auth.uid()))
  );

create index reports_issue_idx on public.reports (issue_id) where issue_id is not null;

update storage.buckets
set allowed_mime_types = array['image/*', 'video/*'], file_size_limit = 52428800
where id = 'report-photos';
