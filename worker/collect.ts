// The collector. Runs every minute: picks the sources that are due, fetches them,
// stores new items and schedules each source's next check.
import type { Company, Ctx, Env, FetchResult, NewItem, Source } from "./types.ts";
import { fetchGithub, summarizePushes } from "./sources/github.ts";
import { fetchFeed } from "./sources/feeds.ts";
import { fetchHF } from "./sources/hf.ts";
import { fetchPage } from "./sources/page.ts";
import { fetchHN } from "./sources/hn.ts";
import { fetchBluesky, fetchMastodon, fetchReddit } from "./sources/social.ts";

const FETCHERS: Record<string, (s: Source, c: Ctx) => Promise<FetchResult>> = {
  github: fetchGithub, rss: fetchFeed, youtube: fetchFeed, hf: fetchHF, page: fetchPage, hn: fetchHN,
  status: fetchFeed, bluesky: fetchBluesky, mastodon: fetchMastodon, reddit: fetchReddit,
};
const SUBREQUEST_BUDGET = 46; // free plan limit is 50 outside requests per run
// Per-run caps for sites that rate-limit bursts (YouTube answers 503 when hit too often).
const KIND_CAP: Record<string, number> = { youtube: 2, page: 8, mastodon: 3, bluesky: 8 };
const CONCURRENCY = 6;
const DAY = 864e5;

export type RunSummary = { checked: number; newItems: number; errors: { source: string; error: string }[]; ms: number };

