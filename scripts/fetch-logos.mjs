// Downloads each company's official icon into public/logos/ so the app serves logos itself
// (no requests to 300 other sites when the page opens). Preference:
//   1. the site's app icon (apple-touch-icon or a large web-app-manifest icon): square, high resolution
//   2. the company's GitHub organization avatar (its logo)
//   3. the site's favicon (SVG, PNG or ICO)
// Writes data/logos.json: { companyId: { f: "/logos/id.png", bg: "#fff" | "#161616" | null, from } }
// bg is set for logos with a transparent background so they stay visible on the dark theme.
//
// Usage: node scripts/fetch-logos.mjs            (all companies)
//        node scripts/fetch-logos.mjs openai xai  (only these ids, merged into the file)
import fs from "node:fs";
import { decodePng } from "./lib/png.mjs";

const companies = JSON.parse(fs.readFileSync("data/companies.json", "utf8"));
const only = process.argv.slice(2);
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const DIR = "public/logos";
const MAX = 400_000;
// Logos better taken from somewhere specific (the site's icon is wrong or missing).
// Companies whose site icon is wrong (blank, generic) or a platform default (for example WordPress).
const SKIP = new Set(["blackrock-neurotech", "lightspeed"]);
const PREFER_GITHUB = new Set(["sarvam-ai", "thinking-machines-lab", "meta-llama", "google-quantum-ai", "ibm-quantum-qiskit", "microsoft-quantum", "baidu-apollo", "ggml-llama-cpp", "vllm", "pytorch-foundation"]);

async function get(url, binary = false) {
  try {
    const r = await fetch(url, { headers: { "user-agent": UA, accept: binary ? "image/*,*/*;q=0.5" : "text/html,*/*" }, redirect: "follow", signal: AbortSignal.timeout(12000) });
    if (!r.ok) return null;
    return binary ? { url: r.url, type: r.headers.get("content-type") || "", buf: Buffer.from(await r.arrayBuffer()) } : { url: r.url, text: (await r.text()).slice(0, 1_000_000) };
  } catch { return null; }
}

function kindOf(buf) {
  if (buf.length < 100 || buf.length > MAX) return null;
  if (buf.readUInt32BE(0) === 0x89504e47) return "png";
  if (buf[0] === 0xff && buf[1] === 0xd8) return "jpg";
  if (buf.toString("ascii", 0, 3) === "GIF") return "gif";
  if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "webp";
  if (buf.readUInt32BE(0) === 0x00000100) return "ico";
  const head = buf.subarray(0, 600).toString("utf8");
  if (/<svg[\s>]/i.test(head) || (/<\?xml/.test(head) && /<svg/i.test(buf.toString("utf8")))) return "svg";
  return null;
}

const lum = (r, g, b) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

