// Page watcher: finds links to individual posts on a company's news/blog index page.
// Used for companies that publish no RSS feed. A new link on the page = a new post.
import { decodeEntities, humanizeSlug, stripTags } from "./text.ts";

const SECTIONS = new Set([
  "news", "blog", "blogs", "research", "posts", "post", "updates", "changelog", "newsroom", "engineering",
  "articles", "article", "press", "stories", "insights", "index", "releases", "announcements", "journal", "publications",
]);
const SKIP = /^(page|tag|tags|category|categories|author|authors|archive|all|rss|feed|search|subscribe|topics?|type|filter|latest|events?|careers?|jobs?|about|contact|privacy|terms|legal|login|signup|press-kit|media-kit)$/i;

export type PageLink = { url: string; title: string };

function slugish(seg: string): boolean {
  return /^[\p{L}\p{N}][\p{L}\p{N}\-_.%]{4,}$/u.test(seg) && !/^\d+$/.test(seg) && !SKIP.test(seg);
}

function normHost(h: string) { return h.replace(/^www\./, "").toLowerCase(); }

export function extractLinks(html: string, pageUrl: string): PageLink[] {
  const base = new URL(pageUrl);
  const listPath = base.pathname.replace(/\/+$/, "");
  const found = new Map<string, string>();
  for (const m of html.matchAll(/<a\b[^>]*?href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let u: URL;
    try { u = new URL(decodeEntities(m[1]), base); } catch { continue; }
    if (!/^https?:$/.test(u.protocol) || normHost(u.host) !== normHost(base.host)) continue;
    const path = u.pathname.replace(/\/+$/, "");
    if (path === listPath || !path) continue;
    const segs = path.split("/").filter(Boolean);
    const last = segs[segs.length - 1];
    let ok = false;
    if (listPath && path.startsWith(listPath + "/")) {
      const rest = path.slice(listPath.length + 1).split("/");
      ok = rest.length <= 2 && slugish(rest[rest.length - 1]) && !SKIP.test(rest[0]);
    } else {
      const s = /^[a-z]{2}(-[a-z]{2})?$/i.test(segs[0]) ? segs.slice(1) : segs; // /en/news/slug
      ok = s.length === 2 && SECTIONS.has(s[0].toLowerCase()) && slugish(s[1]);
    }
    if (!ok || !last) continue;
    const href = u.origin + u.pathname;
    const inner = m[2];
    const heading = inner.match(/<h\d[^>]*>([\s\S]*?)<\/h\d>/i)?.[1];
    let title = stripTags(heading || inner).slice(0, 220);
    if (title.length < 4 || /^(read more|learn more|more|continue reading|view|see more)$/i.test(title)) title = "";
    const prev = found.get(href);
    if (prev === undefined || (!prev && title) || (title && prev && title.length > prev.length && title.length < 160)) found.set(href, title);
  }
  return [...found].map(([url, title]) => ({ url, title: title || humanizeSlug(url.split("/").filter(Boolean).pop() || url) }));
}

// Reads a post page's metadata (title, description, date, image) from its <head>.
export function pageMeta(html: string): { title?: string; description?: string; published?: number; image?: string } {
  const meta = (key: string) => {
    const re1 = new RegExp(`<meta[^>]+(?:property|name|itemprop)=["']${key}["'][^>]*content=["']([^"']*)["']`, "i");
    const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name|itemprop)=["']${key}["']`, "i");
    const v = html.match(re1)?.[1] ?? html.match(re2)?.[1];
    return v ? decodeEntities(v).trim() : undefined;
  };
  const date = meta("article:published_time") || meta("datePublished") || meta("og:published_time") || meta("date") ||
    html.match(/"datePublished"\s*:\s*"([^"]+)"/)?.[1] || html.match(/<time[^>]*datetime=["']([^"']+)["']/i)?.[1];
  const t = date ? Date.parse(date) : NaN;
  return {
    title: meta("og:title") || meta("twitter:title") || stripTags(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "") || undefined,
    description: meta("og:description") || meta("description") || meta("twitter:description"),
    published: Number.isFinite(t) ? t : undefined,
    image: meta("og:image") || meta("twitter:image"),
  };
}
