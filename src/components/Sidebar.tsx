import { useMemo, useState } from "react";
import { NavLink, useLocation } from "react-router";
import type { Company } from "../api.ts";
import { actions, useStore } from "../store.ts";
import { slug } from "../util.ts";
import { Logo } from "./Cards.tsx";

function Chev() {
  return <svg className="chev" width="10" height="10" viewBox="0 0 10 10"><path d="m3 1.5 3.5 3.5L3 8.5" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>;
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="toggle">
      <span>{label}</span>
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
      <span className="switch" aria-hidden="true" />
    </label>
  );
}

export function Sidebar({ companies }: { companies: Company[] }) {
  const { fav, saved, settings } = useStore();
  const [find, setFind] = useState("");
  const loc = useLocation();
  const byId = useMemo(() => new Map(companies.map(c => [c.id, c])), [companies]);
  const cats = useMemo(() => {
    const m = new Map<string, Company[]>();
    for (const c of companies) m.set(c.category, [...(m.get(c.category) || []), c]);
    return [...m];
  }, [companies]);
  const currentCo = loc.pathname.startsWith("/c/") ? decodeURIComponent(loc.pathname.slice(3)) : "";
  const currentCat = loc.pathname.startsWith("/category/") ? loc.pathname.slice(10) : "";
  const f = find.trim().toLowerCase();

  const enableAlerts = async (on: boolean) => {
    if (on && "Notification" in window && Notification.permission !== "granted") {
      const p = await Notification.requestPermission();
      if (p !== "granted") return;
    }
    actions.setting("notify", on);
  };

  return (
    <>
      <div className="sec nav">
        <div className="lab">Views</div>
        <NavLink to="/" end><span>Live</span></NavLink>
        <NavLink to="/big"><span>Big news</span></NavLink>
        <NavLink to="/social"><span>Social</span></NavLink>
        <NavLink to="/saved"><span>Saved</span><span className="n">{saved.length || ""}</span></NavLink>
        <NavLink to="/sources"><span>Sources and health</span></NavLink>
      </div>
      <div className="sec nav">
        <div className="lab"><span>Favorites</span><span>24h</span></div>
        {fav.length ? fav.map(id => byId.get(id)).filter(Boolean).map(c => (
          <NavLink key={c!.id} to={`/c/${c!.id}`}><span className="nm"><Logo name={c!.name} id={c!.id} link={false} size="xs" color={c!.color} />{c!.name}</span><span className={"n" + (c!.n24 ? " u" : "")}>{c!.n24 || ""}</span></NavLink>
        )) : <div className="lab">Open a company and add it to favorites.</div>}
      </div>
      <div className="sec nav">
        <div className="lab"><span>Companies</span><span>{companies.length}</span></div>
        <label className="find"><input type="search" placeholder="Find a company" aria-label="Find a company" value={find} onChange={e => setFind(e.target.value)} /></label>
        {cats.map(([cat, list]) => {
          const shown = f ? list.filter(c => c.name.toLowerCase().includes(f)) : list;
          if (f && !shown.length) return null;
          const open = !!f || currentCat === slug(cat) || list.some(c => c.id === currentCo);
          return (
            <details key={cat} open={open}>
              <summary><span style={{ display: "flex", gap: 10, alignItems: "center" }}><Chev />{cat}</span><span className="n">{list.length}</span></summary>
              <div className="sub">
                <NavLink to={`/category/${slug(cat)}`}><span>All in {cat.replace(/ \(.*\)/, "")}</span></NavLink>
                {shown.map(c => (
                  <NavLink key={c.id} to={`/c/${c.id}`}><span className="nm"><Logo name={c.name} id={c.id} link={false} size="xs" color={c.color} />{c.name}</span><span className={"n" + (c.n24 ? " u" : "")}>{c.n24 || ""}</span></NavLink>
                ))}
              </div>
            </details>
          );
        })}
      </div>
      <div className="sec">
        <div className="lab">Settings</div>
        <Toggle label="Show minor updates" checked={settings.minor} onChange={v => actions.setting("minor", v)} />
        <Toggle label="Show code pushes" checked={settings.commits} onChange={v => actions.setting("commits", v)} />
        <Toggle label="Show discussions" checked={settings.buzz} onChange={v => actions.setting("buzz", v)} />
        {"Notification" in window && <Toggle label="Alerts for favorites' big news" checked={settings.notify} onChange={enableAlerts} />}
      </div>
      <div className="side-foot">Press <kbd>Ctrl</kbd> <kbd>K</kbd> to jump anywhere.</div>
    </>
  );
}