// For transparent logos, choose a tile behind them: white for dark logos, near-black for light ones.
function analyse(kind, buf) {
  if (kind === "png") {
    const img = decodePng(buf);
    if (!img) return { size: 0, bg: "#ffffff" };
    let clear = 0, n = 0, l = 0;
    for (const [r, g, b, a] of img.px) { if (a < 200) clear++; else { n++; l += lum(r, g, b); } }
    const transparent = clear / img.px.length > 0.12;
    return { size: Math.min(img.w, img.h), bg: transparent ? (n && l / n > 0.62 ? "#161616" : "#ffffff") : null };
  }
  if (kind === "svg") {
    const text = buf.toString("utf8");
    const fills = [...text.matchAll(/(?:fill|stop-color)\s*[:=]\s*["']?#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)].map(m => m[1].length === 3 ? m[1].split("").map(c => c + c).join("") : m[1]);
    const ls = fills.map(h => lum(parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)));
    const avg = ls.length ? ls.reduce((a, b) => a + b, 0) / ls.length : 0;
    const hasRect = /<rect[^>]*(width=["']100%|x=["']0)/i.test(text) && fills.length > 1;
    return { size: 999, bg: hasRect ? null : avg > 0.62 ? "#161616" : "#ffffff" };
  }
  // JPEG/WebP/GIF: assume an opaque background. ICO: unknown, give it a white tile.
  return { size: kind === "ico" ? 32 : 128, bg: kind === "ico" ? "#ffffff" : null };
}

function iconLinks(html, base) {
  const out = [];
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const t = m[0];
    const rel = (t.match(/rel=["']([^"']+)["']/i)?.[1] || "").toLowerCase();
    const href = t.match(/href=["']([^"']+)["']/i)?.[1];
    if (!href || !/icon/.test(rel) || /mask-icon/.test(rel)) continue;
    let url; try { url = new URL(href.replace(/&amp;/g, "&"), base).href; } catch { continue; }
    const size = Number(t.match(/sizes=["'](\d+)/i)?.[1] || 0);
    out.push({ url, apple: /apple-touch-icon/.test(rel), size, svg: /\.svg(\?|$)/i.test(url) || /svg/.test(t) });
  }
  const manifest = html.match(/<link[^>]+rel=["']manifest["'][^>]*href=["']([^"']+)["']/i)?.[1] || html.match(/<link[^>]+href=["']([^"']+)["'][^>]*rel=["']manifest["']/i)?.[1];
  return { links: out, manifest: manifest ? new URL(manifest.replace(/&amp;/g, "&"), base).href : null };
}

async function tryImage(url, from) {
  const r = await get(url, true);
  if (!r) return null;
  const kind = kindOf(r.buf);
  if (!kind) return null;
  const a = analyse(kind, r.buf);
  return { kind, buf: r.buf, size: a.size, bg: a.bg, from };
}

async function findLogo(c) {
  if (SKIP.has(c.id)) return null;
  const home = await get("https://" + c.website);
  const base = home?.url || "https://" + c.website;
  const { links, manifest } = home ? iconLinks(home.text, base) : { links: [], manifest: null };
  const gh = c.github[0] ? () => tryImage(`https://github.com/${c.github[0]}.png?size=160`, "github") : null;

  if (PREFER_GITHUB.has(c.id) && gh) { const g = await gh(); if (g) return g; }

  // 1. App icons
  const apple = links.filter(l => l.apple).sort((a, b) => b.size - a.size);
  for (const l of apple.slice(0, 2)) { const x = await tryImage(l.url, "app icon"); if (x && x.size >= 96) return x; }
  if (manifest) {
    const m = await get(manifest);
    try {
      const icons = (JSON.parse(m?.text || "{}").icons || []).map(i => ({ url: new URL(i.src, manifest).href, size: Number(String(i.sizes || "0").split("x")[0]) || 0, purpose: i.purpose || "" }))
        .filter(i => i.size >= 144 && !/monochrome/.test(i.purpose)).sort((a, b) => a.size - b.size);
      for (const i of icons.slice(0, 2)) { const x = await tryImage(i.url, "app icon"); if (x && x.size >= 96) return x; }
    } catch {}
  }
  if (!apple.length) { const x = await tryImage(new URL("/apple-touch-icon.png", base).href, "app icon"); if (x && x.size >= 96) return x; }
  // 2. GitHub organization avatar
  if (gh) { const g = await gh(); if (g) return g; }
  // 3. Favicons: SVG first, then the largest PNG, then /favicon.ico
  const icons = links.filter(l => !l.apple).sort((a, b) => (b.svg ? 9999 : b.size) - (a.svg ? 9999 : a.size));
  for (const l of icons.slice(0, 3)) { const x = await tryImage(l.url, "favicon"); if (x && (x.kind === "svg" || x.size >= 32 || x.kind === "ico")) return x; }
  return await tryImage(new URL("/favicon.ico", base).href, "favicon");
}

fs.mkdirSync(DIR, { recursive: true });
const targets = only.length ? companies.filter(c => only.includes(c.id)) : companies;
const prev = fs.existsSync("data/logos.json") ? JSON.parse(fs.readFileSync("data/logos.json", "utf8")) : {};
const out = only.length ? prev : {};
const tally = {};
let i = 0;
await Promise.all(Array.from({ length: 10 }, async () => {
  while (i < targets.length) {
    const c = targets[i++];
    const logo = await findLogo(c);
    for (const ext of ["png", "jpg", "gif", "webp", "ico", "svg"]) { try { fs.unlinkSync(`${DIR}/${c.id}.${ext}`); } catch {} }
    if (!logo) { delete out[c.id]; tally.none = (tally.none || 0) + 1; continue; }
    fs.writeFileSync(`${DIR}/${c.id}.${logo.kind}`, logo.buf);
    out[c.id] = { f: `/logos/${c.id}.${logo.kind}`, bg: logo.bg, from: logo.from };
    tally[logo.from] = (tally[logo.from] || 0) + 1;
  }
}));
const sorted = Object.fromEntries(companies.filter(c => out[c.id]).map(c => [c.id, out[c.id]]));
fs.writeFileSync("data/logos.json", JSON.stringify(sorted, null, 1));
const bytes = fs.readdirSync(DIR).reduce((n, f) => n + fs.statSync(`${DIR}/${f}`).size, 0);
console.log(`data/logos.json: ${Object.keys(sorted).length} logos (${Object.entries(tally).map(([k, v]) => `${v} ${k}`).join(", ")}), ${(bytes / 1e6).toFixed(1)} MB in ${DIR}`);
console.log("No logo:", companies.filter(c => !sorted[c.id]).map(c => c.name).join(", ") || "none");
