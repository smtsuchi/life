import { Suspense } from "react";
import { requireOwner } from "@/lib/auth";
import { db } from "@/lib/db";
import { siteUrl } from "@/lib/env";
import { getTargets } from "@/lib/capture/today";
import { ago } from "@/lib/format";
import { Empty, Skeleton, Widget } from "@/components/ui";
import { ActionForm, Submit } from "@/components/action-form";
import { connectLastfm, connectLetterboxd, createKey, importLetterboxd, disconnectSource, revokeClient, revokeKey, saveTargets, stravaWebhook, syncNow } from "../actions";

export default function SettingsPage(props: PageProps<"/settings">) {
  return (
    <main className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Settings</h1>
      <Suspense>
        <Flash searchParams={props.searchParams} />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Sections />
      </Suspense>
    </main>
  );
}

async function Flash({ searchParams }: { searchParams: PageProps<"/settings">["searchParams"] }) {
  const sp = await searchParams;
  if (sp.connected) return <p className="rounded-xl border border-good/40 bg-good/10 p-3 text-sm text-good">Connected {String(sp.connected)}. First sync is running.</p>;
  if (sp.error) return <p className="rounded-xl border border-bad/40 bg-bad/10 p-3 text-sm text-bad">{String(sp.error)}</p>;
  return null;
}

const CONNECTABLE: { id: string; name: string; how: "oauth" | "lastfm" | "username"; blurb: string; env: string[] }[] = [
  { id: "strava", name: "Strava", how: "oauth", blurb: "Runs and workouts. New activities arrive by webhook.", env: ["STRAVA_CLIENT_ID", "STRAVA_CLIENT_SECRET", "STRAVA_WEBHOOK_VERIFY_TOKEN"] },
  { id: "spotify", name: "Spotify", how: "oauth", blurb: "Now playing and recent plays. Personal tier: the app owner needs Premium; other users must be on the app's User Management list. Never sent to Claude.", env: ["SPOTIFY_CLIENT_ID", "SPOTIFY_CLIENT_SECRET"] },
  { id: "lastfm", name: "Last.fm", how: "lastfm", blurb: "Every scrobble, forever. Connect Spotify scrobbling in last.fm settings first.", env: ["LASTFM_API_KEY", "LASTFM_USERNAME"] },
  { id: "letterboxd", name: "Letterboxd", how: "username", blurb: "Film diary from your public RSS feed (latest ~50 entries). Import diary.csv for the rest.", env: [] },
];

