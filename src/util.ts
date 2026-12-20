import { useEffect, useState, type CSSProperties } from "react";
import type { Kind } from "./api.ts";

export const KIND_LABEL: Record<Kind, string> = {
  model: "Model", release: "Release", blog: "Post", paper: "Paper", repo: "New repo", video: "Video", commits: "Code", buzz: "Discussion",
  social: "Social post", status: "Status",
};
export const KIND_FILTERS: [string, string][] = [
  ["", "All"], ["model", "Models"], ["release", "Releases"], ["blog", "Posts"], ["paper", "Papers"],
  ["repo", "Repos"], ["video", "Videos"], ["buzz", "Discussions"],
];

export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const shortName = (n: string) => n.replace(/\s*\(.*?\)\s*/g, " ").trim();

export function initials(name: string) {
  const w = shortName(name).split(/[\s/]+/).filter(Boolean);
  if (!w.length) return "?";
  if (w.length > 1) return (w[0][0] + w[1][0]).toUpperCase();
  const cap = w[0].slice(1).match(/[A-Z0-9]/);
  return w[0][0].toUpperCase() + (cap ? cap[0] : w[0][1] || "");
}

export function ago(ts: number | null | undefined, now = Date.now()) {
  if (!ts) return "never";
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(ts).toLocaleDateString([], { month: "short", day: "numeric", year: d > 300 ? "numeric" : undefined });
}

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
export function groupOf(ts: number, now = Date.now()) {
  if (now - ts < 3600e3) return "Last hour";
  const d = new Date(ts), t = new Date(now), y = new Date(now);
  y.setDate(t.getDate() - 1);
  if (dayKey(d) === dayKey(t)) return "Earlier today";
  if (dayKey(d) === dayKey(y)) return "Yesterday";
  if (now - ts < 7 * 864e5) return "This week";
  return "Older";
}

export function startOfToday() {
  const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime();
}
export function daysAgoStart(n: number) {
  const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - n); return d.getTime();
}

// Re-renders every `ms` so relative times stay correct.
export function useNow(ms = 30000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}

export const host = (url: string | null | undefined) => {
  if (!url) return "";
  try { const u = new URL(url); return (u.host.replace(/^www\./, "") + u.pathname).replace(/\/$/, ""); } catch { return url; }
};

// CSS variables for a company's brand color, with a readable text color on top of it.
export function brandStyle(color?: string | null): CSSProperties | undefined {
  if (!color || !/^#[0-9a-f]{6}$/i.test(color)) return undefined;
  const [r, g, b] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return { "--brand": color, "--on-brand": lum > 0.35 ? "#0a0a0a" : "#ffffff" } as CSSProperties;
}
