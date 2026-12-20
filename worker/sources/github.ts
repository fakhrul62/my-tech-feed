// GitHub: one request per organization to its public events.
// Releases and new public repos become items; pushes to main are grouped into one "commits" item per org per hour.
// Uses ETags, so unchanged orgs answer 304 and don't count against the rate limit.
import type { Ctx, FetchResult, NewItem, Source } from "../types.ts";
import { clip } from "../lib/text.ts";
import { importance } from "../lib/classify.ts";

type GhEvent = {
  id: string; type: string; created_at: string;
  repo: { id: number; name: string };
  payload: any;
};

export async function fetchGithub(src: Source, ctx: Ctx): Promise<FetchResult> {
  if (!ctx.env.GITHUB_TOKEN) throw new Error("GITHUB_TOKEN is not set");
  const headers: Record<string, string> = {
    accept: "application/vnd.github+json",
    authorization: `Bearer ${ctx.env.GITHUB_TOKEN}`,
    "user-agent": "my-feed",
    "x-github-api-version": "2022-11-28",
  };
  if (src.etag) headers["if-none-match"] = src.etag;
  let res = await fetch(`https://api.github.com/orgs/${encodeURIComponent(src.target)}/events?per_page=60`, { headers, signal: AbortSignal.timeout(10000) });
  let sub = 1;
  if (res.status === 404) {
    // Not an organization: try it as a user account.
    res = await fetch(`https://api.github.com/users/${encodeURIComponent(src.target)}/events/public?per_page=60`, { headers, signal: AbortSignal.timeout(10000) });
    sub++;
  }
  if (res.status === 304) return { items: [], notModified: true, subrequests: sub };
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  const events = (await res.json()) as GhEvent[];
  const items: NewItem[] = [];
  const pushes = new Map<string, { ev: [string, string, number][]; ts: number }>();

  for (const e of events) {
    const ts = Date.parse(e.created_at);
    const repo = e.repo?.name || "";
    const short = repo.split("/")[1] || repo;
    if (e.type === "ReleaseEvent" && e.payload?.release && e.payload.action !== "deleted") {
      const r = e.payload.release;
      if (r.draft) continue;
      const tag = r.tag_name || "";
      const name = (r.name || "").trim();
      const title = name && !name.includes(short) ? `${short} ${name}` : name || `${short} ${tag}`;
      items.push({
        id: `gh-rel-${r.id}`, kind: "release", title: clip(title, 200),
        summary: clip((r.body || "").replace(/[#*_`>\-\[\]()!]|<[^>]+>/g, " ").replace(/\s+/g, " ").trim(), 300) || `New release ${tag} of ${repo}.`,
        content: (r.body || "").slice(0, 40000), content_type: "markdown",
        url: r.html_url, published_at: Date.parse(r.published_at || e.created_at) || ts,
        importance: importance("release", title, ctx.company, { prerelease: r.prerelease, tag }),
        meta: { repo, tag, prerelease: !!r.prerelease },
      });
    } else if ((e.type === "CreateEvent" && e.payload?.ref_type === "repository") || e.type === "PublicEvent") {
      const desc = e.payload?.description || "";
      items.push({
        id: `gh-repo-${e.repo.id}`, kind: "repo", title: `New repository: ${repo}`,
        summary: desc || `${repo} is now public on GitHub.`, url: `https://github.com/${repo}`,
        published_at: ts, importance: importance("repo", repo + " " + desc, ctx.company), meta: { repo },
      });
    } else if (e.type === "PushEvent" && /^refs\/heads\/(main|master|trunk)$/.test(e.payload?.ref || "")) {
      // GitHub's events API no longer says how many commits a push has, so we count pushes to the main branch.
      const hour = Math.floor(ts / 3600000);
      const key = `gh-push-${src.target.toLowerCase()}-${hour}`;
      const g = pushes.get(key) || { ev: [], ts };
      g.ev.push([e.id, repo, 1]);
      g.ts = Math.max(g.ts, ts);
      pushes.set(key, g);
    }
  }
  for (const [id, g] of pushes) items.push({ id, ...summarizePushes(src.target, g.ev, g.ts) });
  return { items, etag: res.headers.get("etag"), subrequests: sub };
}

// One "commits" item from a list of pushes to main: [eventId, repo, count].
// The collector calls this again when merging with pushes it saw in an earlier run.
export function summarizePushes(org: string, ev: [string, string, number][], ts: number): Omit<NewItem, "id"> {
  const repos: Record<string, number> = {};
  for (const [, repo, n] of ev) repos[repo] = (repos[repo] || 0) + n;
  const total = Object.values(repos).reduce((a, b) => a + b, 0);
  const sorted = Object.entries(repos).sort((a, b) => b[1] - a[1]);
  return {
    kind: "commits", title: `${total} push${total === 1 ? "" : "es"} to main across ${sorted.length} repo${sorted.length === 1 ? "" : "s"}`,
    summary: sorted.map(([r]) => r.split("/")[1] || r).join(", "),
    url: `https://github.com/${sorted[0][0]}/commits`,
    published_at: ts, importance: 1, meta: { org, repos: Object.fromEntries(sorted), ev }, merge: "commits",
  };
}
