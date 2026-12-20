// Decides how important an update is. 3 = big news, 2 = normal, 1 = low (commits, chatter).
import type { Company, Kind } from "../types.ts";

const FRONTIER = /^Frontier labs/;
const LAUNCH = /\b(introduc\w*|launch\w*|announc\w*|unveil\w*|releas\w*|now available|general availability|open[- ]sourc\w*|new model|meet )\b/i;
const NOISE = /\b(webinar|podcast|case study|customer story|recap|how to|guide|tips|hiring|job|event|summit registration)\b/i;

export function importance(kind: Kind, title: string, company: Company | null, extra: { prerelease?: boolean; tag?: string } = {}): 1 | 2 | 3 {
  const frontier = !!company && FRONTIER.test(company.category);
  const tier1 = company?.tier === 1;
  switch (kind) {
    case "commits":
    case "buzz":
      return 1;
    case "model":
      return frontier ? 3 : 2;
    case "release": {
      // Pre-releases and automatic per-commit builds (versions full of commit hashes) are minor.
      if (extra.prerelease || /\b(rc|alpha|beta|nightly|dev|next|preview|canary|snapshot|pre|experimental|insiders)[.-]?\d*\b/i.test(extra.tag || title)) return 1;
      if (/\b[0-9a-f]{10,}\b/i.test((extra.tag || "") + " " + title)) return 1;
      const major = /v?\d+\.0(\.0)?$/.test((extra.tag || "").trim());
      return major && tier1 ? 3 : 2;
    }
    case "blog":
    case "paper":
    case "video":
    case "repo": {
      if (NOISE.test(title)) return kind === "repo" ? 2 : 1;
      if ((kind === "blog" || kind === "video") && LAUNCH.test(title) && (frontier || tier1)) return 3;
      if (kind === "blog" && frontier) return 3;
      return 2;
    }
  }
  return 2;
}

// Blog-ish sources sometimes carry papers or videos; tell them apart by URL.
export function kindFromUrl(url: string, fallback: Kind): Kind {
  if (/youtube\.com|youtu\.be/.test(url)) return "video";
  if (/arxiv\.org|\/papers?\/|\/publications?\//.test(url)) return "paper";
  return fallback;
}
