// Finds update sources for every company in data/companies.json:
//   rss      blog/news RSS or Atom feeds (from the site's <link rel="alternate"> tags or common paths)
//   youtube  channel feeds (from YouTube links on the homepage, plus known handles)
//   hf       Hugging Face organizations that publish models
// Every source is fetched and validated before it is kept. Output: data/sources.json
//
// Usage: node scripts/discover.mjs            (all companies)
//        node scripts/discover.mjs openai cohere   (only these company ids, merged into the file)
import fs from "node:fs";

const companies = JSON.parse(fs.readFileSync("data/companies.json", "utf8"));
const only = process.argv.slice(2);
const UA = "Mozilla/5.0 (compatible; my-feed/1.0; personal feed reader)";
const TIMEOUT = 12000;
const MAX_AGE_DAYS = 400; // ignore feeds whose newest post is older than this

// Known feeds and accounts that discovery can't find on its own. Each one is still validated.
const RSS = {
  "OpenAI": ["https://openai.com/news/rss.xml"],
  "Google DeepMind": ["https://deepmind.google/blog/rss.xml"],
  "Alphabet / Google": ["https://blog.google/technology/ai/rss/"],
  "Google Cloud": ["https://cloudblog.withgoogle.com/rss/"],
  "Hugging Face": ["https://huggingface.co/blog/feed.xml"],
  "Nvidia": ["https://blogs.nvidia.com/feed/", "https://developer.nvidia.com/blog/feed/"],
  "Amazon / AWS": ["https://aws.amazon.com/blogs/machine-learning/feed/", "https://www.aboutamazon.com/news/rss"],
  "Meta": ["https://engineering.fb.com/feed/"],
  "Microsoft": ["https://blogs.microsoft.com/feed/"],
  "Microsoft AI": ["https://blogs.microsoft.com/ai/feed/"],
  "Microsoft Azure": ["https://azure.microsoft.com/en-us/blog/feed/"],
  "Apple Machine Learning": ["https://machinelearning.apple.com/rss.xml"],
  "Apple": ["https://www.apple.com/newsroom/rss-feed.rss"],
  "GitHub": ["https://github.blog/feed/"],
  "Cloudflare": ["https://blog.cloudflare.com/rss/"],
  "Vercel (v0)": ["https://vercel.com/atom"],
  "Ai2 (Allen Institute for AI)": ["https://allenai.org/blog/rss.xml"],
  "LangChain": ["https://blog.langchain.com/rss/"],
  "Databricks": ["https://www.databricks.com/feed"],
  "Stability AI": ["https://stability.ai/news?format=rss"],
  "IBM": ["https://research.ibm.com/rss"],
  "Salesforce": ["https://www.salesforce.com/news/feed/"],
  "Intel": ["https://www.intel.com/content/www/us/en/newsroom/news.xml"],
  "AMD": ["https://www.amd.com/en/newsroom/rss.xml"],
  "Mozilla.ai": ["https://blog.mozilla.ai/rss/"],
  "PyTorch Foundation": ["https://pytorch.org/feed/"],
  "Docker": ["https://www.docker.com/feed/"],
  "Red Hat": ["https://www.redhat.com/en/rss/blog"],
  "Replicate": ["https://replicate.com/blog/rss"],
  "Modal": ["https://modal.com/blog/rss.xml"],
  "Together AI": ["https://www.together.ai/blog/rss.xml"],
  "Perplexity": ["https://www.perplexity.ai/hub/blog/rss.xml"],
  "Cursor (Anysphere)": ["https://cursor.com/changelog/rss.xml", "https://cursor.com/blog/rss.xml"],
  "Zed": ["https://zed.dev/blog.rss"],
  "Ollama": ["https://ollama.com/blog/rss.xml"],
  "Qdrant": ["https://qdrant.tech/blog/index.xml"],
  "Weaviate": ["https://weaviate.io/blog/rss.xml"],
  "Elastic": ["https://www.elastic.co/blog/feed"],
  "MongoDB": ["https://www.mongodb.com/blog/rss"],
  "Snowflake": ["https://www.snowflake.com/feed/"],
  "Waymo": ["https://waymo.com/blog/rss.xml"],
  "SpaceX": [],
  "JetBrains (Kotlin)": ["https://blog.jetbrains.com/feed/"],
  "ClickHouse": ["https://clickhouse.com/rss.xml"],
  "n8n": ["https://blog.n8n.io/rss/"],
  "Tailscale": [],
};
const YT = {
  "OpenAI": "@OpenAI", "Anthropic": "@anthropic-ai", "Google DeepMind": "@googledeepmind", "Nvidia": "@NVIDIA",
  "Hugging Face": "@HuggingFace", "Meta AI": "@aiatmeta", "Microsoft": "@Microsoft", "Alphabet / Google": "@Google",
  "Apple": "@Apple", "Tesla": "@tesla", "Figure AI": "@figureai", "Unitree": "@unitreerobotics",
  "Physical Intelligence": "@physicalintelligence", "Boston Dynamics": "@BostonDynamics", "Mistral AI": "@MistralAI",
  "xAI (Grok)": "@xai", "Cursor (Anysphere)": "@cursor_ai", "Perplexity": "@perplexity_ai", "Runway": "@runwayml",
  "ElevenLabs": "@elevenlabsio", "Cohere": "@CohereAI", "Databricks": "@Databricks", "SpaceX": "@SpaceX",
  "Waymo": "@Waymo", "IBM": "@IBM", "AMD": "@AMD", "Intel": "@Intel", "Agility Robotics": "@AgilityRobotics",
  "1X": "@1x_tech", "Replit": "@replit", "LangChain": "@LangChain", "Cloudflare": "@cloudflare",
  "GitHub": "@GitHub", "Vercel (v0)": "@VercelHQ", "Neuralink": "@neuralink", "Stability AI": "@StabilityAI",
};
const HF = {
  "OpenAI": ["openai"], "Google DeepMind": ["google"], "xAI (Grok)": ["xai-org"], "Meta AI": ["meta-llama", "facebook"],
  "Microsoft AI": ["microsoft"], "Amazon AGI / Nova": ["amazon"], "Apple Machine Learning": ["apple"],
  "Mistral AI": ["mistralai"], "Cohere": ["CohereLabs", "CohereForAI"], "AI21 Labs": ["ai21labs"], "Reka": ["RekaAI"],
  "DeepSeek": ["deepseek-ai"], "Alibaba Qwen": ["Qwen"], "Moonshot AI (Kimi)": ["moonshotai"], "Zhipu AI (Z.ai / GLM)": ["zai-org"],
  "MiniMax": ["MiniMaxAI"], "StepFun": ["stepfun-ai"], "Baichuan": ["baichuan-inc"], "01.AI": ["01-ai"],
  "ByteDance Seed (Doubao)": ["ByteDance-Seed"], "Baidu (Ernie)": ["baidu"], "Tencent Hunyuan": ["tencent"],
  "Sakana AI": ["SakanaAI"], "Aleph Alpha": ["Aleph-Alpha"], "TII (Falcon)": ["tiiuae"], "Sarvam AI": ["sarvamai"],
  "Krutrim": ["krutrim-ai-labs"], "Naver (HyperCLOVA)": ["naver-hyperclovax"], "LG AI Research (Exaone)": ["LGAI-EXAONE"],
  "Upstage (Solar)": ["upstage"], "Nvidia": ["nvidia"], "IBM": ["ibm-granite"], "Salesforce": ["Salesforce"],
  "Snowflake": ["Snowflake"], "Databricks": ["databricks"], "ServiceNow": ["ServiceNow-AI"], "Hugging Face": ["HuggingFaceTB"],
  "Ai2 (Allen Institute for AI)": ["allenai"], "EleutherAI": ["EleutherAI"], "Nous Research": ["NousResearch"],
  "Prime Intellect": ["PrimeIntellect"], "Stability AI": ["stabilityai"], "Black Forest Labs (Flux)": ["black-forest-labs"],
  "Unsloth": ["unsloth"], "Xiaomi MiMo": ["XiaomiMiMo"], "Meituan LongCat": ["meituan-longcat"],
  "Ant Group (inclusionAI / Ling)": ["inclusionAI"], "Shanghai AI Lab (InternLM)": ["internlm"], "BAAI (Beijing Academy of AI)": ["BAAI"],
  "Skywork (Kunlun Tech)": ["Skywork"], "ModelBest (MiniCPM)": ["openbmb"], "Kuaishou (Kwai, Kolors)": ["Kwai-Kolors"],
  "Yandex (YandexGPT)": ["yandex"], "Sber (GigaChat, Kandinsky)": ["ai-sage", "ai-forever"], "T-Bank (T-Pro; site may block non-Russian visitors)": ["t-tech"],
  "Kyutai": ["kyutai"], "H Company": ["Hcompany"], "Preferred Networks": ["pfnet"], "Kakao": ["kakaocorp"],
  "Intel": ["Intel"], "AMD": ["amd"], "Qualcomm": ["qualcomm"], "EvolutionaryScale": ["EvolutionaryScale"],
  "Arc Institute": ["arcinstitute"], "Perplexity": ["perplexity-ai"], "JetBrains (Kotlin)": ["JetBrains"], "Writer": ["Writer"],
  "Cerebras": ["cerebras"], "SambaNova": ["sambanovasystems"], "Together AI": ["togethercomputer"], "Mozilla.ai": ["mozilla-ai"],
  "ggml / llama.cpp": ["ggml-org"], "LM Studio": ["lmstudio-community"], "Jan": ["janhq", "Menlo"], "Physical Intelligence": [],
  "Liquid AI": ["LiquidAI"], "Suno": ["suno"], "Apple": [], "Microsoft": [], "Google Cloud": [],
};

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function get(url, accept = "*/*") {
  try {
    const r = await fetch(url, { headers: { "user-agent": UA, accept }, redirect: "follow", signal: AbortSignal.timeout(TIMEOUT) });
    const text = r.ok ? (await r.text()).slice(0, 2_000_000) : "";
    return { ok: r.ok, status: r.status, url: r.url, text };
  } catch (e) {
    return { ok: false, status: 0, url, text: "", error: String(e.message || e) };
  }
}
async function pool(list, n, fn) {
  const out = []; let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < list.length) { const k = i++; out[k] = await fn(list[k], k); } }));
  return out;
}

