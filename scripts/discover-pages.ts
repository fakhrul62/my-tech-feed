// For companies with no RSS feed, finds a news/blog index page whose post links can be watched.
// Usage: node scripts/discover-pages.ts            (every company without an rss source)
//        node scripts/discover-pages.ts anthropic  (only these ids)
import fs from "node:fs";
import { extractLinks } from "../worker/lib/extract.ts";

type Company = { id: string; name: string; category: string; website: string; github: string[] };
type Source = { company: string; kind: string; target: string; label: string };

const companies: Company[] = JSON.parse(fs.readFileSync("data/companies.json", "utf8"));
const sources: Source[] = JSON.parse(fs.readFileSync("data/sources.json", "utf8"));
const only = process.argv.slice(2);
const UA = "Mozilla/5.0 (compatible; my-feed/1.0; personal feed reader)";

// Known news pages; still validated like the guesses.
const PAGES: Record<string, string[]> = {
  "Anthropic": ["https://www.anthropic.com/news", "https://www.anthropic.com/engineering", "https://www.anthropic.com/research"],
  "xAI (Grok)": ["https://x.ai/news"],
  "Meta AI": ["https://ai.meta.com/blog/"],
  "DeepSeek": ["https://api-docs.deepseek.com/news/news"],
  "Cohere": ["https://cohere.com/blog"],
  "Perplexity": ["https://www.perplexity.ai/hub"],
  "Thinking Machines Lab": ["https://thinkingmachines.ai/blog/"],
  "Moonshot AI (Kimi)": ["https://moonshotai.github.io/"],
  "Character.AI": ["https://blog.character.ai/"],
  "Midjourney": ["https://updates.midjourney.com/"],
  "Runway": ["https://runwayml.com/news", "https://runwayml.com/research"],
  "Cognition (Devin)": ["https://cognition.ai/blog"],
  "Scale AI": ["https://scale.com/blog"],
  "Figure AI": ["https://www.figure.ai/news"],
  "Physical Intelligence": ["https://www.physicalintelligence.company/blog"],
  "Groq (chips, not Grok)": ["https://groq.com/blog", "https://groq.com/news"],
  "Cerebras": ["https://www.cerebras.ai/blog"],
  "Isomorphic Labs": ["https://www.isomorphiclabs.com/articles"],
  "Neuralink": ["https://neuralink.com/updates/"],
  "SpaceX": ["https://www.spacex.com/updates/"],
  "Tesla": ["https://www.tesla.com/blog"],
  "Black Forest Labs (Flux)": ["https://bfl.ai/blog"],
  "Unsloth": ["https://unsloth.ai/blog"],
  "LlamaIndex": ["https://www.llamaindex.ai/blog"],
  "Notion": ["https://www.notion.com/blog", "https://www.notion.com/releases"],
  "Harvey": ["https://www.harvey.ai/blog"],
  "Glean": ["https://www.glean.com/blog"],
  "Mercor": ["https://www.mercor.com/blog/"],
  "OpenCode": ["https://opencode.ai/docs/"],
  "Palantir": ["https://blog.palantir.com/"],
  "Poolside": ["https://poolside.ai/blog"],
  "Luma AI": ["https://lumalabs.ai/news"],
  "Synthesia": ["https://www.synthesia.io/blog"],
  "HeyGen": ["https://www.heygen.com/blog"],
};
const GUESS = ["/news", "/blog", "/research", "/newsroom", "/en/news", "/en/blog", "/updates", "/changelog", "/press"];

async function get(url: string) {
  try {
    const r = await fetch(url, { headers: { "user-agent": UA, accept: "text/html" }, redirect: "follow", signal: AbortSignal.timeout(12000) });
    return { ok: r.ok, url: r.url, text: r.ok ? (await r.text()).slice(0, 3_000_000) : "" };
  } catch { return { ok: false, url, text: "" }; }
}

const withFeed = new Set(sources.filter(s => s.kind === "rss").map(s => s.company));
const targets = companies.filter(c => only.length ? only.includes(c.id) : !withFeed.has(c.id));
console.log(`Looking for news pages for ${targets.length} companies...`);

const found: Source[] = [];
let i = 0, done = 0;
await Promise.all(Array.from({ length: 12 }, async () => {
  while (i < targets.length) {
    const c = targets[i++];
    const origin = "https://" + c.website.split("/")[0];
    const urls = PAGES[c.name] ?? GUESS.map(p => origin + p);
    let kept = 0;
    for (const u of urls) {
      if (kept >= (PAGES[c.name] ? 3 : 1)) break;
      const r = await get(u);
      if (!r.ok) continue;
      const links = extractLinks(r.text, r.url);
      if (links.length >= 3) {
        found.push({ company: c.id, kind: "page", target: r.url, label: `${new URL(r.url).host}${new URL(r.url).pathname}`.replace(/\/$/, "") });
        console.log(`  ${c.name.padEnd(32)} ${String(links.length).padStart(3)} links  ${r.url}  e.g. "${links[0].title.slice(0, 60)}"`);
        kept++;
      }
    }
    done++;
  }
}));

const ids = new Set(targets.map(c => c.id));
const merged = [...sources.filter(s => !(s.kind === "page" && ids.has(s.company))), ...found];
fs.writeFileSync("data/sources.json", JSON.stringify(merged, null, 1));
console.log(`\nAdded ${found.length} page sources for ${new Set(found.map(f => f.company)).size} companies.`);
