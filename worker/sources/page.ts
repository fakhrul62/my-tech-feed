// Page watcher for companies without RSS: remembers the post links on a news page,
// and when a new one appears, reads that post's title, description and date.
import type { Ctx, FetchResult, NewItem, Source } from "../types.ts";
import { extractLinks, pageMeta } from "../lib/extract.ts";
import { clip, hashId } from "../lib/text.ts";
import { importance, kindFromUrl } from "../lib/classify.ts";

const UA = "Mozilla/5.0 (compatible; my-feed/1.0; personal feed reader)";
const MAX_DETAILS = 3; // extra requests per run for new posts

export async function fetchPage(src: Source, ctx: Ctx): Promise<FetchResult> {
  const headers: Record<string, string> = { "user-agent": UA, accept: "text/html" };
  if (src.etag) headers["if-none-match"] = src.etag;
  const res = await fetch(src.target, { headers, redirect: "follow", signal: AbortSignal.timeout(15000) });
  if (res.status === 304) return { items: [], notModified: true, subrequests: 1 };
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const html = (await res.text()).slice(0, 3_000_000);
  const links = extractLinks(html, res.url || src.target);
  if (!links.length) throw new Error("No post links found on the page");

  const seen: string[] = src.state ? (JSON.parse(src.state).seen || []) : [];
  const seenSet = new Set(seen);
  let subrequests = 1;
  const items: NewItem[] = [];

  // First visit: remember every link, and add only the newest few posts that carry a real date.
  const first = src.last_ok === null;
  const fresh = first ? links.slice(0, MAX_DETAILS) : links.filter(l => !seenSet.has(l.url));
  for (const [i, l] of fresh.slice(0, 10).entries()) {
    let title = l.title, summary = "", published = Date.now(), image: string | undefined;
    if (i < MAX_DETAILS && ctx.budget.left > 1) {
      ctx.budget.left--; subrequests++;
      try {
        const r = await fetch(l.url, { headers: { "user-agent": UA, accept: "text/html" }, redirect: "follow", signal: AbortSignal.timeout(8000) });
        if (r.ok) {
          const m = pageMeta((await r.text()).slice(0, 400_000));
          if (m.title && m.title.length > 3) title = m.title.replace(/\s*[|\-–]\s*[^|\-–]{2,40}$/, "").trim() || m.title;
          summary = m.description ? clip(m.description, 320) : "";
          // On later visits only trust a recent page date; an old date means the post was just re-linked.
          if (m.published && (first || Date.now() - m.published < 7 * 864e5)) published = m.published;
          else if (first) continue;
          image = m.image;
        }
      } catch { if (first) continue; }
    } else if (first) continue;
    const kind = kindFromUrl(l.url, "blog");
    items.push({
      id: `page-${hashId(l.url)}`, kind, title: clip(title, 200), summary, url: l.url, image,
      published_at: Math.min(published, Date.now()), importance: importance(kind, title, ctx.company),
    });
  }
  const next = [...links.map(l => l.url), ...seen.filter(u => !links.some(l => l.url === u))].slice(0, 400);
  return { items, etag: res.headers.get("etag"), state: { seen: next }, subrequests };
}
