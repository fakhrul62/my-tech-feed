import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type Filters } from "../api.ts";
import { actions, useStore } from "../store.ts";
import { CardGrid, Logo, Skeleton } from "../components/Cards.tsx";
import { prefetch } from "../reader.ts";
import { Headlines } from "../components/Headlines.tsx";
import { useCompanies, useStats } from "../App.tsx";
import { KIND_FILTERS, ago, brandStyle, daysAgoStart, shortName, slug, useNow } from "../util.ts";

type Mode = "live" | "big" | "saved" | "company" | "category";

function StatsStrip() {
  const { data } = useStats();
  const top = data?.top[0];
  return (
    <div className="strip">
      <div><b>{data?.today.total ?? "–"}</b><span>Updates today</span></div>
      <Link to="/big"><b>{data?.today.big ?? "–"}</b><span>Big news today</span></Link>
      <div><b>{data?.today.companies ?? "–"}</b><span>Companies active today</span></div>
      {top ? <Link to={`/c/${top.id}`}><b>{shortName(top.name)}</b><span>Most active, {top.n} update{top.n === 1 ? "" : "s"}</span></Link>
        : <div><b>–</b><span>Most active</span></div>}
    </div>
  );
}

function CompanyHead({ id }: { id: string }) {
  const { fav } = useStore();
  const from = daysAgoStart(13);
  const { data: c, error } = useQuery({ queryKey: ["company", id, from], queryFn: () => api.company(id, from), refetchInterval: 120_000 });
  const now = useNow(60_000);
  if (error) return <div className="head"><h1>Company not found</h1><p>It may have been removed from the list.</p></div>;
  if (!c) return <div className="head"><h1>&nbsp;</h1><p>&nbsp;</p></div>;
  const isFav = fav.includes(c.id);
  const max = Math.max(1, ...c.daily);
  const total = c.daily.reduce((a, b) => a + b, 0);
  const failing = c.sources.filter(s => s.last_error).length;
  return (
    <div className={"head" + (c.color ? " brand" : "")} style={brandStyle(c.color)}>
      <div className="head-grid">
        <div>
          <div className="ch" style={{ marginBottom: 14 }}><Logo name={c.name} id={c.id} link={false} size="lg" color={c.color} /><span style={{ color: "var(--mute)" }}>{c.category}</span></div>
          <h1>{c.name}</h1>
          <div className="links" style={{ marginTop: 16 }}>
            <a className="btn" href={`https://${c.website}`} target="_blank" rel="noopener">{c.website} ↗</a>
            {c.github.map(g => <a key={g} className="btn" href={`https://github.com/${g}`} target="_blank" rel="noopener">github.com/{g} ↗</a>)}
            <button className={"btn" + (isFav ? " on" : "")} aria-pressed={isFav} onClick={() => actions.toggleFav(c.id)}>{isFav ? "★ Favorite" : "☆ Add to favorites"}</button>
          </div>
        </div>
        <div>
          <div className="spark" aria-label={`${total} updates in the last 14 days`}>{c.daily.map((n, i) => <i key={i} style={{ height: `${(n / max) * 100}%` }} title={`${n} on ${new Date(from + i * 864e5).toLocaleDateString()}`} />)}</div>
          <div className="spark-l">{total} updates in 14 days</div>
        </div>
      </div>
      <details style={{ marginTop: 18 }}>
        <summary style={{ cursor: "pointer", color: "var(--mute)", fontSize: 14 }}>{c.sources.length} sources watched{failing ? `, ${failing} failing` : ""}</summary>
        <ul className="srcs" style={{ marginTop: 10 }}>
          {c.sources.map(s => (
            <li key={s.id}>
              <span>{s.kind === "hf" ? "Hugging Face" : s.kind === "rss" ? "Feed" : s.kind === "page" ? "News page" : s.kind === "youtube" ? "YouTube" : "GitHub"}</span>
              <a href={sourceUrl(s.kind, s.target)} target="_blank" rel="noopener">{s.label || s.target}</a>
              <span className="st" style={{ fontSize: 13, color: "var(--dim)" }}><i className={"dot " + (s.last_error ? "" : s.last_ok ? "ok" : "off")} />{s.last_error ? "Failing" : s.last_checked ? ago(s.last_checked, now) : "Waiting"}</span>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

export function sourceUrl(kind: string, target: string) {
  if (kind === "github") return `https://github.com/${target}`;
  if (kind === "hf") return `https://huggingface.co/${target}`;
  if (kind === "youtube") return `https://www.youtube.com/channel/${target}`;
  if (kind === "hn") return "https://news.ycombinator.com/";
  return target;
}

export default function Feed({ mode }: { mode: Mode }) {
  const params = useParams();
  const [search, setSearch] = useSearchParams();
  const { saved, settings } = useStore();
  const companies = useCompanies();
  const qc = useQueryClient();
  const nav = useNavigate();
  const now = useNow(30_000);
  const kind = search.get("kind") || "";
  const q = search.get("q") || "";

  const categoryName = useMemo(() => {
    if (mode !== "category") return undefined;
    return companies.data?.find(c => slug(c.category) === params.id)?.category;
  }, [mode, params.id, companies.data]);

  const filters: Filters = {
    kind: kind || undefined, q: q || undefined,
    min: mode === "big" ? 3 : !settings.minor && mode !== "saved" ? 2 : undefined,
    company: mode === "company" ? params.id : undefined,
    category: categoryName,
    ids: mode === "saved" ? saved.slice(0, 100) : undefined,
    commits: settings.commits || kind === "commits", buzz: settings.buzz || kind === "buzz" ? undefined : false,
  };
  const ready = !(mode === "category" && !categoryName) && !(mode === "saved" && !saved.length);
  const key = ["items", filters];

  const list = useInfiniteQuery({
    queryKey: key, enabled: ready, initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => api.items(filters, pageParam),
    getNextPageParam: last => last.next ?? undefined,
    staleTime: Infinity,
  });
  const items = useMemo(() => list.data?.pages.flatMap(p => p.items) ?? [], [list.data]);
  const since = list.data?.pages[0]?.now;

  const fresh = useQuery({
    queryKey: ["new", filters, since], enabled: ready && !!since && mode !== "saved",
    queryFn: () => api.newCount(filters, since!), refetchInterval: 30_000,
  });
  const newCount = fresh.data?.count || 0;
  const [freshSince, setFreshSince] = useState(0);

  useEffect(() => { document.title = (newCount ? `(${newCount}) ` : "") + "my-feed"; }, [newCount]);
  useEffect(() => () => { document.title = "my-feed"; }, []);

  const showNew = async () => {
    setFreshSince(since || 0);
    document.getElementById("center")?.scrollTo({ top: 0 });
    await qc.resetQueries({ queryKey: key });
    setTimeout(() => setFreshSince(0), 4000);
  };

  // Keyboard: j / k move, Enter opens, o opens the original, s saves.
  const [sel, setSel] = useState(-1);
  useEffect(() => setSel(-1), [JSON.stringify(filters)]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.body.dataset.modal || e.metaKey || e.ctrlKey || e.altKey) return;
      if (/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)) return;
      const it = items[sel];
      if (e.key === "j" || e.key === "k") {
        e.preventDefault();
        const n = Math.min(items.length - 1, Math.max(0, sel + (e.key === "j" ? 1 : -1)));
        setSel(n);
        if (items[n]) prefetch(qc, items[n]);
        requestAnimationFrame(() => document.querySelector(`.card[data-id="${CSS.escape(items[n]?.id || "")}"]`)?.scrollIntoView({ block: "nearest" }));
        if (n >= items.length - 4 && list.hasNextPage && !list.isFetchingNextPage) list.fetchNextPage();
      } else if (e.key === "Enter" && it && !(e.target as HTMLElement).closest("a,button")) nav(`/i/${encodeURIComponent(it.id)}`);
      else if (e.key === "o" && it?.url) window.open(it.url, "_blank", "noopener");
      else if (e.key === "s" && it) actions.toggleSaved(it.id);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [items, sel, list.hasNextPage, list.isFetchingNextPage]); // eslint-disable-line react-hooks/exhaustive-deps

  // Infinite scroll.
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && list.hasNextPage && !list.isFetchingNextPage) list.fetchNextPage();
    }, { root: document.getElementById("center"), rootMargin: "800px" });
    io.observe(el);
    return () => io.disconnect();
  }, [list.hasNextPage, list.isFetchingNextPage, items.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const setKind = (k: string) => {
    const p = new URLSearchParams(search);
    if (k) p.set("kind", k); else p.delete("kind");
    setSearch(p, { replace: true });
  };

  const head =
    mode === "live" ? <><StatsStrip />{!q && !kind && <Headlines />}</> :
    mode === "company" ? <CompanyHead id={params.id!} /> :
    mode === "category" ? <div className="head"><h1>{categoryName || "Category"}</h1><p>{companies.data?.filter(c => c.category === categoryName).length ?? ""} companies</p></div> :
    mode === "big" ? <div className="head"><h1>Big news</h1><p>New models, major releases and announcements from the companies you track.</p></div> :
    <div className="head"><h1>Saved</h1><p>Updates you bookmarked. Saved items stay in this browser.</p></div>;

  const emptyText =
    q ? <><b>No updates match “{q}”</b>Try another word, or clear the search.</> :
    mode === "saved" ? <><b>Nothing saved yet</b>Use the bookmark on any card, or press s on a selected card.</> :
    mode === "company" ? <><b>No updates yet</b>The collector checks this company's sources on a schedule. New posts, releases and models will appear here.</> :
    <><b>No updates yet</b>The collector is still checking sources. This fills up within a few minutes of starting.</>;

  return (
    <>
      {head}
      <div className="bar">
        {KIND_FILTERS.map(([k, l]) => <button key={k} className={"chip" + (kind === k ? " on" : "")} aria-pressed={kind === k} onClick={() => setKind(k)}>{l}</button>)}
        <span className="count">{q ? `Results for “${q}”` : since ? `Updated ${ago(since, now)}` : ""}</span>
      </div>
      {newCount > 0 && (
        <div className="newwrap"><button className="new" onClick={showNew}><i className="dot" />{newCount} new update{newCount === 1 ? "" : "s"} · show</button></div>
      )}
      {list.isError && <div className="banner">Couldn't load updates: {(list.error as Error).message}. Is the API running?</div>}
      {!ready && mode === "saved" ? <div className="grid"><div className="empty">{emptyText}</div></div>
        : list.isPending ? <Skeleton />
        : items.length ? <CardGrid items={items} now={now} sel={sel} freshSince={freshSince} />
        : <div className="grid"><div className="empty">{emptyText}</div></div>}
      <div ref={sentinel} />
      {list.isFetchingNextPage && <Skeleton n={4} />}
      <div className="foot">
        <span><kbd>j</kbd> <kbd>k</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>o</kbd> original</span>
        <span><kbd>s</kbd> save</span><span><kbd>/</kbd> search</span><span><kbd>Ctrl</kbd> <kbd>K</kbd> jump</span>
      </div>
    </>
  );
}
