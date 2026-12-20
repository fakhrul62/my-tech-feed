import { useMemo, useState } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api.ts";
import { useStats } from "../App.tsx";
import { sourceUrl } from "./Feed.tsx";
import { ago, useNow } from "../util.ts";

const KIND: Record<string, string> = { github: "GitHub", rss: "Feed", page: "News page", hf: "Hugging Face", youtube: "YouTube", hn: "Hacker News" };
const FILTERS = [["all", "All"], ["failing", "Failing"], ["waiting", "Not checked yet"], ["ok", "Working"]] as const;

export default function SourcesPage() {
  const now = useNow(15_000);
  const stats = useStats();
  const { data, isPending } = useQuery({ queryKey: ["sources"], queryFn: api.sources, refetchInterval: 60_000 });
  const [f, setF] = useState<(typeof FILTERS)[number][0]>("all");
  const [kind, setKind] = useState("");
  const [q, setQ] = useState("");

  const rows = useMemo(() => (data || []).filter(s => {
    if (f === "failing" && !s.last_error) return false;
    if (f === "waiting" && (s.last_ok || s.last_error)) return false;
    if (f === "ok" && (!s.last_ok || s.last_error)) return false;
    if (kind && s.kind !== kind) return false;
    const t = q.trim().toLowerCase();
    return !t || (s.company_name || "").toLowerCase().includes(t) || (s.label || s.target).toLowerCase().includes(t);
  }), [data, f, kind, q]);

  const s = stats.data?.sources;
  const run = stats.data?.lastRun;
  return (
    <>
      <div className="head">
        <h1>Sources and health</h1>
        <p>Everything my-feed watches, when it was last checked, and what's failing. Failing sources retry with a growing delay.</p>
      </div>
      <div className="strip">
        <div><b>{s?.total ?? "–"}</b><span>Sources watched</span></div>
        <button style={{ textAlign: "left", padding: "16px 20px" }} onClick={() => setF("ok")}><b>{s?.ok ?? "–"}</b><span>Working</span></button>
        <button style={{ textAlign: "left", padding: "16px 20px", borderLeft: "1px solid var(--line)" }} onClick={() => setF("failing")}><b style={{ color: s?.failing ? "var(--acc)" : undefined }}>{s?.failing ?? "–"}</b><span>Failing</span></button>
        <div><b>{run ? ago(run.finished_at, now) : "–"}</b><span>{!run ? "No run yet" : run.checked ? `Last run: ${run.checked} checked, ${run.new_items} new` : "Last run: nothing was due"}</span></div>
      </div>
      <div className="bar">
        {FILTERS.map(([k, l]) => <button key={k} className={"chip" + (f === k ? " on" : "")} onClick={() => setF(k)}>{l}</button>)}
        <select aria-label="Source type" value={kind} onChange={e => setKind(e.target.value)} style={{ height: 32, background: "var(--bg)", border: "1px solid var(--line)", padding: "0 8px", marginLeft: 8 }}>
          <option value="">All types</option>
          {Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <input type="search" placeholder="Filter by company" aria-label="Filter by company" value={q} onChange={e => setQ(e.target.value)}
          style={{ height: 32, background: "var(--bg)", border: "1px solid var(--line)", padding: "0 10px", marginLeft: 8, fontSize: 16, width: 200 }} />
        <span className="count">{rows.length} shown</span>
      </div>
      {isPending ? <div className="empty">Loading…</div> : (
        <div className="scroll">
          <table className="tbl">
            <thead><tr><th>Company</th><th>Type</th><th>Source</th><th>Last check</th><th>Status</th><th className="num">Items</th><th className="num">Every</th></tr></thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.id}>
                  <td>{r.company_id ? <Link to={`/c/${r.company_id}`}>{r.company_name}</Link> : "All companies"}</td>
                  <td style={{ whiteSpace: "nowrap", color: "var(--mute)" }}>{KIND[r.kind] || r.kind}</td>
                  <td style={{ maxWidth: 360 }}><a href={sourceUrl(r.kind, r.target)} target="_blank" rel="noopener" style={{ overflowWrap: "anywhere" }}>{r.label || r.target}</a></td>
                  <td style={{ whiteSpace: "nowrap", color: "var(--mute)" }}>{r.last_checked ? ago(r.last_checked, now) : "Not yet"}</td>
                  <td>{r.last_error
                    ? <><span className="st"><i className="dot" />Failing{r.fail_count > 1 ? ` (${r.fail_count}×)` : ""}</span><div className="err">{r.last_error}</div></>
                    : r.last_ok ? <span className="st"><i className="dot ok" />Working</span> : <span className="st"><i className="dot off" />Waiting</span>}</td>
                  <td className="num">{r.item_count}</td>
                  <td className="num" style={{ color: "var(--mute)", whiteSpace: "nowrap" }}>{r.interval_min < 60 ? `${r.interval_min} min` : `${r.interval_min / 60} h`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
