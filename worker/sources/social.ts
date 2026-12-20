// Social sources: Bluesky accounts, Mastodon hashtag timelines and Reddit subreddits.
// Posts become "social" items; meta.platform says where they came from.
import type { Ctx, FetchResult, NewItem, Source } from "../types.ts";
import { clip, hashId, stripTags } from "../lib/text.ts";
import { matchCompany } from "./hn.ts";

const firstLine = (t: string) => clip(t.split("\n").map(s => s.trim()).find(Boolean) || t, 160);
const companyFor = (src: Source, text: string, ctx: Ctx) => src.company_id || matchCompany(text, ctx.companies);

// Bluesky: public AppView, no login needed. Original posts only (no replies or reposts).
export async function fetchBluesky(src: Source, ctx: Ctx): Promise<FetchResult> {
  const url = `https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor=${encodeURIComponent(src.target)}&limit=30&filter=posts_no_replies`;
  const res = await fetch(url, { headers: { accept: "application/json", "user-agent": "my-feed" }, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`Bluesky ${res.status}`);
  const data = (await res.json()) as { feed: any[] };
  const items: NewItem[] = [];
  for (const f of (data.feed || []).slice(0, src.last_ok === null ? 15 : 30)) {
    if (f.reason) continue; // a repost
    const p = f.post, rec = p.record || {};
    const text: string = rec.text || "";
    const rkey = String(p.uri).split("/").pop();
    const embed = p.embed || {};
    const images = (embed.images || embed.media?.images || []).map((i: any) => i.thumb).filter(Boolean).slice(0, 4);
    const ext = embed.external || embed.media?.external;
    const likes = p.likeCount || 0;
    items.push({
      id: `bsky-${hashId(p.uri)}`, kind: "social", title: firstLine(text) || (ext?.title ?? "Post"),
      summary: clip(text, 600), content: text.slice(0, 4000),
      url: `https://bsky.app/profile/${p.author.handle}/post/${rkey}`,
      published_at: Date.parse(rec.createdAt || p.indexedAt) || Date.now(),
      importance: likes >= 200 ? 2 : 1, company_id: companyFor(src, text + " " + (ext?.title || ""), ctx),
      meta: {
        platform: "bluesky", author: p.author.displayName || p.author.handle, handle: p.author.handle, avatar: p.author.avatar,
        likes, reposts: p.repostCount || 0, replies: p.replyCount || 0, images,
        link: ext ? { url: ext.uri, title: ext.title, description: ext.description, thumb: ext.thumb } : undefined,
      },
      merge: "meta",
    });
  }
  return { items, subrequests: 1 };
}

// Mastodon: a public hashtag timeline (target "instance#tag"). English (or unlabelled) posts only.
export async function fetchMastodon(src: Source, ctx: Ctx): Promise<FetchResult> {
  const [instance, tag] = src.target.split("#");
  const res = await fetch(`https://${instance}/api/v1/timelines/tag/${encodeURIComponent(tag)}?limit=40`, { headers: { accept: "application/json", "user-agent": "my-feed" }, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`Mastodon ${res.status}`);
  const list = (await res.json()) as any[];
  const items: NewItem[] = [];
  for (const st of list) {
    if (st.language && st.language !== "en") continue;
    if (st.reblog || st.sensitive || st.account?.bot) continue; // skip reposts and bot accounts
    const text = stripTags(String(st.content || "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n"));
    if (text.length < 20) continue;
    if (/· \d+ points · \d+ comments/.test(text)) continue; // Hacker News repost bots
    const letters = text.replace(/[\s\d\p{P}\p{S}]/gu, "");
    const latin = letters.replace(/[^\p{Script=Latin}]/gu, "").length;
    if (letters.length && latin / letters.length < 0.7) continue; // mostly non-English text without a language tag
    const favs = st.favourites_count || 0;
    items.push({
      id: `masto-${hashId(st.uri || st.url)}`, kind: "social", title: firstLine(text), summary: clip(text, 600), content: text.slice(0, 4000),
      url: st.url || st.uri, published_at: Date.parse(st.created_at) || Date.now(),
      importance: favs >= 50 ? 2 : 1, company_id: companyFor(src, text, ctx),
      meta: {
        platform: "mastodon", tag, author: st.account?.display_name || st.account?.acct, handle: st.account?.acct, avatar: st.account?.avatar,
        likes: favs, reposts: st.reblogs_count || 0, replies: st.replies_count || 0,
        images: (st.media_attachments || []).filter((m: any) => m.type === "image").map((m: any) => m.preview_url).slice(0, 4),
        link: st.card ? { url: st.card.url, title: st.card.title, description: st.card.description, thumb: st.card.image } : undefined,
      },
      merge: "meta",
    });
  }
  return { items, subrequests: 1 };
}

// Reddit: needs a free app (REDDIT_CLIENT_ID / REDDIT_CLIENT_SECRET); anonymous access is blocked.
let redditToken: { value: string; until: number } | null = null;
async function redditAuth(ctx: Ctx): Promise<{ token: string; sub: number }> {
  if (redditToken && redditToken.until > Date.now() + 60_000) return { token: redditToken.value, sub: 0 };
  const { REDDIT_CLIENT_ID: id, REDDIT_CLIENT_SECRET: secret } = ctx.env;
  if (!id || !secret) throw new Error("Reddit API key is not set");
  const res = await fetch("https://www.reddit.com/api/v1/access_token", {
    method: "POST", signal: AbortSignal.timeout(10000),
    headers: { authorization: `Basic ${btoa(`${id}:${secret}`)}`, "content-type": "application/x-www-form-urlencoded", "user-agent": "web:my-feed:1.0 (personal feed reader)" },
    body: "grant_type=client_credentials",
  });
  if (!res.ok) throw new Error(`Reddit login ${res.status}`);
  const j = (await res.json()) as { access_token: string; expires_in: number };
  redditToken = { value: j.access_token, until: Date.now() + j.expires_in * 1000 };
  return { token: j.access_token, sub: 1 };
}

export async function fetchReddit(src: Source, ctx: Ctx): Promise<FetchResult> {
  const { token, sub } = await redditAuth(ctx);
  const res = await fetch(`https://oauth.reddit.com/r/${encodeURIComponent(src.target)}/new?limit=50&raw_json=1`, {
    headers: { authorization: `Bearer ${token}`, "user-agent": "web:my-feed:1.0 (personal feed reader)" }, signal: AbortSignal.timeout(10000),
  });
  if (res.status === 401) redditToken = null;
  if (!res.ok) throw new Error(`Reddit ${res.status}`);
  const data = (await res.json()) as { data: { children: { data: any }[] } };
  const items: NewItem[] = [];
  for (const { data: d } of (data.data?.children || []).slice(0, src.last_ok === null ? 20 : 50)) {
    if (d.stickied || d.over_18) continue;
    const text = `${d.title}\n${d.selftext || ""}`;
    const img = d.preview?.images?.[0]?.source?.url;
    items.push({
      id: `reddit-${d.id}`, kind: "social", title: clip(d.title, 220), summary: clip(String(d.selftext || "").trim(), 600),
      content: String(d.selftext || "").slice(0, 6000), url: `https://www.reddit.com${d.permalink}`,
      published_at: (d.created_utc || 0) * 1000 || Date.now(), importance: d.score >= 300 ? 2 : 1, company_id: companyFor(src, text, ctx),
      meta: {
        platform: "reddit", subreddit: d.subreddit, author: d.author, handle: d.author, likes: d.score, replies: d.num_comments,
        flair: d.link_flair_text || undefined, images: img ? [img] : [],
        link: !d.is_self && d.url && !/reddit\.com|redd\.it/.test(d.url) ? { url: d.url, title: d.domain } : undefined,
      },
      merge: "meta",
    });
  }
  return { items, subrequests: 1 + sub };
}
