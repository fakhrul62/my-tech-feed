// Read queries used by the API.
import type { Env } from "./types.ts";

export type Filters = {
  kinds?: string[]; company?: string; category?: string; q?: string; min?: number;
  before?: string; limit?: number; commits?: boolean; buzz?: boolean; ids?: string[];
  src?: string[];   // source types, e.g. ["bluesky", "reddit"]
  any?: string[];   // match any of these phrases (watch topics)
};

const LIST_COLS = `i.id, i.company_id, i.kind, i.title, i.summary, i.url, i.image, i.published_at, i.created_at, i.importance, i.meta,
  c.name AS company_name, c.category AS category, c.website AS website, c.color AS color, COALESCE(LENGTH(i.content), 0) AS clen`;

function where(f: Filters) {
  const w: string[] = [];
  const p: unknown[] = [];
  if (f.ids?.length) { w.push(`i.id IN (${f.ids.map(() => "?").join(",")})`); p.push(...f.ids); }
  if (f.kinds?.length) { w.push(`i.kind IN (${f.kinds.map(() => "?").join(",")})`); p.push(...f.kinds); }
  else {
    if (!f.commits && !f.company && !f.ids) w.push("i.kind != 'commits'");
    if (f.buzz === false) w.push("i.kind != 'buzz'");
    // Social posts and status incidents live on the Social page, not the main feed.
    if (!f.company && !f.ids && !f.src?.length && !f.any?.length) w.push("i.kind NOT IN ('social', 'status')");
  }
  if (f.src?.length) { w.push(`(${f.src.map(() => "i.source_id LIKE ?").join(" OR ")})`); p.push(...f.src.map(x => x.replace(/[^a-z]/g, "") + ":%")); }
  if (f.any?.length) {
    const terms = f.any.map(t => t.trim()).filter(Boolean).slice(0, 20);
    w.push(`(${terms.map(() => "(i.title LIKE ? OR i.summary LIKE ?)").join(" OR ")})`);
    for (const t of terms) { const like = `%${t.replace(/[%_]/g, "")}%`; p.push(like, like); }
  }
  if (f.company) { w.push("i.company_id = ?"); p.push(f.company); }
  if (f.category) { w.push("c.category = ?"); p.push(f.category); }
  if (f.min) { w.push("i.importance >= ?"); p.push(f.min); }
  if (f.q) {
    const like = `%${f.q.replace(/[%_]/g, "")}%`;
    w.push("(i.title LIKE ? OR i.summary LIKE ? OR c.name LIKE ?)"); p.push(like, like, like);
  }
  return { w, p };
}

export async function listItems(env: Env, f: Filters) {
  const { w, p } = where(f);
  if (f.before) {
    const [ts, id] = f.before.split("~");
    w.push("(i.published_at < ? OR (i.published_at = ? AND i.id < ?))"); p.push(Number(ts), Number(ts), id || "");
  }
  const limit = Math.min(Math.max(f.limit || 48, 1), 100);
  const sql = `SELECT ${LIST_COLS} FROM items i LEFT JOIN companies c ON c.id = i.company_id
    ${w.length ? "WHERE " + w.join(" AND ") : ""} ORDER BY i.published_at DESC, i.id DESC LIMIT ?`;
  const rows = (await env.DB.prepare(sql).bind(...p, limit + 1).all()).results as Record<string, any>[];
  const more = rows.length > limit;
  const items = rows.slice(0, limit).map(parseMeta);
  const last = items[items.length - 1];
  return { items, next: more && last ? `${last.published_at}~${last.id}` : null };
}

export async function countNew(env: Env, f: Filters, since: number) {
  const { w, p } = where(f);
  // "New" means: found after `since`, and published recently (not an old post found on a first visit).
  w.push("i.created_at > ?", "i.published_at > ?"); p.push(since, since - 6 * 3600e3);
  const clause = "WHERE " + w.join(" AND ");
  const row = await env.DB.prepare(`SELECT COUNT(*) AS n FROM items i LEFT JOIN companies c ON c.id = i.company_id ${clause}`).bind(...p).first<{ n: number }>();
  const top = (await env.DB.prepare(`SELECT ${LIST_COLS} FROM items i LEFT JOIN companies c ON c.id = i.company_id ${clause} ORDER BY i.created_at DESC LIMIT 8`).bind(...p).all()).results.map(parseMeta);
  return { count: row?.n ?? 0, items: top };
}

