// RSS / Atom blogs and YouTube channels. Conditional requests (ETag / Last-Modified) keep this cheap.
import type { Ctx, FetchResult, Source } from "../types.ts";
import { parseFeed } from "../lib/feed.ts";
import { hashId } from "../lib/text.ts";
import { importance, kindFromUrl } from "../lib/classify.ts";

const UA = "Mozilla/5.0 (compatible; my-feed/1.0; personal feed reader)";

export async function fetchFeed(src: Source, ctx: Ctx): Promise<FetchResult> {
  const url = src.kind === "youtube" ? `https://www.youtube.com/feeds/videos.xml?channel_id=${src.target}` : src.target;
  const headers: Record<string, string> = { "user-agent": UA, accept: "application/rss+xml, application/atom+xml, application/xml;q=0.9, */*;q=0.8" };
  if (src.etag) headers["if-none-match"] = src.etag;
  if (src.last_modified) headers["if-modified-since"] = src.last_modified;
  const res = await fetch(url, { headers, redirect: "follow", signal: AbortSignal.timeout(10000) });
  if (res.status === 304) return { items: [], notModified: true, subrequests: 1 };
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = (await res.text()).slice(0, 1_500_000);
  const entries = parseFeed(text, res.url || url);
  if (!entries.length && !/<(rss|feed)/i.test(text)) throw new Error("Not a feed any more");
  const firstRun = src.last_ok === null;
  // Status pages: keep incidents, skip scheduled maintenance notices.
  const kept = src.kind === "status"
    ? entries.filter(e => !/scheduled maintenance|maintenance window|\bmaintenance\b/i.test(e.title + " " + e.summary) && !/\bon \d{4}-\d{2}-\d{2}$/.test(e.title))
    : entries;
  const items = kept.slice(0, firstRun ? 12 : 40).map(e => {
    const kind = src.kind === "status" ? "status" : src.kind === "youtube" ? "video" : kindFromUrl(e.url, "blog");
    return {
      id: `${src.kind === "youtube" ? "yt" : src.kind === "status" ? "status" : "rss"}-${hashId(src.id + "|" + e.guid)}`,
      kind, title: e.title, summary: e.summary, content: e.content || undefined, content_type: e.content ? ("html" as const) : undefined,
      url: e.url, image: e.image, published_at: e.published ?? Date.now(),
      importance: kind === "status" ? (2 as const) : /\/shorts\//.test(e.url) ? (1 as const) : importance(kind, e.title, ctx.company),
    };
  });
  return { items, etag: res.headers.get("etag"), lastModified: res.headers.get("last-modified"), subrequests: 1 };
}
