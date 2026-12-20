// Brand colors for each company: a curated list for well-known brands, and for the rest the color the
// company's own site declares (<meta name="theme-color"> or its web app manifest), and failing that the
// main color of the site's own icon (PNG or SVG). Grey, near-black and near-white values are skipped,
// so those companies stay neutral. Output: data/brand-colors.json
//
// Usage: node scripts/discover-colors.mjs
import fs from "node:fs";
import { decodePng } from "./lib/png.mjs";

const companies = JSON.parse(fs.readFileSync("data/companies.json", "utf8"));
const UA = "Mozilla/5.0 (compatible; my-feed/1.0; personal feed reader)";

// Black-and-white brands use white (black would vanish on the dark theme).
const W = "#f2f2f2";
const CURATED = {
  "openai": W, "anthropic": "#d97757", "google-deepmind": "#4285f4", "xai-grok": W, "meta-ai": "#0081fb", "meta": "#0081fb",
  "meta-llama": "#0081fb", "microsoft-ai": "#00a4ef", "microsoft": "#00a4ef", "microsoft-azure": "#0078d4", "microsoft-quantum": "#00a4ef",
  "amazon-agi-nova": "#ff9900", "amazon-aws": "#ff9900", "kiro-aws": "#9046ff", "apple-machine-learning": W, "apple": W,
  "mistral-ai": "#fa520f", "cohere": "#ff7759", "deepseek": "#4d6bfe", "alibaba-qwen": "#615ced", "alibaba": "#ff6a00",
  "moonshot-ai-kimi": W, "baidu-ernie": "#2932e1", "baidu": "#2932e1", "baidu-apollo": "#2932e1", "tencent-hunyuan": "#0052d9", "tencent": "#0052d9",
  "huawei": "#c7000b", "huawei-noah-s-ark-pangu": "#c7000b", "xiaomi-mimo": "#ff6900", "kuaishou-kwai-kolors": "#ff4906", "kling-ai-kuaishou": "#ff4906",
  "nvidia": "#76b900", "amd": "#ed1c24", "intel": "#0068b5", "tsmc": "#c8102e", "asml": "#10069f", "broadcom": "#cc092f",
  "arm": "#0091bd", "qualcomm": "#3253dc", "samsung": "#1428a0", "ibm": "#0f62fe", "ibm-quantum-qiskit": "#0f62fe",
  "oracle": "#c74634", "oracle-cloud": "#c74634", "salesforce": "#00a1e0", "adobe": "#fa0f00", "tesla": "#e31937",
  "groq-chips-not-grok": "#f55036", "alphabet-google": "#4285f4", "google-cloud": "#4285f4", "google-quantum-ai": "#4285f4",
  "hugging-face": "#ffd21e", "github": W, "ai2-allen-institute-for-ai": "#f0529c", "ollama": W, "pytorch-foundation": "#ee4c2c",
  "apache-software-foundation": "#d22128", "red-hat": "#ee0000", "canonical-ubuntu": "#e95420", "docker": "#2496ed",
  "databricks": "#ff3621", "weights-biases": "#ffbe00", "cursor-anysphere": W, "replit": "#f26207", "vercel-v0": W,
  "cloudflare": "#f38020", "perplexity": "#20808d", "midjourney": W, "figma": "#a259ff", "canva": "#00c4cc",
  "snowflake": "#29b5e8", "servicenow": "#62d84e", "uipath": "#fa4616", "qdrant": "#dc244c", "mongodb": "#00ed64",
  "elastic": "#00bfb3", "palantir": W, "spacex": W, "starlink": W, "neuralink": W, "yandex-yandexgpt": "#fc3f1d",
  "sber-gigachat-kandinsky": "#21a038", "vk": "#0077ff", "kaspersky": "#00a88e", "clickhouse": "#faff69", "n8n": "#ea4b71",
  "y-combinator": "#f26522", "nebius": "#d9fe00", "coreweave": "#2741e7", "linux-foundation": "#0094ff", "stability-ai": "#9d4edd",
  "elevenlabs": W, "runway": W, "notion": W, "harvey": W, "suno": W, "figure-ai": W, "unitree": W, "openhands-formerly-all-hands-ai": W,
  "waymo": "#00e8bf", "jetbrains-kotlin": "#7f52ff", "langchain": "#2f8f8f", "llamaindex": "#a855f7", "anyscale-ray": "#028cf0",
  "zhipu-ai-z-ai-glm": "#3859ff", "minimax": "#f23f5d", "bytedance": "#3c8cff", "bytedance-seed-doubao": "#3c8cff",
};

