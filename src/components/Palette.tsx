// Cmd/Ctrl+K: jump to any company, category or view.
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import type { Company } from "../api.ts";
import { slug } from "../util.ts";
import { Logo } from "./Cards.tsx";

type Entry = { label: string; to: string; kind: string; id?: string; color?: string | null };

export function Palette({ companies, onClose }: { companies: Company[]; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const nav = useNavigate();
  const list = useRef<HTMLUListElement>(null);

  const all = useMemo<Entry[]>(() => {
    const views: Entry[] = [
      { label: "Live feed", to: "/", kind: "View" }, { label: "Big news", to: "/big", kind: "View" },
      { label: "Saved", to: "/saved", kind: "View" }, { label: "Social", to: "/social", kind: "View" }, { label: "Sources and health", to: "/sources", kind: "View" },
    ];
    const cats = [...new Set(companies.map(c => c.category))].map(c => ({ label: c, to: `/category/${slug(c)}`, kind: "Category" }));
    const cos = companies.map(c => ({ label: c.name, to: `/c/${c.id}`, kind: c.category, id: c.id, color: c.color }));
    return [...views, ...cats, ...cos];
  }, [companies]);

  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return all.slice(0, 40);
    const starts = all.filter(e => e.label.toLowerCase().startsWith(s));
    const has = all.filter(e => !starts.includes(e) && (e.label.toLowerCase().includes(s) || e.kind.toLowerCase().includes(s)));
    return [...starts, ...has].slice(0, 40);
  }, [q, all]);

  useEffect(() => setI(0), [q]);
  useEffect(() => { list.current?.querySelector(".on")?.scrollIntoView({ block: "nearest" }); }, [i]);

  const go = (e?: Entry) => { if (e) { nav(e.to); onClose(); } };
  return (
    <div className="scrim" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="pal" role="dialog" aria-label="Jump to">
        <input
          autoFocus placeholder="Jump to a company, category or view" value={q} aria-label="Jump to"
          onChange={e => setQ(e.target.value)}
          onKeyDown={e => {
            if (e.key === "ArrowDown") { e.preventDefault(); setI(x => Math.min(results.length - 1, x + 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setI(x => Math.max(0, x - 1)); }
            else if (e.key === "Enter") go(results[i]);
            else if (e.key === "Escape") onClose();
          }}
        />
        <ul ref={list}>
          {results.map((e, k) => (
            <li key={e.to}>
              <button className={k === i ? "on" : ""} onMouseEnter={() => setI(k)} onClick={() => go(e)}>
                {e.id ? <Logo name={e.label} id={e.id} link={false} color={e.color} /> : <span className="logo" aria-hidden="true">→</span>}{e.label}<span className="k">{e.kind}</span>
              </button>
            </li>
          ))}
          {!results.length && <li className="hint">Nothing matches “{q}”.</li>}
        </ul>
        <div className="hint"><span><kbd>↑</kbd> <kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span><span><kbd>j</kbd> <kbd>k</kbd> move through cards, <kbd>s</kbd> save, <kbd>o</kbd> open original</span></div>
      </div>
    </div>
  );
}
