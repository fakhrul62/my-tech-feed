// A small, fast RSS / Atom parser (regex based, no DOM). Good enough for blog and YouTube feeds,
// and cheap on CPU, which matters on the Workers free plan.
import { clip, decodeEntities, parseDate, stripTags, unCdata } from "./text.ts";

export type FeedEntry = {
  guid: string;
  title: string;
  url: string;
  published: number | null;
  summary: string;
  content: string; // HTML, may be empty
  image?: string;
};

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function tag(block: string, name: string): string | null {
  const m = block.match(new RegExp(`<${esc(name)}(?:\\s[^>]*)?>([\\s\\S]*?)</${esc(name)}>`, "i"));
  return m ? unCdata(m[1]).trim() : null;
}

function atomLink(block: string): string | null {
  let fallback: string | null = null;
  for (const m of block.matchAll(/<link\b([^>]*)\/?>/gi)) {
    const attrs = m[1];
    const href = attrs.match(/href=["']([^"']+)["']/i)?.[1];
    if (!href) continue;
    const rel = attrs.match(/rel=["']([^"']+)["']/i)?.[1];
    if (!rel || rel === "alternate") return decodeEntities(href);
    fallback ??= decodeEntities(href);
  }
  return fallback;
}

export function parseFeed(xml: string, baseUrl?: string): FeedEntry[] {
  const out: FeedEntry[] = [];
  const blocks = xml.match(/<(item|entry)\b[\s\S]*?<\/(item|entry)>/gi) || [];
  for (const b of blocks.slice(0, 60)) {
    const title = stripTags(decodeEntities(tag(b, "title") || ""));
    let url = tag(b, "link");
    if (!url || url.includes("<") || !/^https?:|^\//.test(url)) url = atomLink(b);
    if (url) url = decodeEntities(url.trim());
    if (url && baseUrl) { try { url = new URL(url, baseUrl).href; } catch {} }
    const guid = (tag(b, "guid") || tag(b, "id") || url || title).trim();
    const published = parseDate(tag(b, "pubDate") || tag(b, "published") || tag(b, "dc:date") || tag(b, "updated"));
    const content = tag(b, "content:encoded") || tag(b, "content") || "";
    const desc = tag(b, "description") || tag(b, "summary") || tag(b, "media:description") || "";
    const summary = clip(stripTags(decodeEntities(desc || content)), 320);
    const image =
      b.match(/<media:thumbnail[^>]*url=["']([^"']+)["']/i)?.[1] ||
      b.match(/<enclosure[^>]*type=["']image[^"']*["'][^>]*url=["']([^"']+)["']/i)?.[1] ||
      b.match(/<enclosure[^>]*url=["']([^"']+\.(?:jpe?g|png|webp|gif))["']/i)?.[1];
    if (!title && !url) continue;
    out.push({
      guid, title: title || "Untitled", url: url || "", published, summary,
      content: decodeEntities(content).slice(0, 40000), image: image ? decodeEntities(image) : undefined,
    });
  }
  return out;
}