export async function collect(env: Env, opts: { limit?: number; sourceIds?: string[] } = {}): Promise<RunSummary> {
  const t0 = Date.now();
  const run = await env.DB.prepare("INSERT INTO runs (started_at) VALUES (?) RETURNING id").bind(t0).first<{ id: number }>();
  const companies = (await env.DB.prepare("SELECT * FROM companies").all<Company>()).results;
  const byId = new Map(companies.map(c => [c.id, c]));
  const limit = opts.limit ?? Number(env.BATCH_SIZE || 25);

  const due = opts.sourceIds?.length
    ? (await env.DB.prepare(`SELECT * FROM sources WHERE id IN (${opts.sourceIds.map(() => "?").join(",")})`).bind(...opts.sourceIds).all<Source>()).results
    // Without a GitHub token, leave GitHub sources alone (instead of failing and backing them off).
    : pick((await env.DB.prepare(`SELECT * FROM sources WHERE enabled = 1 AND next_check <= ? ${env.GITHUB_TOKEN ? "" : "AND kind != 'github'"} ${env.REDDIT_CLIENT_ID && env.REDDIT_CLIENT_SECRET ? "" : "AND kind != 'reddit'"} ORDER BY next_check LIMIT ?`).bind(t0, limit * 4).all<Source>()).results, limit);

  const budget = { left: SUBREQUEST_BUDGET };
  const summary: RunSummary = { checked: 0, newItems: 0, errors: [], ms: 0 };
  let next = 0;

  async function worker() {
    while (next < due.length) {
      const src = due[next++];
      if (budget.left < 2) return;
      budget.left--;
      const company = src.company_id ? byId.get(src.company_id) ?? null : null;
      const now = Date.now();
      try {
        const fetcher = FETCHERS[src.kind];
        if (!fetcher) throw new Error(`Unknown source kind ${src.kind}`);
        const res = await fetcher(src, { env, company, companies, budget });
        budget.left -= Math.max(0, res.subrequests - 1);
        const added = res.notModified ? 0 : await store(env, src, res.items, now);
        summary.newItems += added;
        const jitter = Math.round(src.interval_min * 60000 * (0.9 + Math.random() * 0.2));
        await env.DB.prepare(
          `UPDATE sources SET last_checked = ?, last_ok = ?, last_error = NULL, fail_count = 0, next_check = ?,
             etag = COALESCE(?, etag), last_modified = COALESCE(?, last_modified), state = COALESCE(?, state), item_count = item_count + ? WHERE id = ?`,
        ).bind(now, now, now + jitter, res.etag ?? null, res.lastModified ?? null, res.state === undefined ? null : JSON.stringify(res.state), added, src.id).run();
      } catch (e) {
        const msg = String((e as Error)?.message || e).slice(0, 300);
        summary.errors.push({ source: src.id, error: msg });
        // Back off: double the wait for each failure in a row, at most one day.
        const wait = Math.min(src.interval_min * 60000 * 2 ** Math.min(src.fail_count + 1, 6), DAY);
        await env.DB.prepare("UPDATE sources SET last_checked = ?, last_error = ?, fail_count = fail_count + 1, next_check = ? WHERE id = ?")
          .bind(now, msg, now + wait, src.id).run();
      }
      summary.checked++;
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  // Once an hour, drop low-value items older than 30 days to keep the database small.
  if (new Date(t0).getUTCMinutes() === 0) {
    await env.DB.prepare("DELETE FROM items WHERE kind IN ('commits','buzz') AND published_at < ?").bind(t0 - 30 * DAY).run();
    await env.DB.prepare("DELETE FROM runs WHERE started_at < ?").bind(t0 - 2 * DAY).run();
    await env.DB.prepare("DELETE FROM extras WHERE fetched_at < ?").bind(t0 - 30 * DAY).run();
  }
  summary.ms = Date.now() - t0;
  await env.DB.prepare("UPDATE runs SET finished_at = ?, checked = ?, new_items = ?, errors = ? WHERE id = ?")
    .bind(Date.now(), summary.checked, summary.newItems, summary.errors.length, run?.id ?? 0).run();
  return summary;
}

// Takes the most overdue sources, respecting the per-kind caps.
function pick(rows: Source[], limit: number): Source[] {
  const used: Record<string, number> = {};
  const out: Source[] = [];
  for (const s of rows) {
    if (out.length >= limit) break;
    const cap = KIND_CAP[s.kind];
    if (cap !== undefined && (used[s.kind] || 0) >= cap) continue;
    used[s.kind] = (used[s.kind] || 0) + 1;
    out.push(s);
  }
  return out;
}

// Saves items, returns how many were new.
async function store(env: Env, src: Source, items: NewItem[], now: number): Promise<number> {
  if (!items.length) return 0;
  const db = env.DB;
  const commitIds = items.filter(i => i.merge === "commits").map(i => i.id);
  const existing = new Map<string, { meta: string | null; created_at: number }>();
  if (commitIds.length) {
    const rows = await db.prepare(`SELECT id, meta, created_at FROM items WHERE id IN (${commitIds.map(() => "?").join(",")})`).bind(...commitIds).all<{ id: string; meta: string | null; created_at: number }>();
    for (const r of rows.results) existing.set(r.id, r);
  }
  const stmts: D1PreparedStatement[] = [];
  for (let it of items) {
    if (it.merge === "commits" && existing.has(it.id)) {
      const old = JSON.parse(existing.get(it.id)!.meta || "{}");
      const ev = new Map<string, [string, string, number]>((old.ev || []).map((e: [string, string, number]) => [e[0], e]));
      for (const e of (it.meta?.ev as [string, string, number][]) || []) ev.set(e[0], e);
      it = { id: it.id, ...summarizePushes(String(it.meta?.org || src.target), [...ev.values()], it.published_at) };
    }
    const published = Math.min(it.published_at || now, now);
    const row = [
      it.id, it.company_id ?? src.company_id, src.id, it.kind, it.title.slice(0, 300), it.summary?.slice(0, 600) ?? null,
      it.content ?? null, it.content_type ?? null, it.url ?? null, it.image ?? null, published, now, it.importance,
      it.meta ? JSON.stringify(it.meta) : null,
    ];
    const insert = "INSERT INTO items (id, company_id, source_id, kind, title, summary, content, content_type, url, image, published_at, created_at, importance, meta) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)";
    if (it.merge === "commits") {
      stmts.push(db.prepare(`${insert} ON CONFLICT(id) DO UPDATE SET title = excluded.title, summary = excluded.summary, url = excluded.url, published_at = MAX(items.published_at, excluded.published_at), meta = excluded.meta`).bind(...row));
    } else if (it.merge === "meta") {
      stmts.push(db.prepare(`${insert} ON CONFLICT(id) DO UPDATE SET summary = excluded.summary, meta = excluded.meta, importance = MAX(items.importance, excluded.importance)`).bind(...row));
    } else {
      stmts.push(db.prepare(`${insert} ON CONFLICT(id) DO NOTHING`).bind(...row));
    }
  }
  // Count how many ids were really new before writing.
  const ids = items.map(i => i.id);
  const known = new Set<string>();
  for (let i = 0; i < ids.length; i += 80) {
    const part = ids.slice(i, i + 80);
    const r = await db.prepare(`SELECT id FROM items WHERE id IN (${part.map(() => "?").join(",")})`).bind(...part).all<{ id: string }>();
    for (const x of r.results) known.add(x.id);
  }
  await db.batch(stmts);
  return new Set(ids.filter(id => !known.has(id))).size;
}
