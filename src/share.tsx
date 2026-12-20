// Sharing: native share sheet, copy link, and share links for the common networks. Plus a small toast.
import { useEffect, useState, type ReactNode } from "react";
import { siBluesky, siFacebook, siReddit, siTelegram, siThreads, siWhatsapp, siX, siYcombinator } from "simple-icons";

export function toast(message: string) {
  dispatchEvent(new CustomEvent("my-feed:toast", { detail: message }));
}

export function Toaster() {
  const [msg, setMsg] = useState("");
  useEffect(() => {
    let t: number | undefined;
    const on = (e: Event) => { setMsg((e as CustomEvent<string>).detail); clearTimeout(t); t = window.setTimeout(() => setMsg(""), 2200); };
    addEventListener("my-feed:toast", on);
    return () => { removeEventListener("my-feed:toast", on); clearTimeout(t); };
  }, []);
  return <div className={"toast" + (msg ? " show" : "")} role="status" aria-live="polite">{msg}</div>;
}

export async function copy(text: string) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const ta = document.createElement("textarea");
    ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); } finally { ta.remove(); }
  }
  toast("Link copied");
}

// One tap on a card: the device's share sheet if there is one, otherwise copy the link.
export async function quickShare(title: string, url: string) {
  if (navigator.share) {
    try { await navigator.share({ title, url }); return; }
    catch (e) { if ((e as Error).name === "AbortError") return; }
  }
  await copy(url);
}

const enc = encodeURIComponent;
const brand = (icon: { path: string }) => <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d={icon.path} fill="currentColor" /></svg>;
const LINKEDIN = <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect x="1.5" y="1.5" width="21" height="21" rx="3" fill="currentColor" /><text x="12" y="17.2" textAnchor="middle" fontSize="13" fontWeight="700" fontFamily="Arial, sans-serif" fill="#0a0a0a">in</text></svg>;
const MAIL = <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="m3 6 9 7 9-7" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>;
const LINK = <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.2-3.2a4.5 4.5 0 0 0-6.4-6.4L12 5.6M14 10a4.5 4.5 0 0 0-6.4 0l-3.2 3.2a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>;
const SHARE = <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 15V3.5M7.5 7.5 12 3l4.5 4.5M5 11.5V20h14v-8.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>;

export function shareTargets(title: string, url: string): { name: string; href: string; icon: ReactNode }[] {
  const text = `${title} ${url}`;
  return [
    { name: "X", href: `https://x.com/intent/post?text=${enc(title)}&url=${enc(url)}`, icon: brand(siX) },
    { name: "LinkedIn", href: `https://www.linkedin.com/sharing/share-offsite/?url=${enc(url)}`, icon: LINKEDIN },
    { name: "Reddit", href: `https://www.reddit.com/submit?url=${enc(url)}&title=${enc(title)}`, icon: brand(siReddit) },
    { name: "Hacker News", href: `https://news.ycombinator.com/submitlink?u=${enc(url)}&t=${enc(title)}`, icon: brand(siYcombinator) },
    { name: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}`, icon: brand(siFacebook) },
    { name: "WhatsApp", href: `https://wa.me/?text=${enc(text)}`, icon: brand(siWhatsapp) },
    { name: "Telegram", href: `https://t.me/share/url?url=${enc(url)}&text=${enc(title)}`, icon: brand(siTelegram) },
    { name: "Bluesky", href: `https://bsky.app/intent/compose?text=${enc(text)}`, icon: brand(siBluesky) },
    { name: "Threads", href: `https://www.threads.net/intent/post?text=${enc(text)}`, icon: brand(siThreads) },
    { name: "Email", href: `mailto:?subject=${enc(title)}&body=${enc(text)}`, icon: MAIL },
  ];
}

// Compact share box: one row of icons, and a choice of which link to share.
export function ShareBar({ title, original, local }: { title: string; original: string | null; local: string }) {
  const [which, setWhich] = useState<"original" | "local">(original ? "original" : "local");
  const url = which === "original" && original ? original : local;
  const canNative = typeof navigator !== "undefined" && !!navigator.share;
  return (
    <div className="sharebar">
      <div className="icons">
        {canNative && <button className="ico" title="Share…" aria-label="Share" onClick={() => quickShare(title, url)}>{SHARE}</button>}
        <button className="ico" title="Copy link" aria-label="Copy link" onClick={() => copy(url)}>{LINK}</button>
        {shareTargets(title, url).map(t => <a key={t.name} className="ico" href={t.href} target="_blank" rel="noopener noreferrer" title={t.name} aria-label={`Share on ${t.name}`}>{t.icon}</a>)}
      </div>
      {original && (
        <div className="which" role="group" aria-label="Link to share">
          <span>Link:</span>
          <button className={which === "original" ? "on" : ""} aria-pressed={which === "original"} onClick={() => setWhich("original")}>original</button>
          <button className={which === "local" ? "on" : ""} aria-pressed={which === "local"} onClick={() => setWhich("local")}>my-feed</button>
        </div>
      )}
    </div>
  );
}
