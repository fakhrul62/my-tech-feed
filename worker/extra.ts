// Extra content for an update's page. Everything is fetched for the item's own stored URL
// (never an arbitrary URL), and cached in the extras table.
import type { Env } from "./types.ts";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
// How long each kind of extra stays fresh.
const TTL: Record<string, number> = { article: 30 * 864e5, readme: 864e5, commits: 3600e3, comments: 15 * 60e3 };
export const PARTS = Object.keys(TTL);

type Row = { id: string; kind: string; url: string | null; title: string; meta: string | null };

async function itemRow(env: Env, id: string) {
  return env.DB.prepare("SELECT id, kind, url, title, meta FROM items WHERE id = ?").bind(id).first<Row>();
}

// The original page, passed through untouched for the browser's reader view to clean up.
// Served as an inert download (not HTML) so nothing in it can run on this site.
export async function pageProxy(env: Env, id: string): Promise<Response> {
  const it = await itemRow(env, id);
  if (!it?.url || !/^https?:\/\//.test(it.url)) return Response.json({ error: "No page for this update" }, { status: 404 });
  let res: Response;
  try {
    res = await fetch(it.url, { headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8", "accept-language": "en-US,en;q=0.8" }, redirect: "follow", signal: AbortSignal.timeout(10000) });
  } catch {
    return Response.json({ error: "The site didn't answer in time" }, { status: 504 });
  }
  if (!res.ok) return Response.json({ error: `The site answered ${res.status}` }, { status: 502 });
  const type = res.headers.get("content-type") || "";
  if (!/html|xml|text\/plain/i.test(type)) return Response.json({ error: "Not a web page" }, { status: 415 });
  return new Response(res.body, {
    headers: {
      "content-type": "application/octet-stream",
      "content-disposition": "attachment",
      "x-content-type-options": "nosniff",
      "content-security-policy": "sandbox; default-src 'none'",
      "x-final-url": res.url || it.url,
      "x-charset": type.match(/charset=([\w-]+)/i)?.[1] || "",
      "cache-control": "private, max-age=3600",
    },
  });
}

export async function getExtra(env: Env, id: string, part: string): Promise<Response> {
  if (!PARTS.includes(part)) return Response.json({ error: "Unknown part" }, { status: 400 });
  const cached = await env.DB.prepare("SELECT body, fetched_at FROM extras WHERE item_id = ? AND part = ?").bind(id, part).first<{ body: string; fetched_at: number }>();
  if (cached && Date.now() - cached.fetched_at < TTL[part]) return json({ body: cached.body, cached: true });
  if (part === "article") return Response.json({ error: "Not cached yet" }, { status: 404 });

  const it = await itemRow(env, id);
  if (!it) return Response.json({ error: "Not found" }, { status: 404 });
  let body: string | null = null;
  try {
    if (part === "readme") body = await readme(env, it);
    else if (part === "commits") body = await commits(env, it);
    else if (part === "comments") body = await comments(it);
  } catch (e) {
    if (cached) return json({ body: cached.body, cached: true, stale: true });
    return Response.json({ error: String((e as Error).message || e) }, { status: 502 });
  }
  if (body === null) return Response.json({ error: "Nothing to show" }, { status: 404 });
  await env.DB.prepare("INSERT INTO extras (item_id, part, body, fetched_at) VALUES (?, ?, ?, ?) ON CONFLICT(item_id, part) DO UPDATE SET body = excluded.body, fetched_at = excluded.fetched_at")
    .bind(id, part, body, Date.now()).run();
  return json({ body, cached: false });
}

// The browser sends back the article it extracted, so the next visit is instant.
export async function saveArticle(env: Env, id: string, req: Request): Promise<Response> {
  const text = await req.text();
  if (text.length > 400_000) return Response.json({ error: "Too large" }, { status: 413 });
  try { JSON.parse(text); } catch { return Response.json({ error: "Bad JSON" }, { status: 400 }); }
  const it = await itemRow(env, id);
  if (!it) return Response.json({ error: "Not found" }, { status: 404 });
  await env.DB.prepare("INSERT INTO extras (item_id, part, body, fetched_at) VALUES (?, 'article', ?, ?) ON CONFLICT(item_id, part) DO UPDATE SET body = excluded.body, fetched_at = excluded.fetched_at")
    .bind(id, text, Date.now()).run();
  return Response.json({ ok: true });
}

const json = (v: unknown) => new Response(JSON.stringify(v), { headers: { "content-type": "application/json", "cache-control": "private, max-age=60" } });

function gh(env: Env, accept = "application/vnd.github+json") {
  const h: Record<string, string> = { accept, "user-agent": "my-feed", "x-github-api-version": "2022-11-28" };
  if (env.GITHUB_TOKEN) h.authorization = `Bearer ${env.GITHUB_TOKEN}`;
  return h;
}

// README of a new GitHub repo, or the model card of a Hugging Face model. Returns JSON {md, base}.
async function readme(env: Env, it: Row): Promise<string | null> {
  if (it.kind === "model" && it.url?.startsWith("https://huggingface.co/")) {
    const id = it.url.slice("https://huggingface.co/".length);
    const r = await fetch(`https://huggingface.co/${id}/raw/main/README.md`, { headers: { "user-agent": "my-feed" }, signal: AbortSignal.timeout(10000) });
    if (!r.ok) return null;
    const md = (await r.text()).replace(/^---\n[\s\S]*?\n---\n?/, "").slice(0, 120_000);
    return JSON.stringify({ md, base: `https://huggingface.co/${id}/resolve/main/` });
  }
  const repo = (it.meta ? JSON.parse(it.meta).repo : null) || it.url?.match(/github\.com\/([^/]+\/[^/#?]+)/)?.[1];
  if (!repo) return null;
  const r = await fetch(`https://api.github.com/repos/${repo}/readme`, { headers: gh(env, "application/vnd.github.raw"), signal: AbortSignal.timeout(10000) });
  if (!r.ok) return null;
  return JSON.stringify({ md: (await r.text()).slice(0, 120_000), base: `https://github.com/${repo}/raw/HEAD/` });
}

// Recent commits on the main branch of the repos in a "pushes" item. Returns JSON [{repo, commits:[...]}].
async function commits(env: Env, it: Row): Promise<string | null> {
  const repos = Object.keys((it.meta ? JSON.parse(it.meta).repos : null) || {}).slice(0, 3);
  if (!repos.length) return null;
  const out = await Promise.all(repos.map(async repo => {
    const r = await fetch(`https://api.github.com/repos/${repo}/commits?per_page=6`, { headers: gh(env), signal: AbortSignal.timeout(10000) });
    if (!r.ok) return { repo, commits: [] };
    const list = (await r.json()) as any[];
    return {
      repo,
      commits: list.map(c => ({
        sha: String(c.sha).slice(0, 7), url: c.html_url, message: String(c.commit?.message || "").slice(0, 600),
        author: c.author?.login || c.commit?.author?.name || "", date: Date.parse(c.commit?.author?.date || "") || null,
      })),
    };
  }));
  return JSON.stringify(out);
}

// Top Hacker News comments for a discussion item. Returns JSON [{author, html, at, replies}].
async function comments(it: Row): Promise<string | null> {
  const id = it.id.startsWith("hn-") ? it.id.slice(3) : null;
  if (!id) return null;
  const r = await fetch(`https://hn.algolia.com/api/v1/items/${id}`, { headers: { "user-agent": "my-feed" }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) return null;
  const data = (await r.json()) as { children?: any[] };
  const count = (n: any): number => (n.children || []).reduce((a: number, c: any) => a + 1 + count(c), 0);
  const top = (data.children || []).filter(c => c.text && c.author)
    .map(c => ({ author: c.author, html: String(c.text).slice(0, 4000), at: (c.created_at_i || 0) * 1000, replies: count(c) }))
    .sort((a, b) => b.replies - a.replies).slice(0, 8);
  return JSON.stringify(top);
}
