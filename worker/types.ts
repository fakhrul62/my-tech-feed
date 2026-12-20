export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  BATCH_SIZE?: string;
  GITHUB_TOKEN?: string; // fine-grained token with no permissions: public read only
  ADMIN_TOKEN?: string;  // protects POST /api/admin/*
  REDDIT_CLIENT_ID?: string;     // free Reddit app ("script" or "web"), for subreddit sources
  REDDIT_CLIENT_SECRET?: string;
}

export type Kind = "model" | "release" | "blog" | "paper" | "repo" | "video" | "commits" | "buzz" | "social" | "status";

export type Company = { id: string; name: string; category: string; website: string; github: string; tier: number };

export type Source = {
  id: string; company_id: string | null; kind: string; target: string; label: string | null;
  interval_min: number; next_check: number; last_checked: number | null; last_ok: number | null;
  last_error: string | null; fail_count: number; etag: string | null; last_modified: string | null;
  state: string | null; item_count: number;
};

// What a fetcher hands back. The collector fills in company, source and created_at.
export type NewItem = {
  id: string;
  kind: Kind;
  title: string;
  summary?: string;
  content?: string;
  content_type?: "html" | "markdown";
  url?: string;
  image?: string;
  published_at: number;
  importance: 1 | 2 | 3;
  meta?: Record<string, unknown>;
  company_id?: string | null; // only set by sources without a fixed company (Hacker News)
  merge?: "commits" | "meta"; // how to combine with an existing row of the same id
};

export type FetchResult = {
  items: NewItem[];
  etag?: string | null;
  lastModified?: string | null;
  state?: unknown;
  notModified?: boolean;
  subrequests: number;
};

export type Ctx = { env: Env; company: Company | null; companies: Company[]; budget: { left: number } };
