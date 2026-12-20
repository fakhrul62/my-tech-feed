// Reader view and other extras for an update's page, plus prefetching so pages open instantly.
import type { QueryClient } from "@tanstack/react-query";
import { marked } from "marked";
import DOMPurify from "dompurify";
import { api, type Item } from "./api.ts";

export type Article = { title: string; html: string; byline: string | null; siteName: string | null; words: number; published: string | null };
export type Readme = { md: string; base: string };
export type CommitGroup = { repo: string; commits: { sha: string; url: string; message: string; author: string; date: number | null }[] };
export type Comment = { author: string; html: string; at: number; replies: number };

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url);
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error || `Request failed (${r.status})`);
  return body as T;
}

// 1) a saved copy from an earlier read, or 2) the original page, cleaned up here in the browser.
export async function readArticle(id: string): Promise<Article> {
  const enc = encodeURIComponent(id);
  const saved = await fetch(`/api/items/${enc}/extra?part=article`);
  if (saved.ok) return JSON.parse((await saved.json()).body) as Article;

  const r = await fetch(`/api/items/${enc}/page`);
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Couldn't load the page (${r.status})`);
  const buf = await r.arrayBuffer();
  const finalUrl = r.headers.get("x-final-url") || "";
  let charset = r.headers.get("x-charset") || "";
  if (!charset) charset = new TextDecoder("latin1").decode(buf.slice(0, 3000)).match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] || "utf-8";
  let text: string;
  try { text = new TextDecoder(charset).decode(buf); } catch { text = new TextDecoder().decode(buf); }

  const doc = new DOMParser().parseFromString(text, "text/html");
  const base = doc.createElement("base");
  base.href = finalUrl;
  doc.head.prepend(base);
  const { Readability } = await import("@mozilla/readability");
  const a = new Readability(doc, { charThreshold: 400, keepClasses: false }).parse();
  if (!a?.content || (a.textContent || "").trim().length < 250) throw new Error("This page doesn't have an article my-feed can show");
  const article: Article = {
    title: a.title || "", html: a.content, byline: a.byline || null, siteName: a.siteName || null,
    words: (a.textContent || "").trim().split(/\s+/).length, published: a.publishedTime || null,
  };
  // Save it so the next visit (on any device) is instant.
  fetch(`/api/items/${enc}/article`, { method: "POST", body: JSON.stringify(article), headers: { "content-type": "application/json" }, keepalive: true }).catch(() => {});
  return article;
}

export async function getPart<T>(id: string, part: "readme" | "commits" | "comments"): Promise<T> {
  const r = await getJson<{ body: string }>(`/api/items/${encodeURIComponent(id)}/extra?part=${part}`);
  return JSON.parse(r.body) as T;
}

// Which extras an update's page shows.
export function needs(it: Pick<Item, "kind" | "url" | "id"> & { clen?: number }) {
  const yt = youtubeId(it.url);
  return {
    article: !yt && (["blog", "paper", "video", "buzz"].includes(it.kind)) && !!it.url && (it.clen ?? 0) < 1200 && !/huggingface\.co|github\.com/.test(it.url || ""),
    readme: it.kind === "model" || it.kind === "repo",
    commits: it.kind === "commits",
    comments: it.kind === "buzz",
  };
}

export const queries = {
  item: (id: string) => ({ queryKey: ["item", id], queryFn: () => api.item(id), staleTime: 300_000 }),
  article: (id: string) => ({ queryKey: ["article", id], queryFn: () => readArticle(id), staleTime: Infinity, gcTime: 30 * 60_000, retry: 0 }),
  readme: (id: string) => ({ queryKey: ["extra", id, "readme"], queryFn: () => getPart<Readme>(id, "readme"), staleTime: 300_000, retry: 0 }),
  commits: (id: string) => ({ queryKey: ["extra", id, "commits"], queryFn: () => getPart<CommitGroup[]>(id, "commits"), staleTime: 120_000, retry: 0 }),
  comments: (id: string) => ({ queryKey: ["extra", id, "comments"], queryFn: () => getPart<Comment[]>(id, "comments"), staleTime: 120_000, retry: 0 }),
};

// Start loading an update's page before it's opened (on hover, focus, touch or keyboard selection).
export function prefetch(qc: QueryClient, it: Item & { clen?: number }) {
  qc.prefetchQuery(queries.item(it.id));
  const n = needs(it);
  if (n.article) qc.prefetchQuery(queries.article(it.id));
  if (n.readme) qc.prefetchQuery(queries.readme(it.id));
  if (n.commits) qc.prefetchQuery(queries.commits(it.id));
  if (n.comments) qc.prefetchQuery(queries.comments(it.id));
}

export function youtubeId(url?: string | null) {
  if (!url) return null;
  return url.match(/youtube\.com\/(?:watch\?v=|shorts\/|embed\/)([\w-]{11})/)?.[1] || url.match(/youtu\.be\/([\w-]{11})/)?.[1] || null;
}

// Safe HTML for the page: no scripts, styles or forms; images load lazily; relative links resolve against `base`.
let baseUrl = "";
DOMPurify.addHook("afterSanitizeAttributes", node => {
  const el = node as Element;
  if (el.tagName === "A") { el.setAttribute("target", "_blank"); el.setAttribute("rel", "noopener noreferrer"); }
  if (el.tagName === "IMG") { el.setAttribute("loading", "lazy"); el.setAttribute("referrerpolicy", "no-referrer"); el.removeAttribute("width"); el.removeAttribute("height"); }
  if (baseUrl) for (const attr of ["src", "href"]) {
    const v = el.getAttribute(attr);
    if (v && !/^([a-z]+:|#|\/\/)/i.test(v)) { try { el.setAttribute(attr, new URL(v, baseUrl).href); } catch {} }
  }
});
export function clean(html: string, base = "") {
  baseUrl = base;
  const out = DOMPurify.sanitize(html, { FORBID_TAGS: ["style", "form", "input", "button", "iframe", "object", "embed", "script", "noscript"], FORBID_ATTR: ["style", "class", "id"] });
  baseUrl = "";
  return out;
}
export const markdown = (md: string, base = "") => clean(marked.parse(md, { async: false, gfm: true }) as string, base);
