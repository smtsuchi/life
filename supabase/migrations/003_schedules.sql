-- Frequent syncs via Supabase pg_cron + pg_net (Vercel Hobby crons only run daily).
-- Reads the site URL and cron secret from Supabase Vault, so no secrets live in this file.
--
-- One-time setup after running this migration (SQL editor, with your real values):
--   select vault.create_secret('https://life.<your-domain>', 'life_site_url');
--   select vault.create_secret('<same value as CRON_SECRET in Vercel>', 'life_cron_secret');
-- To change one later: select vault.update_secret(id, 'new value') using the id from vault.secrets.

create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function public.life_call_sync(provider text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  base text := (select decrypted_secret from vault.decrypted_secrets where name = 'life_site_url' limit 1);
  secret text := (select decrypted_secret from vault.decrypted_secrets where name = 'life_cron_secret' limit 1);
begin
  if base is null or secret is null then
    raise notice 'life_call_sync: vault secrets life_site_url / life_cron_secret are not set';
    return null;
  end if;
  return net.http_post(
    url := base || '/api/sync/' || provider,
    headers := jsonb_build_object('Authorization', 'Bearer ' || secret, 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
end;
$$;

revoke all on function public.life_call_sync(text) from public, anon, authenticated;

-- Spotify's recently-played only holds ~50 tracks, so poll it often.
-- (Re-running this migration replaces the jobs: cron.schedule upserts by name.)
select cron.schedule('life-sync-spotify', '*/20 * * * *', $$select public.life_call_sync('spotify')$$);
select cron.schedule('life-sync-lastfm', '7,37 * * * *', $$select public.life_call_sync('lastfm')$$);
-- Strava mostly arrives by webhook; this is a catch-up poll.
select cron.schedule('life-sync-strava', '15 */3 * * *', $$select public.life_call_sync('strava')$$);
