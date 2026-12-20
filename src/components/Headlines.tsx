// "Headlines": the single biggest story for the chosen period, plus the runners-up.
import { useState } from "react";
import { Link } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api.ts";
import { Logo } from "./Cards.tsx";
import { prefetch } from "../reader.ts";
import { KIND_LABEL, ago, brandStyle, daysAgoStart, host, startOfToday, useNow } from "../util.ts";

const PERIODS = [
  { id: "day", label: "Today", from: () => startOfToday(), noun: "today" },
  { id: "week", label: "This week", from: () => daysAgoStart(6), noun: "this week" },
  { id: "month", label: "This month", from: () => daysAgoStart(29), noun: "this month" },
  { id: "year", label: "This year", from: () => daysAgoStart(364), noun: "this year" },
] as const;
type PeriodId = (typeof PERIODS)[number]["id"];

const saved = (): PeriodId => {
  try { const v = localStorage.getItem("my-feed:headline-period"); return (PERIODS.some(p => p.id === v) ? v : "day") as PeriodId; } catch { return "day"; }
};

export function Headlines() {
  const [period, setPeriod] = useState<PeriodId>(saved);
  const p = PERIODS.find(x => x.id === period)!;
  const from = p.from();
  const qc = useQueryClient();
  const now = useNow(60_000);
  const { data, isPending } = useQuery({ queryKey: ["headlines", period, from], queryFn: () => api.headlines(from), refetchInterval: 120_000 });
  const pick = (id: PeriodId) => { setPeriod(id); try { localStorage.setItem("my-feed:headline-period", id); } catch {} };
  const [hero, ...rest] = data?.items || [];

  return (
    <section className="hl" aria-label="Headlines">
      <div className="hl-head">
        <span className="hl-t">Headlines</span>
        <div className="hl-tabs" role="tablist">
          {PERIODS.map(x => (
            <button key={x.id} role="tab" aria-selected={x.id === period} className={x.id === period ? "on" : ""} onClick={() => pick(x.id)}>{x.label}</button>
          ))}
        </div>
      </div>
      {isPending ? <div className="hl-body"><div className="hl-hero skel" /><div className="hl-list" /></div>
        : !hero ? (
          <div className="hl-empty">Nothing big {p.noun} yet.{period !== "year" && <> <button onClick={() => pick(period === "day" ? "week" : period === "week" ? "month" : "year")}>See the biggest stories {period === "day" ? "this week" : period === "week" ? "this month" : "this year"}</button></>}</div>
        ) : (
          <div className="hl-body" key={period + hero.id}>
            <Link className={"hl-hero" + (hero.color ? " brand" : "")} style={brandStyle(hero.color)} to={`/i/${hero.id}`} onMouseEnter={() => prefetch(qc, hero)}>
              <div className="hl-label"><i />The big one {p.noun}</div>
              <div className="hl-co"><Logo name={hero.company_name || ""} id={hero.company_id} link={false} size="lg" color={hero.color} /><span>{hero.company_name}</span></div>
              <h2>{hero.title}</h2>
              {hero.summary && <p>{hero.summary}</p>}
              <div className="hl-meta">
                <span>{KIND_LABEL[hero.kind]}</span><span>{ago(hero.published_at, now)}</span>
                {hero.url && <span>{host(hero.url).split("/")[0]}</span>}
                {hero.why.map(w => <b key={w}>{w}</b>)}
              </div>
            </Link>
            <ol className="hl-list">
              {rest.map(it => (
                <li key={it.id}>
                  <Link to={`/i/${it.id}`} onMouseEnter={() => prefetch(qc, it)}>
                    <Logo name={it.company_name || ""} id={it.company_id} link={false} color={it.color} />
                    <span className="hl-r">
                      <span className="hl-rc">{it.company_name} · {KIND_LABEL[it.kind]} · {ago(it.published_at, now)}</span>
                      <span className="hl-rt">{it.title}</span>
                      {it.why[0] && <span className="hl-rw">{it.why[0]}</span>}
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          </div>
        )}
    </section>
  );
}