async function Sections() {
  await requireOwner();
  const sb = db();
  const [sources, runs, keys, tokens, targets] = await Promise.all([
    sb.from("life_sources").select("id,status,last_synced_at,config"),
    sb.from("life_sync_runs").select("source_id,started_at,ok,rows_upserted,error,kind").order("started_at", { ascending: false }).limit(60),
    sb.from("life_api_keys").select("id,name,key_prefix,scopes,last_used_at,revoked_at,created_at").order("created_at", { ascending: false }),
    sb.from("life_oauth_tokens").select("client_id,kind,expires_at,revoked_at,last_used_at,created_at").is("revoked_at", null).gt("expires_at", new Date().toISOString()),
    getTargets(),
  ]);
  const src = new Map((sources.data ?? []).map((s) => [s.id, s]));
  const lastRun = (id: string) => (runs.data ?? []).find((r) => r.source_id === id);
  const clients = [...new Set((tokens.data ?? []).map((t) => t.client_id))].map((id) => ({
    id,
    last: (tokens.data ?? []).filter((t) => t.client_id === id).map((t) => t.last_used_at ?? t.created_at).sort().at(-1),
  }));
  const mcpUrl = `${siteUrl()}/api/mcp`;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Widget title="Connections" className="lg:col-span-2">
        <ul className="flex flex-col divide-y divide-line">
          {CONNECTABLE.map((c) => {
            const s = src.get(c.id);
            const run = lastRun(c.id);
            const missing = c.env.filter((e) => !process.env[e]);
            const connected = s && s.status !== "disconnected";
            return (
              <li key={c.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-medium">
                    {c.name}{" "}
                    <span className={`ml-1 text-xs ${s?.status === "connected" ? "text-good" : s?.status === "error" ? "text-bad" : "text-muted"}`}>{s?.status ?? "disconnected"}</span>
                  </p>
                  <p className="text-sm text-muted">{c.blurb}</p>
                  {connected && (s?.config as { username?: string } | null)?.username && c.how === "username" && (
                    <p className="text-xs text-muted">@{(s?.config as { username: string }).username}</p>
                  )}
                  {connected && (
                    <p className="text-xs text-muted">
                      Last sync {ago(s?.last_synced_at)}
                      {run && !run.ok ? <span className="text-bad"> · {run.error}</span> : run ? ` · ${run.rows_upserted} rows (${run.kind})` : ""}
                    </p>
                  )}
                  {missing.length > 0 && <p className="text-xs text-warn">Set {missing.join(", ")} first</p>}
                </div>
                <div className="flex flex-wrap items-start gap-2">
                  {!connected && c.how === "oauth" && missing.length === 0 && (
                    <a href={`/api/connect/${c.id}`} className="rounded-lg bg-accent px-3 py-2 text-sm font-medium text-white">Connect</a>
                  )}
                  {!connected && c.how === "lastfm" && missing.length === 0 && (
                    <ActionForm action={connectLastfm}>
                      <Submit>Connect</Submit>
                    </ActionForm>
                  )}
                  {!connected && c.how === "username" && (
                    <ActionForm action={connectLetterboxd} className="flex gap-2">
                      <input name="username" placeholder="username" required className="w-36" autoComplete="off" />
                      <Submit>Connect</Submit>
                    </ActionForm>
                  )}
                  {connected && c.id === "letterboxd" && (
                    <ActionForm action={importLetterboxd} className="flex items-center gap-2">
                      <input type="file" name="file" accept=".csv,text/csv" required className="w-48 p-1 text-xs" />
                      <Submit variant="ghost">Import diary.csv</Submit>
                    </ActionForm>
                  )}
                  {connected && (
                    <>
                      <ActionForm action={syncNow}>
                        <input type="hidden" name="id" value={c.id} />
                        <Submit variant="ghost">Sync now</Submit>
                      </ActionForm>
                      {c.id === "strava" && (
                        <ActionForm action={stravaWebhook}>
                          <Submit variant="ghost">Subscribe webhook</Submit>
                        </ActionForm>
                      )}
                      <form action={disconnectSource}>
                        <input type="hidden" name="id" value={c.id} />
                        <button className="rounded-lg px-3 py-2 text-sm text-muted hover:text-bad">Disconnect</button>
                      </form>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-xs text-muted">
          OAuth redirect URLs: <code>{siteUrl()}/api/connect/strava/callback</code> · <code>{siteUrl()}/api/connect/spotify/callback</code>
        </p>
        <p className="mt-1 text-xs text-muted">
          Spotify: developer.spotify.com/dashboard → your app → Settings → Redirect URIs. It must be https, or http://127.0.0.1:3000 locally (Spotify rejects
          &ldquo;localhost&rdquo;).
        </p>
      </Widget>

      <Widget title="Claude connector (MCP)">
        <p className="text-sm">In the Claude app: Settings → Connectors → Add custom connector, then paste:</p>
        <code className="mt-2 block break-all rounded-lg border border-line bg-panel-2 p-2 text-xs">{mcpUrl}</code>
        <p className="mt-3 text-sm text-muted">Authorized apps</p>
        <ul className="mt-1 flex flex-col gap-1 text-sm">
          {clients.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-2">
              <span className="truncate">{c.id.startsWith("https://") ? new URL(c.id).hostname : c.id}</span>
              <span className="flex items-center gap-2 text-xs text-muted">
                {ago(c.last)}
                <form action={revokeClient}>
                  <input type="hidden" name="client_id" value={c.id} />
                  <button className="text-bad hover:underline">Revoke</button>
                </form>
              </span>
            </li>
          ))}
        </ul>
        {!clients.length && <Empty>None yet.</Empty>}
      </Widget>

      <Widget title="API keys (Shortcuts, NFC, scripts)">
        <ActionForm action={createKey} className="flex flex-col gap-2">
          <input name="name" placeholder="e.g. iPhone Shortcuts" required />
          <div className="flex flex-wrap gap-3 text-sm">
            {[
              ["ingest", "write (log things)"],
              ["read", "read (widget)"],
              ["mcp", "MCP (Claude Code)"],
            ].map(([v, l]) => (
              <label key={v} className="flex items-center gap-1.5">
                <input type="checkbox" name="scopes" value={v} defaultChecked={v !== "mcp"} className="p-0" /> {l}
              </label>
            ))}
          </div>
          <Submit>Create key</Submit>
        </ActionForm>
        <ul className="mt-4 flex flex-col divide-y divide-line text-sm">
          {(keys.data ?? []).map((k) => (
            <li key={k.id} className={`flex items-center justify-between gap-2 py-2 ${k.revoked_at ? "opacity-50" : ""}`}>
              <div>
                <p>{k.name}</p>
                <p className="text-xs text-muted">
                  <code>{k.key_prefix}…</code> · {k.scopes.join(", ")} · used {ago(k.last_used_at)}
                </p>
              </div>
              {!k.revoked_at ? (
                <form action={revokeKey}>
                  <input type="hidden" name="id" value={k.id} />
                  <button className="text-xs text-bad hover:underline">Revoke</button>
                </form>
              ) : (
                <span className="text-xs text-muted">revoked</span>
              )}
            </li>
          ))}
        </ul>
      </Widget>

      <Widget title="Daily targets">
        <form action={saveTargets} className="grid grid-cols-2 gap-2 text-sm">
          {(
            [
              ["kcal", "Calories"],
              ["protein_g", "Protein (g)"],
              ["water_glasses", "Water (glasses)"],
              ["steps", "Steps"],
              ["sleep_min", "Sleep (min)"],
            ] as const
          ).map(([k, l]) => (
            <label key={k} className="flex flex-col gap-1">
              <span className="text-muted">{l}</span>
              <input name={k} type="number" min={0} defaultValue={targets[k]} />
            </label>
          ))}
          <div className="col-span-2">
            <Submit>Save targets</Submit>
          </div>
        </form>
      </Widget>

      <Widget title="Recent sync runs">
        <ul className="flex max-h-64 flex-col gap-1 overflow-auto text-xs tabular">
          {(runs.data ?? []).slice(0, 25).map((r, i) => (
            <li key={i} className="flex justify-between gap-2">
              <span>
                <span className={r.ok ? "text-good" : r.ok === false ? "text-bad" : "text-muted"}>●</span> {r.source_id} · {r.kind}
              </span>
              <span className="truncate text-muted">{r.ok === false ? r.error : `${r.rows_upserted} rows`} · {ago(r.started_at)}</span>
            </li>
          ))}
        </ul>
        {!runs.data?.length && <Empty>No syncs yet.</Empty>}
      </Widget>
    </div>
  );
}