export async function getItem(env: Env, id: string) {
  const row = await env.DB.prepare(`SELECT i.*, c.name AS company_name, c.category AS category, c.website AS website, c.color AS color
    FROM items i LEFT JOIN companies c ON c.id = i.company_id WHERE i.id = ?`).bind(id).first<Record<string, any>>();
  return row ? parseMeta(row) : null;
}

export async function listCompanies(env: Env) {
  const since = Date.now() - 864e5;
  const rows = await env.DB.prepare(`SELECT c.id, c.name, c.category, c.website, c.github, c.tier, c.color,
      (SELECT COUNT(*) FROM items i WHERE i.company_id = c.id AND i.published_at > ? AND i.kind NOT IN ('commits', 'social', 'status')) AS n24,
      (SELECT MAX(published_at) FROM items i WHERE i.company_id = c.id AND i.kind != 'commits') AS last_at,
      (SELECT COUNT(*) FROM sources s WHERE s.company_id = c.id AND s.enabled = 1) AS sources
    FROM companies c ORDER BY c.rowid`).bind(since).all<Record<string, any>>();
  return rows.results.map(r => ({ ...r, github: JSON.parse(r.github || "[]") }));
}

export async function getCompany(env: Env, id: string, from: number) {
  const c = await env.DB.prepare("SELECT * FROM companies WHERE id = ?").bind(id).first<Record<string, any>>();
  if (!c) return null;
  const sources = (await env.DB.prepare(`SELECT id, kind, target, label, interval_min, last_checked, last_ok, last_error, fail_count, item_count, next_check
    FROM sources WHERE company_id = ? AND enabled = 1 ORDER BY kind, label`).bind(id).all()).results;
  const days = (await env.DB.prepare(`SELECT CAST((published_at - ?) / 86400000 AS INTEGER) AS d, COUNT(*) AS n
    FROM items WHERE company_id = ? AND published_at >= ? AND kind != 'commits' GROUP BY d`).bind(from, id, from).all<{ d: number; n: number }>()).results;
  const daily = Array.from({ length: 14 }, (_, d) => days.find(x => x.d === d)?.n ?? 0);
  return { ...c, github: JSON.parse(c.github || "[]"), sources, daily };
}

