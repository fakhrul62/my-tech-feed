// Hugging Face: newest models from an organization.
import type { Ctx, FetchResult, NewItem, Source } from "../types.ts";
import { importance } from "../lib/classify.ts";

type HfModel = { id: string; createdAt?: string; lastModified?: string; pipeline_tag?: string; library_name?: string; tags?: string[]; downloads?: number; likes?: number };

// Re-uploads of other people's models (quantized copies, adapters) are low priority.
const DERIVED = /(gguf|awq|gptq|mlx|exl2|bnb|4bit|8bit|int4|int8|fp8|fp4|nvfp4|mxfp4|w4a16|w8a8|lora|adapter|quant|eagle|draft)/i;

export async function fetchHF(src: Source, ctx: Ctx): Promise<FetchResult> {
  const url = `https://huggingface.co/api/models?author=${encodeURIComponent(src.target)}&sort=createdAt&direction=-1&limit=25&full=false`;
  const res = await fetch(url, { headers: { "user-agent": "my-feed", accept: "application/json" }, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`Hugging Face ${res.status}`);
  const models = (await res.json()) as HfModel[];
  const firstRun = src.last_ok === null;
  const items: NewItem[] = [];
  for (const m of models.slice(0, firstRun ? 10 : 25)) {
    const created = Date.parse(m.createdAt || m.lastModified || "") || Date.now();
    const name = m.id.split("/")[1] || m.id;
    const derived = DERIVED.test(name);
    const task = m.pipeline_tag ? m.pipeline_tag.replace(/-/g, " ") : "model";
    let imp = importance("model", name, ctx.company);
    if (derived) imp = 1;
    items.push({
      id: `hf-${m.id.toLowerCase()}`, kind: "model", title: m.id,
      summary: `New ${task} on Hugging Face${m.library_name ? ` (${m.library_name})` : ""}.`,
      url: `https://huggingface.co/${m.id}`, published_at: created, importance: imp,
      meta: { task: m.pipeline_tag, library: m.library_name, downloads: m.downloads, likes: m.likes }, merge: "meta",
    });
  }
  return { items, subrequests: 1 };
}
