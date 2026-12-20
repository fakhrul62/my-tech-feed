<div align="center">

# my-feed

**A personal, always-on feed of what ~300 AI and tech companies ship: models, releases, posts, papers, repos, videos and discussions, in one place.**

[**Live demo → my-tech-feed.pages.dev**](https://my-tech-feed.pages.dev)

![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers%20%2B%20Pages%20%2B%20D1-F38020?logo=cloudflare&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![Hono](https://img.shields.io/badge/Hono-4-E36002?logo=hono&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-lightgrey.svg)

![my-feed home page with the Headlines section](docs/screenshots/home.png)

</div>

## Why

Keeping up with AI means checking dozens of blogs, GitHub orgs, Hugging Face pages and YouTube channels every day.
my-feed checks them for you around the clock. It ranks what matters and shows everything in one fast, minimal feed,
with the full content one click away.

It runs entirely on Cloudflare's free plan.

## Features

**Feed**
- **Live card grid** that checks for new updates every 30 seconds. A "N new updates · show" button loads them without moving the page.
- **Headlines.** The single biggest story of the day, week, month or year, plus the runners-up. They're ranked by a significance score (see [How ranking works](#how-ranking-works)).
- **Big news view.** New models, launches and major releases only.
- **Filters.** By type (models, releases, posts, papers, repos, videos, discussions), by company and by category, with full-text search.
- **Noise control.** Code pushes are grouped per org per hour. Pre-releases, per-commit builds, quantized model copies and YouTube Shorts are marked minor, and minor updates can be hidden.

**Reading**
- **Every update opens inside the app** with its full content:

  | Update | What opens |
  |---|---|
  | Blog posts and papers | Reader view, extracted with Mozilla Readability in the browser |
  | YouTube videos | Playable in place |
  | Hugging Face models | Model card with downloads, likes and task |
  | New repos | README |
  | Releases | Full release notes |
  | Code pushes | The actual commit messages |
  | Hacker News discussions | The linked article plus the top comments |

- **Instant pages.** A card's content starts loading when you hover over, focus or tap it. Extracted articles are cached in the database, so every later read is instant.
- **Sharing.** Your device's share menu, copy link, X, LinkedIn, Reddit, Hacker News, Facebook, WhatsApp, Telegram, Bluesky, Threads and email. You can share either the original link or your my-feed page.

**Social**
- **A separate Social page** with what developers and AI companies are saying:
  - Bluesky posts from ~33 AI developers and company accounts.
  - Mastodon hashtag timelines (#claude, #claudecode, #anthropic, #openai, #gemini, #llm, #localllama).
  - Reddit (r/ClaudeAI, r/LocalLLaMA, r/OpenAI and more; needs a free Reddit API key).
  - Live incidents from status pages (Anthropic, OpenAI, GitHub, Cloudflare, Google Cloud, Hugging Face, Cursor, Groq, Perplexity).
- **Watch topics.** Add phrases like "rate limit", "limits reset", "quota" or "Antigravity". Anything matching, from every source, is highlighted under **Watching**, with optional desktop alerts.
- **Company tags.** Posts are linked to the company they mention ("Claude" → Anthropic).
- **Noise filtering.** Reposts, bot accounts, non-English posts and scheduled-maintenance notices are left out.

**Personal**
- **Favorites, saved items and read state,** stored in your browser.
- **Desktop alerts** for big news from your favorite companies.
- **Keyboard first:**

  | Key | Action |
  |---|---|
  | `Ctrl/Cmd K` | Jump to any company or view |
  | `j` / `k` | Move between cards |
  | `Enter` | Open the update |
  | `o` | Open the original |
  | `s` | Save |
  | `/` | Search |

- **Official logos and brand colors** for each company. Every card gets a subtle tint in the company's color.
- **Installable on phones** as an app (PWA), with a responsive layout.

**Operations**
- **Sources and health page.** Every source, when it was last checked, and what's failing.
- **Self-healing schedule.** Important sources are checked every 15–30 minutes. Failing sources back off automatically, and unchanged sources cost almost nothing thanks to ETag / Last-Modified.

<table>
<tr>
<td width="50%"><img src="docs/screenshots/reader.png" alt="Reader view of a blog post" /><br /><sub>Reader view with the share box</sub></td>
<td width="50%"><img src="docs/screenshots/company.png" alt="Company page" /><br /><sub>Company page with a 14-day activity chart</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/social.png" alt="Social page, Watching tab" /><br /><sub>Social: watch topics highlighted across every source</sub></td>
<td width="50%"><img src="docs/screenshots/sources.png" alt="Sources and health page" /><br /><sub>Sources and health</sub></td>
</tr>
</table>

## What it tracks

**297 companies in 17 categories**, from `data/companies.json`:

| Category | Examples |
|---|---|
| Frontier labs (US/West) | OpenAI, Anthropic, Google DeepMind, xAI, Meta AI, Mistral |
| Frontier labs (China) | DeepSeek, Qwen, Moonshot (Kimi), Zhipu (GLM), MiniMax, Xiaomi MiMo |
| Frontier labs (Rest of world) | Sakana AI, Aleph Alpha, TII (Falcon), Sarvam AI, Kyutai |
| Russia | Yandex, Sber (GigaChat), T-Bank, VK |
| Big Tech | Microsoft, Apple, Amazon, Nvidia, Tesla, IBM, Tencent |
| Chips & hardware | AMD, Intel, TSMC, Groq, Cerebras, Tenstorrent |
| Cloud & compute | CoreWeave, Lambda, Together AI, Modal, Cloudflare |
| Open source & dev | Hugging Face, Ollama, vLLM, PyTorch, LangChain, llama.cpp |
| AI apps & agents | Cursor, Cognition, Perplexity, OpenCode, Cline, Zed, ElevenLabs |
| …and more | Data & enterprise, robotics, science & bio, quantum, BCI, space, energy, investors |

**About 720 sources:**

| Source | How it's read | What it produces |
|---|---|---|
| GitHub org events | REST API with ETags (304s are free) | Releases, new public repos, pushes to main |
| Blog / news RSS & Atom | Conditional GET, lightweight regex parser | Posts, papers |
| News-page watcher | New post links on a company's news page, plus each post's `og:` metadata | Posts, for companies without RSS |
| Hugging Face | `/api/models?author=…` | New models, with likes and downloads |
| YouTube | Channel Atom feeds | Videos |
| Hacker News | Algolia front-page API | Discussions mentioning a tracked company |
| Bluesky | Public AppView `getAuthorFeed` (no login) | Social posts from developers and companies |
| Mastodon | Public hashtag timelines | Social posts on #claude, #openai, #llm… |
| Reddit | OAuth app-only API (free key) | Subreddit posts with scores and comment counts |
| Status pages | Statuspage / incident RSS | Incidents and outages |

The sources were discovered automatically (`npm run discover`) and every one was validated before it was kept.

## How it works

```mermaid
flowchart LR
  subgraph Cloudflare
    C[Collector Worker<br/>cron, every minute] -->|~25 due sources per run| S[(D1 database)]
    P[Pages: React app + /api<br/>Hono] --> S
  end
  C --> GH[GitHub] & RSS[Blogs / RSS] & NP[News pages] & HF[Hugging Face] & YT[YouTube] & HN[Hacker News]
  U((You)) -->|my-tech-feed.pages.dev| P
  P -. reader view: original page .-> U
```

- **Collector** (`worker/collect.ts`)
  - **Each run** picks the most overdue sources, about 25 per run, staying under the free plan's 50-subrequest limit. Rate-sensitive hosts like YouTube get per-run caps. It stores new items and schedules each source's next check.
  - **How often:** frontier labs, Big Tech, open source and AI apps every 15–30 minutes; everyone else every 1–4 hours.
  - **Failures** double the wait each time, up to a day.
- **API** (`worker/index.ts`): a Hono app serving the feed, new-item counts, headlines, company and source pages, and reader-view extras. It's deployed as the Pages project's `_worker.js`, and only `/api/*` runs code.
- **Reader view**
  - The server streams the original page untouched, served as an inert download so nothing in it can run.
  - The browser extracts the article with Readability, sanitizes it with DOMPurify, and saves it back to the database for next time.
  - This keeps the server within the free plan's 10 ms CPU limit.

### How ranking works

Every update gets an **importance** level when it's collected (`worker/lib/classify.ts`):

| Level | Examples |
|---|---|
| Big news | New models from frontier labs, launches ("Introducing…", "now available"), major releases from top-tier companies |
| Normal | Regular releases, posts, papers, repos, videos |
| Minor | Pre-releases, per-commit builds, quantized or adapter copies of models, YouTube Shorts, code pushes, chatter |

**Headlines** (`worker/db.ts → headlines`) ranks the period's updates by a **significance score**. The score combines:
- importance
- the company's tier
- launch wording
- **Hacker News points** for the same story, or for that company on the same day
- Hugging Face likes (log-scaled)
- recency within the period

Each company gets one spot, so a single lab can't fill the list. The reasons a story ranked are shown on it, for example "New model · 1,808 likes on Hugging Face".

## Tech stack

| Layer | Choice |
|---|---|
| Frontend | React 19, React Router 7, TanStack Query 5, TypeScript, Vite 7 |
| Rendering | Mozilla Readability, marked, DOMPurify, simple-icons |
| API | Hono 4 on Cloudflare Pages Functions (advanced mode) |
| Collector | Cloudflare Workers Cron Trigger |
| Database | Cloudflare D1 (SQLite) |
| Tests | `node --test` (runs TypeScript directly on Node 22+) |

## Getting started

Requirements: Node.js 22 or later, and a GitHub account (for a read-only token).

```bash
git clone https://github.com/fakhrul62/my-tech-feed.git
cd my-tech-feed
npm install
cp .dev.vars.example .dev.vars    # add a GitHub token (see below)
npm run dev                       # local database + API + app + a local every-minute cron
```

Open http://localhost:5173. The feed fills up within a few minutes as the collector works through the sources.

**GitHub token:** create a fine-grained token at <https://github.com/settings/personal-access-tokens/new> with
**Public repositories (read-only)** access and no other permissions. It only raises the API rate limit.

## Deployment

my-feed runs as two Cloudflare pieces that share one D1 database:

| Piece | Config | Role |
|---|---|---|
| Pages project `my-tech-feed` | `deploy/pages/wrangler.jsonc` | Website + `/api` at `https://<project>.pages.dev` |
| Worker `my-tech-feed-collector` | `deploy/collector/wrangler.jsonc` | Collector on a cron, no public address |

The root `wrangler.jsonc` is only for local development.

**First-time setup:**

```bash
npx wrangler login
npx wrangler d1 create my-tech-feed     # copy the database_id into both deploy/*/wrangler.jsonc files
npm run db:setup:remote                 # tables, companies and sources
npx wrangler pages project create my-tech-feed --production-branch main --force
npx wrangler secret put GITHUB_TOKEN -c deploy/collector/wrangler.jsonc
npx wrangler pages secret put GITHUB_TOKEN --project-name my-tech-feed
npx wrangler pages secret put ADMIN_TOKEN --project-name my-tech-feed
npm run deploy
```

`--force` creates a classic Pages project, which gets the `<name>.pages.dev` address.
New cron schedules can take a few minutes to start firing.

**Deploying changes:** `npm run deploy` builds the app and deploys both pieces.

**Making it private:** the site is public by default. Cloudflare Access (free for up to 50 users) can limit it to your own email.

### Configuration

| Name | Where | Purpose |
|---|---|---|
| `GITHUB_TOKEN` | Secret (collector and Pages) | Read-only GitHub token. GitHub sources are skipped while it's missing. |
| `ADMIN_TOKEN` | Secret (Pages) | Protects `POST /api/admin/collect` (a manual collector run) |
| `REDDIT_CLIENT_ID`, `REDDIT_CLIENT_SECRET` | Secrets (collector) | A free Reddit app (reddit.com/prefs/apps). Reddit sources are skipped while missing. |
| `BATCH_SIZE` | Variable | Sources checked per run (default 28; stay under the free plan's 50 outside requests per run) |

## Adding companies or sources

Social accounts, hashtags, subreddits and status pages live in `data/social.json`.

1. Add the company to `data/companies.json` (id, name, category, website, GitHub handles).
2. Find and download its sources and assets. Each script takes company ids:
   ```bash
   node scripts/discover.mjs <id>           # RSS feeds, YouTube channel, Hugging Face org
   node scripts/discover-pages.ts <id>      # a watchable news page, if it has no RSS
   node scripts/fetch-logos.mjs <id>        # official logo into public/logos/
   node scripts/discover-colors.mjs         # brand colors
   ```
   You can also edit `data/sources.json` by hand.
3. Load the changes and deploy:
   ```bash
   npm run db:setup:remote && npm run deploy
   ```
   Collected items and source history are kept.

## Project structure

```
data/              companies.json, sources.json, brand-colors.json, logos.json
db/                migrations/ (schema) and seed.sql (generated)
deploy/            pages/ and collector/ Wrangler configs for production
scripts/           source discovery, logo and color fetchers, seed builder, deploy, local cron
worker/            API (index.ts, db.ts, extra.ts), collector (collect.ts),
                   sources/ (one fetcher per source type), lib/ (parsers, ranking rules)
src/               React app: pages/ (feed, update, sources), components/, reader view, sharing
public/            logos/, icon, web app manifest
tests/             parser and ranking tests (npm test)
mockup/            the original single-file design mockup
docs/screenshots/  images used in this README
```

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Local API + app + a cron that runs the collector every minute |
| `npm test` | Parser and ranking tests |
| `npm run build` | Type-check and build the app |
| `npm run deploy` | Build and deploy the site (Pages) and the collector (Worker) |
| `npm run discover` | Re-scan every company for feeds, news pages, YouTube, Hugging Face, colors and logos |
| `npm run db:setup:remote` | Apply migrations and load companies and sources into the production database |

## Known limitations

- **YouTube** often answers `503` to automated feed requests, including from Cloudflare's servers. YouTube checks are capped per run and back off when they fail. Switching to the YouTube Data API (free key) would make this reliable.
- **X/Twitter, Threads, Instagram, Facebook and LinkedIn** are not covered:
  - X's official API is pay-per-use.
  - Threads keyword search needs Meta app review.
  - Instagram only exposes business and creator accounts through Meta's API.
  - Facebook and LinkedIn have no practical public read access.
- **Reddit** blocks anonymous access, so it needs a Reddit API key. Reddit has also limited self-service app creation ("Max clients have been reached"), so new keys may require requesting access through Reddit's API registration form. Free Reddit archives (Arctic Shift, Pullpush) lag by days, so they are not used.
- **Bluesky keyword search** needs a login. Only the listed accounts are followed.
- **Some sites block bots** (403) or don't answer in time. They show up as failing on the Sources page and are retried less often.
- **GitHub's events API** no longer reports commit counts, so code activity is shown as pushes to the main branch.
- **The free plan** allows 10 ms of CPU per run. If runs fail with "exceeded CPU", lower `BATCH_SIZE`, or use the $5/month Workers Paid plan, which also allows more frequent checks.

## Disclaimer

Company names, logos and trademarks belong to their owners. They're used only to identify each company's updates
in this personal feed. my-feed links to the original source of every update, and reader views are fetched on
demand for personal reading.

## License

[MIT](LICENSE)
