-- 004: Letterboxd film diary (public RSS feed + diary.csv import).
-- Idempotent; safe to re-run.

insert into life_sources (id, ai_allowed) values ('letterboxd', true)
on conflict (id) do nothing;

-- Extra detail for synced media. rating stays 1-10 (Letterboxd half-stars x2).
alter table life_media add column if not exists rewatch boolean not null default false;
alter table life_media add column if not exists liked boolean;
alter table life_media add column if not exists year smallint;
alter table life_media add column if not exists url text;
alter table life_media add column if not exists image_url text;
alter table life_media add column if not exists external_ids jsonb not null default '{}'::jsonb;

-- Sources upsert on (source_id, source_ref); manual rows leave source_ref null.
create unique index if not exists life_media_source_ref on life_media (source_id, source_ref);
create index if not exists life_media_finished on life_media (finished_on desc);

-- Re-assert the lockdown in case anything above created new objects.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename like 'life\_%' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- Every 6 hours; the feed only holds the latest ~50 entries.
select cron.schedule('life-sync-letterboxd', '25 */6 * * *', $$select public.life_call_sync('letterboxd')$$);