// Minimal feed check: is it RSS/Atom, how many entries, newest date, feed title.
function checkFeed(text) {
  if (!/<(rss|feed|rdf:RDF)[\s>]/i.test(text)) return null;
  const entries = text.match(/<(item|entry)[\s>]/gi)?.length || 0;
  if (!entries) return null;
  const dates = [...text.matchAll(/<(pubDate|published|updated|dc:date)>([^<]+)</gi)].map(m => Date.parse(m[2].trim())).filter(Number.isFinite);
  const newest = dates.length ? Math.max(...dates) : 0;
  const title = (text.match(/<title[^>]*>(?:<!\[CDATA\[)?([^<\]]*)/i)?.[1] || "").trim();
  return { entries, newest, title };
}
const fresh = f => f && (!f.newest || Date.now() - f.newest < MAX_AGE_DAYS * 864e5);

function feedLinks(html, base) {
  const out = [];
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = m[0];
    if (!/rel=["']?alternate/i.test(tag) || !/type=["']?application\/(rss|atom)\+xml/i.test(tag)) continue;
    const href = tag.match(/href=["']([^"']+)["']/i)?.[1];
    if (!href || /comments/i.test(href)) continue;
    try { out.push(new URL(href.replace(/&amp;/g, "&"), base).href); } catch {}
  }
  return out;
}
function youtubeLinks(html) {
  const out = new Set();
  for (const m of html.matchAll(/https?:\/\/(?:www\.)?youtube\.com\/(@[\w.\-]+|channel\/UC[\w-]{22}|c\/[\w.\-]+|user\/[\w.\-]+)/gi)) out.add(m[1]);
  return [...out];
}

const PATHS = ["/rss.xml", "/feed.xml", "/feed", "/blog/rss.xml", "/blog/feed", "/blog/feed.xml", "/news/rss.xml", "/atom.xml", "/index.xml", "/blog/index.xml"];

async function findFeeds(c) {
  const found = new Map(); // url -> info
  const tryFeed = async url => {
    if (found.has(url) || found.size >= 2) return;
    const r = await get(url, "application/rss+xml, application/atom+xml, application/xml, text/xml");
    const f = r.ok && checkFeed(r.text);
    if (fresh(f)) found.set(r.url || url, f);
  };
  for (const u of RSS[c.name] || []) await tryFeed(u);
  const home = await get("https://" + c.website, "text/html");
  if (found.size < 1) {
    for (const u of feedLinks(home.text, home.url || "https://" + c.website).slice(0, 4)) await tryFeed(u);
  }
  if (found.size < 1) {
    for (const p of ["/blog", "/news"]) {
      const page = await get(new URL(p, "https://" + c.website).href, "text/html");
      if (page.ok) for (const u of feedLinks(page.text, page.url).slice(0, 3)) await tryFeed(u);
      if (found.size) break;
    }
  }
  if (found.size < 1) {
    const origin = new URL(home.url || "https://" + c.website).origin;
    for (const p of PATHS) { await tryFeed(origin + p); if (found.size) break; }
  }
  return { feeds: [...found].map(([url, f]) => ({ url, title: f.title, entries: f.entries, newest: f.newest })), home };
}

async function resolveChannel(ref) {
  if (/^channel\/UC/.test(ref)) return ref.slice(8);
  const r = await get("https://www.youtube.com/" + ref, "text/html");
  if (!r.ok) return null;
  return r.text.match(/"externalId":"(UC[\w-]{22})"/)?.[1] || r.text.match(/youtube\.com\/channel\/(UC[\w-]{22})/)?.[1] || null;
}
async function findYoutube(c, homeHtml) {
  const refs = [...new Set([YT[c.name], ...youtubeLinks(homeHtml || "")].filter(Boolean))].slice(0, 3);
  for (const ref of refs) {
    const id = await resolveChannel(ref);
    if (!id) continue;
    const feed = await get(`https://www.youtube.com/feeds/videos.xml?channel_id=${id}`, "application/atom+xml");
    const f = feed.ok && checkFeed(feed.text);
    if (fresh(f)) return { channel: id, title: f.title, handle: ref };
  }
  return null;
}

async function findHF(c) {
  const out = [];
  for (const org of HF[c.name] ?? c.github.slice(0, 2)) {
    const r = await get(`https://huggingface.co/api/models?author=${encodeURIComponent(org)}&sort=createdAt&direction=-1&limit=1`, "application/json");
    let list = []; try { list = JSON.parse(r.text); } catch {}
    if (!Array.isArray(list) || !list.length) continue;
    // Guessed (not curated) orgs must look like the company: compare the org's display name.
    if (!HF[c.name]) {
      const o = await get(`https://huggingface.co/api/organizations/${encodeURIComponent(org)}/overview`, "application/json");
      let info = {}; try { info = JSON.parse(o.text); } catch {}
      const norm = s => (s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
      const key = norm(c.name.replace(/\(.*?\)/g, "").split(/[\s\/]/)[0]);
      if (!info.fullname || !(norm(info.fullname).includes(key) || key.includes(norm(info.fullname)))) continue;
    }
    out.push({ org, latest: list[0].createdAt || null });
    await sleep(150);
  }
  return out;
}

const targets = only.length ? companies.filter(c => only.includes(c.id)) : companies;
console.log(`Discovering sources for ${targets.length} companies...`);
let done = 0;
const results = await pool(targets, 12, async c => {
  const { feeds, home } = await findFeeds(c);
  const yt = await findYoutube(c, home.text);
  const hf = await findHF(c);
  done++;
  if (done % 25 === 0) console.log(`  ${done}/${targets.length}`);
  return { id: c.id, name: c.name, feeds, yt, hf, home: home.status };
});

const prev = fs.existsSync("data/sources.json") ? JSON.parse(fs.readFileSync("data/sources.json", "utf8")) : [];
const keepPrev = prev.filter(s => !targets.some(c => c.id === s.company));
const sources = [...keepPrev];
for (const r of results) {
  for (const f of r.feeds) sources.push({ company: r.id, kind: "rss", target: f.url, label: f.title || "Blog" });
  if (r.yt) sources.push({ company: r.id, kind: "youtube", target: r.yt.channel, label: r.yt.title || "YouTube" });
  for (const h of r.hf) sources.push({ company: r.id, kind: "hf", target: h.org, label: "huggingface.co/" + h.org });
}
fs.writeFileSync("data/sources.json", JSON.stringify(sources, null, 1));
const count = k => sources.filter(s => s.kind === k).length;
console.log(`\nSaved data/sources.json: ${count("rss")} feeds, ${count("youtube")} YouTube channels, ${count("hf")} Hugging Face orgs`);
console.log(`Companies with no feed: ${results.filter(r => !r.feeds.length).map(r => r.name).join(", ")}`);
