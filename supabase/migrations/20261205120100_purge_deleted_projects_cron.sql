-- Scheduled maintenance runs in Supabase (pg_cron): permanently remove cloud projects that a
-- user deleted more than 30 days ago. Audio originals are kept because other projects may use them.
create extension if not exists pg_cron;

select cron.schedule(
  '432studio-purge-deleted-projects',
  '17 3 * * *',
  $$delete from public.projects where deleted_at is not null and deleted_at < now() - interval '30 days'$$
);
