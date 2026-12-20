import { useRef, type ReactNode } from "react";
import { Link } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { prefetch } from "../reader.ts";
import { quickShare } from "../share.tsx";
import type { Item } from "../api.ts";
import { actions, useStore } from "../store.ts";
import { KIND_LABEL, ago, brandStyle, groupOf, host, initials } from "../util.ts";
import { logoOf } from "../logos.ts";

// The company's official logo, or its initials on its brand color when there is no logo.
export function Logo({ name, id, size, color, link = true }: { name: string; id?: string | null; size?: "lg" | "xs"; color?: string | null; link?: boolean }) {
  const logo = logoOf(id);
  const brand = logo ? undefined : brandStyle(color);
  const cls = "logo" + (size ? " " + size : "") + (logo ? " img" + (logo.bg ? " pad" : "") : brand ? " brand" : "");
  const style = logo ? (logo.bg ? { background: logo.bg } : undefined) : brand;
  const inner = logo ? <img src={logo.f} alt="" loading="lazy" decoding="async" /> : size === "xs" ? null : initials(name);
  return id && link
    ? <Link className={cls} style={style} to={`/c/${id}`} tabIndex={-1} aria-hidden="true">{inner}</Link>
    : <span className={cls} style={style} aria-hidden="true">{inner}</span>;
}

export function SaveIcon() {
  return <svg width="16" height="16" viewBox="0 0 16 16"><path d="M4 2h8v12l-4-3-4 3z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" /></svg>;
}

export function ShareIcon() {
  return <svg width="16" height="16" viewBox="0 0 16 16"><path d="M8 10V2.5M5 5.2 8 2.2l3 3M3.5 8.5v5h9v-5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

export function TypeLine({ item }: { item: Item }) {
  const pts = item.kind === "buzz" && item.meta?.points ? ` · ${item.meta.points} points` : "";
  return <div className="ty"><i className={"i" + item.importance} />{KIND_LABEL[item.kind] || item.kind}{pts && <em>{pts}</em>}</div>;
}

export function Card({ item, selected, fresh, now }: { item: Item; selected?: boolean; fresh?: boolean; now: number }) {
  const { saved, read } = useStore();
  const qc = useQueryClient();
  const timer = useRef<number | undefined>(undefined);
  const warm = (delay: number) => { clearTimeout(timer.current); timer.current = window.setTimeout(() => prefetch(qc, item), delay); };
  const cool = () => clearTimeout(timer.current);
  const isSaved = saved.includes(item.id);
  const name = item.company_name || "Unknown";
  const repos = item.kind === "commits" ? Object.entries((item.meta?.repos || {}) as Record<string, number>) : [];
  const style = brandStyle(item.color);
  const cls = ["card", style && "brand", item.importance === 1 && "minor", selected && "sel", read.includes(item.id) && "read", fresh && "fresh"].filter(Boolean).join(" ");
  return (
    <article className={cls} style={style} data-id={item.id} onMouseEnter={() => warm(120)} onMouseLeave={cool} onFocus={() => warm(0)} onTouchStart={() => warm(0)}>
      <div className="ch">
        <Logo name={name} id={item.company_id} color={item.color} />
        {item.company_id ? <Link className="co" to={`/c/${item.company_id}`}>{name}</Link> : <span className="co">{name}</span>}
        <span className="t" title={new Date(item.published_at).toLocaleString()}>{ago(item.published_at, now)}</span>
      </div>
      <TypeLine item={item} />
      <Link className="ti" to={`/i/${encodeURIComponent(item.id)}`}>{item.title}</Link>
      {repos.length ? (
        <ul className="repos">{repos.slice(0, 3).map(([r, n]) => <li key={r}><span>{r.split("/")[1] || r}</span><span>{n}</span></li>)}</ul>
      ) : item.summary ? <p className="s">{item.summary}</p> : null}
      <div className="cf">
        <span className="src">{host(item.url)}</span>
        <span className="acts">
        <button className="act share" aria-label="Share" title="Share" onClick={() => quickShare(item.title, item.url || `${location.origin}/i/${item.id}`)}><ShareIcon /></button>
        <button className={"act" + (isSaved ? " on" : "")} aria-pressed={isSaved} aria-label={isSaved ? "Remove from saved" : "Save"} onClick={() => actions.toggleSaved(item.id)}><SaveIcon /></button>
        </span>
      </div>
    </article>
  );
}

export function CardGrid({ items, now, grouped = true, sel = -1, freshSince = 0 }: { items: Item[]; now: number; grouped?: boolean; sel?: number; freshSince?: number }) {
  const out: ReactNode[] = [];
  let g = "";
  const counts: Record<string, number> = {};
  if (grouped) for (const it of items) { const k = groupOf(it.published_at, now); counts[k] = (counts[k] || 0) + 1; }
  items.forEach((it, i) => {
    if (grouped) {
      const k = groupOf(it.published_at, now);
      if (k !== g) { g = k; out.push(<div className="gh" key={"g-" + k}>{k}<span>{counts[k]} update{counts[k] === 1 ? "" : "s"}</span></div>); }
    }
    out.push(<Card key={it.id} item={it} now={now} selected={i === sel} fresh={freshSince > 0 && it.created_at > freshSince} />);
  });
  return <div className="grid">{out}</div>;
}

export function Skeleton({ n = 8 }: { n?: number }) {
  return <div className="grid">{Array.from({ length: n }, (_, i) => <div className="skel" key={i} />)}</div>;
}