function hex(v) {
  if (!v) return null;
  v = v.trim().toLowerCase();
  let m = v.match(/^#([0-9a-f]{3})$/);
  if (m) return "#" + m[1].split("").map(c => c + c).join("");
  m = v.match(/^#([0-9a-f]{6})([0-9a-f]{2})?$/);
  if (m) return "#" + m[1];
  m = v.match(/^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/);
  if (m) return "#" + [m[1], m[2], m[3]].map(n => Number(n).toString(16).padStart(2, "0")).join("");
  return null;
}
// Keep only clearly colored values: skip greys, near-black and near-white.
function usable(h) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  const s = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
  return s > 0.3 && l > 0.18 && l < 0.85;
}
// Most common clearly-colored shade among the pixels (or SVG fills).
function dominant(colors) {
  const buckets = new Map();
  for (const [r, g, b, a = 255] of colors) {
    if (a < 200) continue;
    const h = "#" + [r, g, b].map(n => n.toString(16).padStart(2, "0")).join("");
    if (!usable(h)) continue;
    const k = (r >> 4) << 8 | (g >> 4) << 4 | (b >> 4);
    const e = buckets.get(k) || { n: 0, r: 0, g: 0, b: 0 };
    e.n++; e.r += r; e.g += g; e.b += b;
    buckets.set(k, e);
  }
  const total = colors.length || 1;
  const best = [...buckets.values()].sort((x, y) => y.n - x.n)[0];
  if (!best || best.n / total < 0.04) return null;
  return "#" + [best.r, best.g, best.b].map(v => Math.round(v / best.n).toString(16).padStart(2, "0")).join("");
}
async function getBuf(url) {
  try {
    const r = await fetch(url, { headers: { "user-agent": UA }, redirect: "follow", signal: AbortSignal.timeout(10000) });
    return r.ok ? Buffer.from(await r.arrayBuffer()) : null;
  } catch { return null; }
}
async function logoColor(html, base) {
  const cands = [];
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const t = m[0];
    const rel = t.match(/rel=["']([^"']+)["']/i)?.[1]?.toLowerCase() || "";
    const href = t.match(/href=["']([^"']+)["']/i)?.[1];
    if (!href || !/icon/.test(rel)) continue;
    const size = Number(t.match(/sizes=["'](\d+)/i)?.[1] || (/apple/.test(rel) ? 180 : 32));
    cands.push({ href: href.replace(/&amp;/g, "&"), size: /\.svg(\?|$)/i.test(href) ? 999 : size });
  }
  cands.push({ href: "/apple-touch-icon.png", size: 180 });
  cands.sort((a, b) => b.size - a.size);
  for (const c of cands.slice(0, 4)) {
    let url; try { url = new URL(c.href, base).href; } catch { continue; }
    const buf = await getBuf(url);
    if (!buf || buf.length < 60) continue;
    const head = buf.subarray(0, 300).toString("utf8");
    if (/<svg/i.test(head) || /\.svg(\?|$)/i.test(url)) {
      const text = buf.toString("utf8");
      const fills = [...text.matchAll(/(?:fill|stop-color|color)\s*[:=]\s*["']?(#[0-9a-f]{3,8}|rgba?\([^)]+\))/gi)].map(m => hex(m[1])).filter(Boolean);
      const px = fills.map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));
      const d = dominant(px.map(([r, g, b]) => [r, g, b, 255]));
      if (d) return d;
      continue;
    }
    try { const img = decodePng(buf); const d = img && dominant(img.px); if (d) return d; } catch {}
  }
  return null;
}
async function get(url) {
  try {
    const r = await fetch(url, { headers: { "user-agent": UA }, redirect: "follow", signal: AbortSignal.timeout(10000) });
    return r.ok ? { url: r.url, text: (await r.text()).slice(0, 800_000) } : null;
  } catch { return null; }
}

const ids = new Set(companies.map(c => c.id));
const unknown = Object.keys(CURATED).filter(id => !ids.has(id));
if (unknown.length) console.log("Curated ids not in companies.json:", unknown.join(", "));

const out = {};
let i = 0, found = 0;
const todo = companies.filter(c => !CURATED[c.id]);
for (const c of companies) if (CURATED[c.id]) out[c.id] = { color: CURATED[c.id], source: "curated" };
await Promise.all(Array.from({ length: 12 }, async () => {
  while (i < todo.length) {
    const c = todo[i++];
    const page = await get("https://" + c.website);
    if (!page) continue;
    let color = null, source = "";
    for (const m of page.text.matchAll(/<meta[^>]+name=["']theme-color["'][^>]*>/gi)) {
      const h = hex(m[0].match(/content=["']([^"']+)["']/i)?.[1]);
      if (h && usable(h)) { color = h; source = "theme-color"; break; }
    }
    if (!color) {
      const href = page.text.match(/<link[^>]+rel=["']manifest["'][^>]*href=["']([^"']+)["']/i)?.[1] ||
        page.text.match(/<link[^>]+href=["']([^"']+)["'][^>]*rel=["']manifest["']/i)?.[1];
      if (href) {
        const man = await get(new URL(href.replace(/&amp;/g, "&"), page.url).href);
        try {
          const j = JSON.parse(man?.text || "{}");
          const h = hex(j.theme_color) || hex(j.background_color);
          if (h && usable(h)) { color = h; source = "manifest"; }
        } catch {}
      }
    }
    if (!color) { const l = await logoColor(page.text, page.url); if (l) { color = l; source = "logo"; } }
    if (color) { out[c.id] = { color, source }; found++; }
  }
}));

const sorted = Object.fromEntries(companies.filter(c => out[c.id]).map(c => [c.id, out[c.id]]));
fs.writeFileSync("data/brand-colors.json", JSON.stringify(sorted, null, 1));
console.log(`data/brand-colors.json: ${Object.keys(CURATED).length - unknown.length} curated, ${found} from the companies' own sites, ${companies.length - Object.keys(sorted).length} neutral`);
for (const c of companies) if (out[c.id] && out[c.id].source !== "curated") console.log(`  ${c.name.padEnd(34)} ${out[c.id].color}  (${out[c.id].source})`);
