// Typed client for the Worker API.

export type Item = {
  id: string; company_id: string | null; kind: Kind; title: string; summary: string | null; url: string | null; image: string | null;
  published_at: number; created_at: number; importance: 1 | 2 | 3; meta: Record<string, any> | null;
  company_name: string | null; category: string | null; website: string | null; color?: string | null; clen?: number;
  content?: string | null; content_type?: "html" | "markdown" | null;
};
export type Kind = "model" | "release" | "blog" | "paper" | "repo" | "video" | "commits" | "buzz" | "social" | "status";
export type Company = {
  id: string; name: string; category: string; website: string; github: string[]; tier: number; color: string | null;
  n24: number; last_at: number | null; sources: number;
};
export type SourceRow = {
  id: string; company_id: string | null; company_name: string | null; category?: string | null; kind: string; target: string; label: string | null;
  interval_min: number; next_check: number; last_checked: number | null; last_ok: number | null; last_error: string | null;
  fail_count: number; item_count: number;
};
export type CompanyDetail = Omit<Company, "n24" | "last_at" | "sources"> & { sources: SourceRow[]; daily: number[] };
export type Stats = {
  today: { total: number; big: number; companies: number };
  top: { id: string; name: string; color: string | null; n: number }[];
  kinds: Record<string, number>;
  lastRun: { started_at: number; finished_at: number; checked: number; new_items: number; errors: number } | null;
  sources: { total: number; failing: number; waiting: number; ok: number };
  now: number;
};
export type Filters = {
  kind?: string; company?: string; category?: string; q?: string; min?: number; commits?: boolean; buzz?: boolean; ids?: string[];
  src?: string[]; any?: string[];
};
export type SocialSummary = { posts: Record<string, number>; sources: Record<string, { total: number; failing: number }>; reddit: boolean };
export type Page = { items: Item[]; next: string | null; now: number };

function qs(f: Filters & { before?: string; limit?: number; since?: number; from?: number }) {
  const p = new URLSearchParams();
  if (f.kind) p.set("kind", f.kind);
  if (f.company) p.set("company", f.company);
  if (f.category) p.set("category", f.category);
  if (f.q) p.set("q", f.q);
  if (f.min) p.set("min", String(f.min));
  if (f.commits) p.set("commits", "1");
  if (f.buzz === false) p.set("buzz", "0");
  if (f.ids?.length) p.set("ids", f.ids.join(","));
  if (f.src?.length) p.set("src", f.src.join(","));
  if (f.any?.length) p.set("any", f.any.join("|"));
  if (f.before) p.set("before", f.before);
  if (f.limit) p.set("limit", String(f.limit));
  if (f.since) p.set("since", String(f.since));
  if (f.from) p.set("from", String(f.from));
  const s = p.toString();
  return s ? "?" + s : "";
}

async function get<T>(path: string): Promise<T> {
  const r = await fetch("/api" + path, { headers: { accept: "application/json" } });
  if (!r.ok) throw new Error(r.status === 404 ? "Not found" : `Request failed (${r.status})`);
  return r.json() as Promise<T>;
}

export const api = {
  items: (f: Filters, before?: string) => get<Page>("/items" + qs({ ...f, before, limit: 48 })),
  newCount: (f: Filters, since: number) => get<{ count: number; items: Item[]; now: number }>("/new" + qs({ ...f, since })),
  item: (id: string) => get<Item>("/items/" + encodeURIComponent(id)),
  companies: () => get<Company[]>("/companies"),
  company: (id: string, from: number) => get<CompanyDetail>("/companies/" + encodeURIComponent(id) + qs({ from })),
  stats: (from: number) => get<Stats>("/stats" + qs({ from })),
  sources: () => get<SourceRow[]>("/sources"),
  socialSummary: (from: number) => get<SocialSummary>("/social/summary" + qs({ from })),
  headlines: (from: number) => get<{ items: (Item & { score: number; why: string[] })[]; now: number }>("/headlines" + qs({ from })),
};
