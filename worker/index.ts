// my-feed Worker: JSON API under /api, the React app for every other path, and the collector on a cron.
import { Hono } from "hono";
import type { Env } from "./types.ts";
import { collect } from "./collect.ts";
import { getExtra, pageProxy, saveArticle } from "./extra.ts";
import { countNew, getCompany, getItem, headlines, listCompanies, listItems, listSources, socialSummary, stats, type Filters } from "./db.ts";

const api = new Hono<{ Bindings: Env }>().basePath("/api");

api.use("*", async (c, next) => {
  await next();
  if (!c.res.headers.has("cache-control")) c.header("cache-control", "no-store");
});

function filters(q: (k: string) => string | undefined): Filters {
  const list = (k: string) => q(k)?.split(",").map(s => s.trim()).filter(Boolean);
  return {
    kinds: list("kind"), company: q("company") || undefined, category: q("category") || undefined, q: q("q")?.trim() || undefined,
    min: Number(q("min")) || undefined, before: q("before") || undefined, limit: Number(q("limit")) || undefined,
    commits: q("commits") === "1", buzz: q("buzz") === "0" ? false : undefined, ids: list("ids"),
    src: list("src"), any: q("any")?.split("|").map(s => s.trim()).filter(Boolean),
  };
}

api.get("/items", async c => c.json({ ...(await listItems(c.env, filters(k => c.req.query(k)))), now: Date.now() }));
api.get("/new", async c => {
  const since = Number(c.req.query("since")) || Date.now();
  return c.json({ ...(await countNew(c.env, filters(k => c.req.query(k)), since)), now: Date.now() });
});
api.get("/items/:id", async c => {
  const item = await getItem(c.env, c.req.param("id"));
  return item ? c.json(item) : c.json({ error: "Not found" }, 404);
});
// Reader view and other extras for an update's page.
api.get("/items/:id/page", c => pageProxy(c.env, c.req.param("id")));
api.get("/items/:id/extra", c => getExtra(c.env, c.req.param("id"), c.req.query("part") || ""));
api.post("/items/:id/article", c => saveArticle(c.env, c.req.param("id"), c.req.raw));
api.get("/companies", async c => c.json(await listCompanies(c.env)));
api.get("/companies/:id", async c => {
  const from = Number(c.req.query("from")) || Date.now() - 13 * 864e5;
  const co = await getCompany(c.env, c.req.param("id"), from);
  return co ? c.json(co) : c.json({ error: "Not found" }, 404);
});
api.get("/stats", async c => c.json(await stats(c.env, Number(c.req.query("from")) || Date.now() - 864e5)));
api.get("/sources", async c => c.json(await listSources(c.env)));
api.get("/social/summary", async c => c.json(await socialSummary(c.env, Number(c.req.query("from")) || Date.now() - 864e5)));
api.get("/headlines", async c => c.json(await headlines(c.env, Number(c.req.query("from")) || Date.now() - 864e5, Math.min(Number(c.req.query("n")) || 6, 12))));

// Manual collector run: POST /api/admin/collect?n=25  (or &source=<id>), with "Authorization: Bearer <ADMIN_TOKEN>"
api.post("/admin/collect", async c => {
  const token = c.env.ADMIN_TOKEN;
  if (!token || c.req.header("authorization") !== `Bearer ${token}`) return c.json({ error: "Forbidden" }, 403);
  const n = Number(c.req.query("n")) || undefined;
  const source = c.req.query("source");
  return c.json(await collect(c.env, { limit: n, sourceIds: source ? source.split(",") : undefined }));
});

api.notFound(c => c.json({ error: "Not found" }, 404));
api.onError((err, c) => {
  console.error(err);
  return c.json({ error: "Server error" }, 500);
});

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(req.url);
    if (url.pathname.startsWith("/api/") || url.pathname === "/api") return api.fetch(req, env, ctx);
    return env.ASSETS.fetch(req);
  },
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(collect(env).then(s => console.log(`collector: checked ${s.checked}, new ${s.newItems}, errors ${s.errors.length}, ${s.ms}ms`)));
  },
} satisfies ExportedHandler<Env>;
