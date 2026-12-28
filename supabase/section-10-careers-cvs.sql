-- Section 10: Careers. Private CV bucket, one application per person per job, review workflow.
-- Already applied to the live project on 28 Dec 2026 (migration careers_private_cv_bucket). Safe to re-run.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cvs', 'cvs', false, 5242880, array[
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
])
on conflict (id) do update set public = false, file_size_limit = 5242880, allowed_mime_types = excluded.allowed_mime_types;

alter table public.applications add column if not exists cv_path text;
alter table public.applications add column if not exists reviewed_at timestamptz;
alter table public.applications add column if not exists notes text;

create unique index if not exists applications_job_email_uniq on public.applications (job_id, lower(email));
create index if not exists applications_created_idx on public.applications (created_at desc);

alter table public.applications drop constraint if exists applications_status_check;
alter table public.applications add constraint applications_status_check
  check (status in ('New','Reviewing','Shortlisted','Interview','Rejected','Hired'));
