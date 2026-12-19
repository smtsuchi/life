-- OAuth 2.1 authorization server for the MCP connector (single user), plus
-- small additions the Phase 0 capture layer needs. Idempotent.

-- Clients registered through Dynamic Client Registration (older MCP clients).
-- Clients that use a Client ID Metadata Document (an https URL as client_id)
-- are not stored here; their metadata is fetched and checked at /authorize.
create table if not exists life_oauth_clients (
  client_id text primary key,
  client_name text,
  redirect_uris text[] not null,
  created_at timestamptz not null default now()
);

create table if not exists life_oauth_codes (
  code_hash text primary key,                  -- sha256 of the code; the code itself is never stored
  client_id text not null,
  redirect_uri text not null,
  code_challenge text not null,                -- PKCE S256
  scope text not null default 'mcp',
  resource text,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists life_oauth_codes_expires on life_oauth_codes (expires_at);

create table if not exists life_oauth_tokens (
  token_hash text primary key,                 -- sha256 of the token
  kind text not null check (kind in ('access', 'refresh')),
  client_id text not null,
  scope text not null default 'mcp',
  expires_at timestamptz not null,
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists life_oauth_tokens_client on life_oauth_tokens (client_id);
create index if not exists life_oauth_tokens_expires on life_oauth_tokens (expires_at);

-- Ingest keys can optionally expire.
alter table life_api_keys add column if not exists expires_at timestamptz;

-- The account that cash / Venmo expenses logged by hand go into.
insert into life_accounts (source_id, source_ref, institution, name, kind)
values ('manual', 'cash', 'Manual', 'Cash & P2P', 'other')
on conflict (source_id, source_ref) do nothing;

-- Habit lookups by name are case-insensitive from Shortcuts/MCP.
create unique index if not exists life_habits_name_lower on life_habits (lower(name));

-- Lock down the new tables the same way as 001.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename like 'life\_%' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
  end loop;
end $$;
