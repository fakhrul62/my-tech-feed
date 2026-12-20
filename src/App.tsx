import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { api } from "./api.ts";
import { useStore } from "./store.ts";
import { Sidebar } from "./components/Sidebar.tsx";
import { Palette } from "./components/Palette.tsx";
import { Toaster } from "./share.tsx";
import { ago, startOfToday, useNow } from "./util.ts";

export function useCompanies() {
  return useQuery({ queryKey: ["companies"], queryFn: api.companies, staleTime: 120_000, refetchInterval: 300_000 });
}
export function useStats() {
  const from = startOfToday();
  return useQuery({ queryKey: ["stats", from], queryFn: () => api.stats(from), refetchInterval: 60_000 });
}

function Status() {
  const { data } = useStats();
  const now = useNow(10_000);
  const run = data?.lastRun;
  const stale = !run || now - run.finished_at > 10 * 60_000;
  const failing = data?.sources.failing || 0;
  const label = !data ? "Connecting…" : !run ? "Waiting for the first check" : stale ? `Collector idle, last check ${ago(run.finished_at, now)}` : `Checked ${ago(run.finished_at, now)}`;
  return (
    <Link className="status" to="/sources" title={failing ? `${failing} sources failing` : "All sources"}>
      <i className={"dot " + (!data ? "off" : stale ? "warn" : "live")} />
      <span>{label}</span>
    </Link>
  );
}

function SearchBox() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const loc = useLocation();
  const [v, setV] = useState(params.get("q") || "");
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => setV(params.get("q") || ""), [params]);
  useEffect(() => {
    const t = setTimeout(() => {
      const cur = params.get("q") || "";
      if (v === cur) return;
      // Search stays on the current feed; from an item or the sources page it goes to the live feed.
      const onFeed = !loc.pathname.startsWith("/i/") && !loc.pathname.startsWith("/sources");
      const feedPath = onFeed ? loc.pathname : "/";
      const p = new URLSearchParams(feedPath === loc.pathname ? params : undefined);
      if (v) p.set("q", v); else p.delete("q");
      nav({ pathname: feedPath, search: p.toString() ? "?" + p : "" }, { replace: feedPath === loc.pathname });
    }, 250);
    return () => clearTimeout(t);
  }, [v]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)) { e.preventDefault(); ref.current?.focus(); }
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, []);
  return (
    <label className="search">
      <svg width="16" height="16" viewBox="0 0 16 16"><circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="m11 11 3.5 3.5" stroke="currentColor" strokeWidth="1.5" /></svg>
      <input ref={ref} type="search" placeholder="Search updates" aria-label="Search updates" value={v} onChange={e => setV(e.target.value)} onKeyDown={e => e.key === "Escape" && (e.target as HTMLInputElement).blur()} />
      <kbd>/</kbd>
    </label>
  );
}

// Desktop alerts: big news from favorite companies, and anything matching a watch topic.
function useAlerts() {
  const { settings, fav, watch } = useStore();
  const nav = useNavigate();
  const since = useRef(Date.now());
  const shown = useRef(new Set<string>());
  const on = settings.notify && typeof Notification !== "undefined" && Notification.permission === "granted";
  const { data } = useQuery({
    queryKey: ["alerts"], enabled: on, refetchInterval: 60_000,
    queryFn: async () => { const r = await api.newCount({ min: 3 }, since.current); since.current = r.now; return r; },
  });
  useEffect(() => {
    if (!on || !data) return;
    for (const it of data.items) {
      if (!it.company_id || !fav.includes(it.company_id) || shown.current.has(it.id)) continue;
      shown.current.add(it.id);
      const n = new Notification(`${it.company_name}: ${it.title}`, { body: it.summary || "", tag: it.id });
      n.onclick = () => { window.focus(); nav(`/i/${encodeURIComponent(it.id)}`); n.close(); };
    }
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  const watchOn = settings.watchNotify && watch.length > 0 && typeof Notification !== "undefined" && Notification.permission === "granted";
  const wsince = useRef(Date.now());
  const w = useQuery({
    queryKey: ["watch-alerts", watch.join("|")], enabled: watchOn, refetchInterval: 60_000,
    queryFn: async () => { const r = await api.newCount({ any: watch }, wsince.current); wsince.current = r.now; return r; },
  });
  useEffect(() => {
    if (!watchOn || !w.data) return;
    for (const it of w.data.items) {
      if (shown.current.has(it.id)) continue;
      shown.current.add(it.id);
      const term = watch.find(t => (it.title + " " + (it.summary || "")).toLowerCase().includes(t.toLowerCase()));
      const n = new Notification(`Watching "${term || "topic"}": ${it.title}`, { body: [it.meta?.author || it.company_name, it.summary].filter(Boolean).join(" · ").slice(0, 200), tag: it.id });
      n.onclick = () => { window.focus(); if (["social", "status"].includes(it.kind) && it.url) window.open(it.url, "_blank", "noopener"); else nav(`/i/${encodeURIComponent(it.id)}`); n.close(); };
    }
  }, [w.data]); // eslint-disable-line react-hooks/exhaustive-deps
}

export default function App() {
  const companies = useCompanies();
  const [open, setOpen] = useState(false);
  const [pal, setPal] = useState(false);
  const loc = useLocation();
  useAlerts();
  useEffect(() => setOpen(false), [loc.pathname]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPal(p => !p); }
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, []);
  useEffect(() => { document.body.dataset.modal = pal ? "1" : ""; }, [pal]);

  return (
    <div className={"app" + (open ? " open" : "")}>
      <header className="top cols">
        <div>
          <button className="menu" aria-label="Open menu" onClick={() => setOpen(true)}>
            <svg width="20" height="20" viewBox="0 0 20 20"><path d="M3 5h14M3 10h14M3 15h14" stroke="currentColor" strokeWidth="1.6" /></svg>
          </button>
          <Link className="mark" to="/"><i />my-feed</Link>
        </div>
        <div>
          <SearchBox />
          <nav className="tabs">
            <NavLink to="/" end>Live</NavLink>
            <NavLink to="/big">Big news</NavLink>
            <NavLink to="/social">Social</NavLink>
            <NavLink to="/saved">Saved</NavLink>
          </nav>
          <button className="palette-btn" onClick={() => setPal(true)} aria-label="Jump to"><kbd>Ctrl K</kbd></button>
          <Status />
        </div>
      </header>
      <main className="cols">
        <aside className="side" aria-label="Companies and categories"><Sidebar companies={companies.data || []} /></aside>
        <section className="center" id="center" aria-label="Updates"><Outlet /></section>
      </main>
      <div className="side-scrim" onClick={() => setOpen(false)} />
      {pal && <Palette companies={companies.data || []} onClose={() => setPal(false)} />}
      <Toaster />
    </div>
  );
}
