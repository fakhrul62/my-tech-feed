// Social: posts from Bluesky, Mastodon and Reddit, status-page incidents, and "Watching" (anything that
// matches your watch topics, from every source).
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { siBluesky, siMastodon, siReddit } from "simple-icons";
import { api, type Filters, type Item } from "../api.ts";
import { actions, useStore } from "../store.ts";
import { Logo, SaveIcon, ShareIcon } from "../components/Cards.tsx";
import { quickShare } from "../share.tsx";
import { KIND_LABEL, ago, host, startOfToday, useNow } from "../util.ts";

const TABS = [
  { id: "all", label: "All", src: ["bluesky", "mastodon", "reddit", "status"] },
  { id: "bluesky", label: "Bluesky", src: ["bluesky"] },
  { id: "mastodon", label: "Mastodon", src: ["mastodon"] },
  { id: "reddit", label: "Reddit", src: ["reddit"] },
  { id: "status", label: "Status", src: ["status"] },
  { id: "watch", label: "Watching", src: [] },
] as const;

const icon = (i: { path: string }, size = 14) => <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true"><path d={i.path} fill="currentColor" /></svg>;
const PLATFORM: Record<string, { name: string; icon: ReactNode }> = {
  bluesky: { name: "Bluesky", icon: icon(siBluesky) },
  mastodon: { name: "Mastodon", icon: icon(siMastodon) },
  reddit: { name: "Reddit", icon: icon(siReddit) },
};
const STATUS_ICON = <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M12 7v6M12 16.5v.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>;
const HEART = <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>;
const UP = <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M12 5 5 13h4.5v6h5v-6H19z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>;
const REPOST = <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M7 7h10l-2.5-2.5M17 17H7l2.5 2.5M17 7v5M7 17v-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const REPLY = <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>;

const platformOf = (it: Item) => it.kind === "status" ? "status" : (it.meta?.platform as string) || it.id.split("-")[0];
const fmt = (n: number) => (n >= 10000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));