export async function stats(env: Env, from: number) {
  const base = "FROM items WHERE published_at >= ? AND kind NOT IN ('commits', 'social', 'status')";
  const [tot, top, kinds, run, health] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) AS total, COALESCE(SUM(importance = 3), 0) AS big, COUNT(DISTINCT company_id) AS companies ${base}`).bind(from),
    env.DB.prepare(`SELECT i.company_id AS id, c.name, c.color, COUNT(*) AS n FROM items i JOIN companies c ON c.id = i.company_id
      WHERE i.published_at >= ? AND i.kind NOT IN ('commits', 'social', 'status') GROUP BY i.company_id ORDER BY n DESC LIMIT 6`).bind(from),
    env.DB.prepare(`SELECT kind, COUNT(*) AS n ${base} GROUP BY kind`).bind(from),
    env.DB.prepare("SELECT * FROM runs WHERE finished_at IS NOT NULL ORDER BY id DESC LIMIT 1"),
    env.DB.prepare(`SELECT COUNT(*) AS total, COALESCE(SUM(last_error IS NOT NULL), 0) AS failing, COALESCE(SUM(last_ok IS NULL AND last_error IS NULL), 0) AS waiting,
      COALESCE(SUM(last_ok IS NOT NULL AND last_error IS NULL), 0) AS ok FROM sources WHERE enabled = 1`),
  ]);
  return {
    today: tot.results[0], top: top.results, kinds: Object.fromEntries((kinds.results as any[]).map(k => [k.kind, k.n])),
    lastRun: run.results[0] ?? null, sources: health.results[0], now: Date.now(),
  };
}

export async function listSources(env: Env) {
  return (await env.DB.prepare(`SELECT s.id, s.company_id, c.name AS company_name, c.category, s.kind, s.target, s.label, s.interval_min,
      s.next_check, s.last_checked, s.last_ok, s.last_error, s.fail_count, s.item_count
    FROM sources s LEFT JOIN companies c ON c.id = s.company_id WHERE s.enabled = 1 ORDER BY c.rowid, s.kind`).all()).results;
}

function parseMeta<T extends Record<string, any>>(r: T): T {
  if (typeof r.meta === "string") { try { (r as any).meta = JSON.parse(r.meta); } catch { (r as any).meta = null; } }
  return r;
}

// Headlines: the biggest updates since `from`, ranked by a significance score.
// Signals: importance, company tier, launch wording, Hacker News points for the same story
// (or that company the same day), and Hugging Face likes for models. One spot per company.
const LAUNCH_WORDS = /\b(introduc\w*|launch\w*|announc\w*|unveil\w*|releas\w*|now available|general availability|open[- ]sourc\w*|meet )\b/i;
const normUrl = (u: string | null) => (u || "").toLowerCase().replace(/^https?:\/\/(www\.)?/, "").replace(/[?#].*$/, "").replace(/\/+$/, "");

export async function headlines(env: Env, from: number, n = 6) {
  const now = Date.now();
  const span = Math.max(now - from, 3600e3);
  const cands = (await env.DB.prepare(`SELECT ${LIST_COLS}, c.tier AS tier FROM items i LEFT JOIN companies c ON c.id = i.company_id
    WHERE i.published_at >= ? AND i.kind NOT IN ('commits', 'buzz', 'social', 'status') AND i.importance >= 2
    ORDER BY i.importance DESC, i.published_at DESC LIMIT 500`).bind(from).all()).results as Record<string, any>[];
  const buzz = (await env.DB.prepare(`SELECT company_id, url, meta, published_at FROM items WHERE kind = 'buzz' AND published_at >= ?`)
    .bind(from - 2 * 864e5).all()).results as { company_id: string; url: string; meta: string; published_at: number }[];

  const byUrl = new Map<string, number>();
  const byCompanyDay = new Map<string, number>();
  for (const b of buzz) {
    const pts = Number(JSON.parse(b.meta || "{}").points) || 0;
    const u = normUrl(b.url);
    if (u) byUrl.set(u, Math.max(byUrl.get(u) || 0, pts));
    const k = `${b.company_id}|${Math.floor(b.published_at / 864e5)}`;
    byCompanyDay.set(k, Math.max(byCompanyDay.get(k) || 0, pts));
  }

  const scored = cands.map(raw => {
    const it = parseMeta(raw);
    const why: string[] = [];
    let s = it.importance === 3 ? 50 : 15;
    const frontier = /^Frontier labs/.test(it.category || "");
    if (frontier) s += 15;
    if (it.tier === 1) s += 10;
    if (it.kind === "model") { s += 12; why.push("New model"); }
    if ((it.kind === "blog" || it.kind === "video") && LAUNCH_WORDS.test(it.title)) { s += 14; why.push("Launch"); }
    if (it.kind === "release") { if (it.importance === 3) { s += 10; why.push("Major release"); } else s -= 8; }
    const direct = byUrl.get(normUrl(it.url)) || 0;
    const sameDay = byCompanyDay.get(`${it.company_id}|${Math.floor(it.published_at / 864e5)}`) || 0;
    if (direct) { s += Math.min(80, direct / 8); why.push(`${direct} points on Hacker News`); }
    else if (sameDay >= 100) { s += Math.min(30, sameDay / 20); why.push("Being discussed on Hacker News"); }
    const likes = Number(it.meta?.likes) || 0;
    if (likes) { s += Math.min(45, 9 * Math.log10(likes + 1)); if (likes >= 100) why.push(`${likes.toLocaleString()} likes on Hugging Face`); }
    s += 12 * Math.max(0, 1 - (now - it.published_at) / span); // fresher wins ties
    return { ...it, score: Math.round(s), why } as Record<string, any> & { score: number; why: string[] };
  }).sort((a, b) => b.score - a.score);

  const seen = new Set<string>();
  const top = [];
  for (const it of scored) {
    const key = it.company_id || it.id;
    if (seen.has(key)) continue;
    seen.add(key);
    top.push(it);
    if (top.length >= n) break;
  }
  return { items: top, now };
}

// Counts for the Social page: posts per platform since `from`, and which sources are set up.
export async function socialSummary(env: Env, from: number) {
  const [posts, sources] = await env.DB.batch([
    env.DB.prepare(`SELECT substr(source_id, 1, instr(source_id, ':') - 1) AS platform, COUNT(*) AS n FROM items
      WHERE kind IN ('social', 'status') AND published_at >= ? GROUP BY platform`).bind(from),
    env.DB.prepare(`SELECT kind, COUNT(*) AS total, COALESCE(SUM(last_error IS NOT NULL), 0) AS failing FROM sources
      WHERE enabled = 1 AND kind IN ('bluesky', 'mastodon', 'reddit', 'status') GROUP BY kind`),
  ]);
  return {
    posts: Object.fromEntries((posts.results as any[]).map(r => [r.platform, r.n])),
    sources: Object.fromEntries((sources.results as any[]).map(r => [r.kind, { total: r.total, failing: r.failing }])),
    reddit: !!(env.REDDIT_CLIENT_ID && env.REDDIT_CLIENT_SECRET),
  };
}
