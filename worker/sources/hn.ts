// Hacker News front page: stories that mention a tracked company become "buzz" items for that company.
import type { Company, Ctx, FetchResult, NewItem, Source } from "../types.ts";

// Names too common to match safely in a headline.
const AMBIGUOUS = new Set([
  "writer", "continue", "factory", "modal", "replicate", "figure", "sierra", "turing", "elastic", "jan", "warp", "arm",
  "lambda", "aurora", "harvey", "chroma", "pika", "glean", "reka", "kiro", "goose", "aider", "helion", "oklo", "lila",
  "periodic", "merge", "synchron", "precision", "mercor", "surge", "fourier", "vk", "thrive", "lightspeed", "y", "h",
  "cursor", "block", "zed", "cline", "x", "1x", "kla",
]);
// Product names that point to a company.
const PRODUCTS: Record<string, string> = {
  ChatGPT: "openai", "GPT-5": "openai", "GPT-4": "openai", Sora: "openai", Codex: "openai",
  Claude: "anthropic", Gemini: "google-deepmind", AlphaFold: "google-deepmind", Gemma: "google-deepmind",
  Llama: "meta-ai", Grok: "xai-grok", Qwen: "alibaba-qwen", Kimi: "moonshot-ai-kimi", Copilot: "github",
  CUDA: "nvidia", "Cursor IDE": "cursor-anysphere", "Cursor's": "cursor-anysphere", Devin: "cognition-devin",
  "llama.cpp": "ggml-llama-cpp", Ollama: "ollama", vLLM: "vllm", PyTorch: "pytorch-foundation",
  iPhone: "apple", macOS: "apple", "Apple's": "apple", "Apple Intelligence": "apple-machine-learning",
  "Meta's": "meta", "Tesla's": "tesla", "Intel's": "intel", "Oracle's": "oracle", "Notion's": "notion",
};

const cache = new WeakMap<Company[], { re: RegExp; id: string }[]>();
// The first tracked company a piece of text mentions (by name or product), or null.
export function matchCompany(text: string, companies: Company[]): string | null {
  let ms = cache.get(companies);
  if (!ms) { ms = matchers(companies); cache.set(companies, ms); }
  const known = new Set(companies.map(c => c.id));
  // The company mentioned first in the text wins.
  let best: { id: string; at: number } | null = null;
  for (const x of ms) {
    const m = x.re.exec(text);
    if (m && known.has(x.id) && (!best || m.index < best.at)) best = { id: x.id, at: m.index };
  }
  return best ? best.id : null;
}

function matchers(companies: Company[]) {
  const list: { re: RegExp; id: string }[] = [];
  for (const c of companies) {
    const base = c.name.replace(/\s*\(.*?\)\s*/g, " ").split(" / ")[0].trim();
    if (base.length < 3 || AMBIGUOUS.has(base.toLowerCase())) continue;
    list.push({ re: new RegExp(`(^|[^\\w])${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w])`), id: c.id });
  }
  for (const [p, id] of Object.entries(PRODUCTS)) list.push({ re: new RegExp(`(^|[^\\w])${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w])`), id });
  return list;
}

export async function fetchHN(src: Source, ctx: Ctx): Promise<FetchResult> {
  const res = await fetch("https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=60", { headers: { "user-agent": "my-feed" }, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`HN ${res.status}`);
  const data = (await res.json()) as { hits: { objectID: string; title: string; url?: string; points: number; num_comments: number; created_at_i: number; author: string }[] };
  const ms = matchers(ctx.companies);
  const known = new Set(ctx.companies.map(c => c.id));
  const items: NewItem[] = [];
  for (const h of data.hits) {
    const m = ms.find(x => x.re.test(h.title));
    if (!m || !known.has(m.id)) continue;
    const hn = `https://news.ycombinator.com/item?id=${h.objectID}`;
    items.push({
      id: `hn-${h.objectID}`, kind: "buzz", company_id: m.id, title: h.title,
      summary: `${h.points} points and ${h.num_comments} comments on Hacker News.`,
      url: h.url || hn, published_at: h.created_at_i * 1000, importance: h.points >= 300 ? 2 : 1,
      meta: { points: h.points, comments: h.num_comments, hn, author: h.author }, merge: "meta",
    });
  }
  return { items, subrequests: 1 };
}