// Wraps matches of the watch topics in <mark>.
function Marked({ text, terms }: { text: string; terms: string[] }) {
  if (!terms.length || !text) return <>{text}</>;
  const re = new RegExp(`(${terms.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  return <>{text.split(re).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))}</>;
}

function Avatar({ it }: { it: Item }) {
  const [broken, setBroken] = useState(false);
  const src = it.meta?.avatar as string | undefined;
  if (src && !broken) return <img className="post-av" src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />;
  return <Logo name={it.meta?.author || it.company_name || "?"} id={it.company_id} link={false} color={it.color} size="lg" />;
}

export function PostRow({ it, terms, now }: { it: Item; terms: string[]; now: number }) {
  const { saved } = useStore();
  const isSaved = saved.includes(it.id);
  const p = platformOf(it);
  const social = it.kind === "social";
  const m = it.meta || {};
  const where = p === "reddit" ? `r/${m.subreddit}` : p === "mastodon" ? `#${m.tag}` : p === "status" ? `${it.company_name} status` : null;
  const body = social && p !== "reddit" ? (it.summary || it.title) : it.summary;
  const images: string[] = (m.images || []).slice(0, 4);
  return (
    <article className={"post" + (it.kind === "status" ? " incident" : "") + (it.importance >= 2 && social ? " hot" : "")}>
      <Avatar it={it} />
      <div className="post-main">
        <div className="post-head">
          <span className="post-name">{social ? m.author : it.company_name || "Unknown"}</span>
          {social && m.handle && p !== "reddit" && <span className="post-handle">@{m.handle}</span>}
          {p === "reddit" && <span className="post-handle">u/{m.author}</span>}
          <span className="post-src">{p === "status" ? STATUS_ICON : PLATFORM[p]?.icon}{where || PLATFORM[p]?.name || KIND_LABEL[it.kind]}</span>
          {it.company_id && social && <Link className="post-co" to={`/c/${it.company_id}`}>{it.company_name}</Link>}
          <span className="post-time" title={new Date(it.published_at).toLocaleString()}>{ago(it.published_at, now)}</span>
        </div>
        {(!social || p === "reddit") && (
          social || it.kind === "status"
            ? <a className="post-title" href={it.url || "#"} target="_blank" rel="noopener"><Marked text={it.title} terms={terms} /></a>
            : <Link className="post-title" to={`/i/${it.id}`}><Marked text={it.title} terms={terms} /></Link>
        )}
        {m.flair && <span className="post-flair">{m.flair}</span>}
        {body && <p className={"post-text" + (social && p !== "reddit" ? " full" : "")}><Marked text={body} terms={terms} /></p>}
        {images.length > 0 && (
          <div className={"post-imgs n" + images.length}>
            {images.map(src => <img key={src} src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={e => ((e.target as HTMLElement).style.display = "none")} />)}
          </div>
        )}
        {m.link?.url && (
          <a className="post-card" href={m.link.url} target="_blank" rel="noopener">
            <b>{m.link.title || host(m.link.url)}</b>
            {m.link.description && <span>{m.link.description}</span>}
            <em>{host(m.link.url).split("/")[0]}</em>
          </a>
        )}
        <div className="post-foot">
          {social && <span title={p === "reddit" ? "Score" : "Likes"}>{p === "reddit" ? UP : HEART}{fmt(m.likes || 0)}</span>}
          {social && p !== "reddit" && <span title="Reposts">{REPOST}{fmt(m.reposts || 0)}</span>}
          {social && <span title="Replies">{REPLY}{fmt(m.replies || 0)}</span>}
          <span className="post-acts">
            {it.url && <a href={it.url} target="_blank" rel="noopener">Open{p in PLATFORM ? ` on ${PLATFORM[p].name}` : ""} ↗</a>}
            <button className="act" aria-label="Share" title="Share" onClick={() => quickShare(it.title, it.url || `${location.origin}/i/${it.id}`)}><ShareIcon /></button>
            <button className={"act" + (isSaved ? " on" : "")} aria-pressed={isSaved} aria-label="Save" title="Save" onClick={() => actions.toggleSaved(it.id)}><SaveIcon /></button>
          </span>
        </div>
      </div>
    </article>
  );
}

function WatchBox() {
  const { watch, settings } = useStore();
  const [v, setV] = useState("");
  const enable = async (on: boolean) => {
    if (on && "Notification" in window && Notification.permission !== "granted" && (await Notification.requestPermission()) !== "granted") return;
    actions.setting("watchNotify", on);
  };
  return (
    <div className="soc-box">
      <div className="side-t">Watch topics</div>
      <p className="soc-help">Anything matching these, from every source, shows up under Watching.</p>
      <div className="chips">
        {watch.map(t => <span key={t} className="tchip">{t}<button aria-label={`Stop watching ${t}`} onClick={() => actions.removeWatch(t)}>×</button></span>)}
      </div>
      <form className="addw" onSubmit={e => { e.preventDefault(); actions.addWatch(v); setV(""); }}>
        <input value={v} onChange={e => setV(e.target.value)} placeholder="Add a phrase, e.g. Gemini quota" aria-label="Add a watch topic" />
        <button className="btn" type="submit" disabled={!v.trim()}>Add</button>
      </form>
      {"Notification" in window && (
        <label className="toggle" style={{ padding: "8px 0 0" }}>
          <span>Desktop alerts for matches</span>
          <input type="checkbox" checked={settings.watchNotify} onChange={e => enable(e.target.checked)} />
          <span className="switch" aria-hidden="true" />
        </label>
      )}
    </div>
  );
}

function SourcesBox() {
  const from = startOfToday();
  const { data } = useQuery({ queryKey: ["social-summary", from], queryFn: () => api.socialSummary(from), refetchInterval: 120_000 });
  const rows = [
    ["bluesky", "Bluesky", "accounts"], ["mastodon", "Mastodon", "hashtags"], ["reddit", "Reddit", "subreddits"], ["status", "Status pages", "services"],
  ] as const;
  return (
    <div className="soc-box">
      <div className="side-t"><span>Today</span><Link to="/sources">Sources →</Link></div>
      <dl className="mini" style={{ border: 0, padding: 0, margin: 0 }}>
        {rows.map(([k, name, unit]) => (
          <div key={k}><dt>{name}</dt><dd>{data?.posts[k] ?? 0} posts <span className="dim">· {data?.sources[k]?.total ?? 0} {unit}</span></dd></div>
        ))}
      </dl>
      {data && !data.reddit && (
        <p className="soc-note">Reddit is off: it needs a free Reddit API key. Create an app at reddit.com/prefs/apps, then set REDDIT_CLIENT_ID and REDDIT_CLIENT_SECRET.</p>
      )}
    </div>
  );
}

export default function SocialPage() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.find(t => t.id === params.get("p")) || TABS[0];
  const { watch } = useStore();
  const qc = useQueryClient();
  const now = useNow(30_000);
  const filters: Filters = tab.id === "watch" ? { any: watch } : { src: [...tab.src] };
  const ready = tab.id !== "watch" || watch.length > 0;
  const key = ["social", filters];
  const list = useInfiniteQuery({
    queryKey: key, enabled: ready, initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => api.items(filters, pageParam), getNextPageParam: last => last.next ?? undefined, staleTime: Infinity,
  });
  const items = useMemo(() => list.data?.pages.flatMap(p => p.items) ?? [], [list.data]);
  const since = list.data?.pages[0]?.now;
  const fresh = useQuery({ queryKey: ["social-new", filters, since], enabled: ready && !!since, queryFn: () => api.newCount(filters, since!), refetchInterval: 30_000 });
  const newCount = fresh.data?.count || 0;
  const watchCount = useQuery({ queryKey: ["watch-count", watch.join("|")], enabled: watch.length > 0, queryFn: () => api.newCount({ any: watch }, startOfToday() - 1), refetchInterval: 120_000 });

  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting && list.hasNextPage && !list.isFetchingNextPage) list.fetchNextPage(); }, { root: document.getElementById("center"), rootMargin: "800px" });
    io.observe(el);
    return () => io.disconnect();
  }, [list.hasNextPage, list.isFetchingNextPage, items.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const showNew = async () => { document.getElementById("center")?.scrollTo({ top: 0 }); await qc.resetQueries({ queryKey: key }); };

  return (
    <>
      <div className="head">
        <h1>Social</h1>
        <p>What developers and AI companies are saying: Bluesky, Mastodon and Reddit, plus live incidents from status pages.</p>
      </div>
      <div className="bar">
        {TABS.map(t => (
          <button key={t.id} className={"chip" + (t.id === tab.id ? " on" : "")} aria-pressed={t.id === tab.id} onClick={() => setParams(t.id === "all" ? {} : { p: t.id }, { replace: true })}>
            {t.label}{t.id === "watch" && watchCount.data?.count ? <span className="wcount">{watchCount.data.count}</span> : null}
          </button>
        ))}
        <span className="count">{since ? `Updated ${ago(since, now)}` : ""}</span>
      </div>
      {newCount > 0 && <div className="newwrap"><button className="new" onClick={showNew}><i className="dot" />{newCount} new post{newCount === 1 ? "" : "s"} · show</button></div>}
      <div className="soc-wrap">
        <div className="soc-feed">
          {tab.id === "watch" && <div className="soc-banner">Showing everything that mentions {watch.map((w, i) => <span key={w}>{i ? ", " : ""}<mark>{w}</mark></span>)}.</div>}
          {!ready ? <div className="empty"><b>No watch topics yet</b>Add a phrase on the right to start watching.</div>
            : list.isPending ? <div className="empty">Loading…</div>
            : items.length ? items.map(it => <PostRow key={it.id} it={it} terms={tab.id === "watch" ? watch : watch} now={now} />)
            : <div className="empty"><b>Nothing here yet</b>{tab.id === "reddit" ? "Reddit needs a free API key (see the panel on the right)." : "New posts appear as the collector checks these sources."}</div>}
          <div ref={sentinel} />
          {list.isFetchingNextPage && <div className="empty">Loading more…</div>}
        </div>
        <aside className="soc-side">
          <WatchBox />
          <SourcesBox />
        </aside>
      </div>
    </>
  );
}
