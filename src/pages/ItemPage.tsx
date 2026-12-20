import { useEffect, useMemo } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { api, type Item } from "../api.ts";
import { actions, useStore } from "../store.ts";
import { CardGrid, Logo, TypeLine } from "../components/Cards.tsx";
import { ShareBar, quickShare } from "../share.tsx";
import { KIND_LABEL, ago, host, useNow } from "../util.ts";
import { clean, markdown, needs, queries, youtubeId } from "../reader.ts";

function Loading({ label }: { label: string }) {
  return (
    <div className="reader-loading" aria-live="polite">
      <span>{label}</span>
      <i style={{ width: "92%" }} /><i style={{ width: "86%" }} /><i style={{ width: "95%" }} /><i style={{ width: "60%" }} />
    </div>
  );
}

function Problem({ text, url }: { text: string; url?: string | null }) {
  return (
    <div className="reader-note">
      {text}{url && <> <a href={url} target="_blank" rel="noopener">Open the original ↗</a></>}
    </div>
  );
}

function ArticleBody({ it }: { it: Item }) {
  const q = useQuery(queries.article(it.id));
  if (q.isPending) return <Loading label="Loading the full article…" />;
  if (q.error) return <Problem text={`${(q.error as Error).message}.`} url={it.url} />;
  const a = q.data;
  const html = clean(a.html);
  const mins = Math.max(1, Math.round(a.words / 230));
  return (
    <article className="prose">
      <div className="reader-meta">
        {[a.siteName || host(it.url).split("/")[0], a.byline, `${mins} min read`].filter(Boolean).join(" · ")}
      </div>
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </article>
  );
}

function ReadmeBody({ it }: { it: Item }) {
  const q = useQuery(queries.readme(it.id));
  if (q.isPending) return <Loading label={it.kind === "model" ? "Loading the model card…" : "Loading the README…"} />;
  if (q.error || !q.data) return <Problem text={it.kind === "model" ? "This model has no model card yet." : "This repository has no README yet."} url={it.url} />;
  return (
    <article className="prose">
      <div className="reader-meta">{it.kind === "model" ? "Model card from Hugging Face" : "README from GitHub"}</div>
      <div dangerouslySetInnerHTML={{ __html: markdown(q.data.md, q.data.base) }} />
    </article>
  );
}

function CommitsBody({ it, now }: { it: Item; now: number }) {
  const q = useQuery(queries.commits(it.id));
  if (q.isPending) return <Loading label="Loading recent commits…" />;
  if (q.error || !q.data) return <Problem text="Couldn't load the commits." url={it.url} />;
  return (
    <div className="commits">
      {q.data.map(g => (
        <section key={g.repo}>
          <h3><a href={`https://github.com/${g.repo}`} target="_blank" rel="noopener">{g.repo} ↗</a></h3>
          <ul>
            {g.commits.map(c => {
              const [first, ...rest] = c.message.split("\n");
              return (
                <li key={c.sha}>
                  <a className="sha" href={c.url} target="_blank" rel="noopener">{c.sha}</a>
                  <div>
                    <div className="msg">{first}</div>
                    {rest.join("\n").trim() && <div className="msg-more">{rest.join("\n").trim().slice(0, 280)}</div>}
                    <div className="by">{c.author}{c.date ? ` · ${ago(c.date, now)}` : ""}</div>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

function CommentsBody({ it, now }: { it: Item; now: number }) {
  const q = useQuery(queries.comments(it.id));
  if (q.isPending) return <Loading label="Loading the discussion…" />;
  if (q.error || !q.data?.length) return <Problem text="No comments yet." url={it.meta?.hn} />;
  return (
    <div className="comments">
      <div className="reader-meta">Top comments on Hacker News · <a href={it.meta?.hn} target="_blank" rel="noopener">all {it.meta?.comments} comments ↗</a></div>
      {q.data.map((c, i) => (
        <div className="comment" key={i}>
          <div className="by">{c.author} · {ago(c.at, now)}{c.replies ? ` · ${c.replies} replies` : ""}</div>
          <div className="prose" dangerouslySetInnerHTML={{ __html: clean(c.html) }} />
        </div>
      ))}
    </div>
  );
}

function Video({ id, short }: { id: string; short: boolean }) {
  return (
    <div className={"video" + (short ? " short" : "")}>
      <iframe src={`https://www.youtube-nocookie.com/embed/${id}?rel=0`} title="Video" loading="lazy"
        allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
    </div>
  );
}

// True when the article's opening already says what the summary says.
function repeats(summary: string, html?: string) {
  if (!html) return false;
  const norm = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").replace(/[^\p{L}\p{N}]+/gu, " ").trim().toLowerCase();
  return norm(html).slice(0, 1500).includes(norm(summary).replace(/…$/, "").slice(0, 80));
}

export default function ItemPage() {
  const id = useParams()["*"] || "";
  const nav = useNavigate();
  const now = useNow(60_000);
  const { saved } = useStore();
  const { data: it, error, isPending } = useQuery(queries.item(id));
  const more = useQuery({
    queryKey: ["more", it?.company_id], enabled: !!it?.company_id,
    queryFn: () => api.items({ company: it!.company_id!, commits: true }),
  });
  const wantArticle = !!it && needs({ ...it, clen: it.content?.length || 0 }).article;
  const art = useQuery({ ...queries.article(id), enabled: wantArticle });
  useEffect(() => { if (it) actions.markRead(it.id); }, [it]);
  useEffect(() => { document.getElementById("center")?.scrollTo({ top: 0 }); }, [id]);
  useEffect(() => {
    const hide = (e: Event) => { const t = e.target as HTMLElement; if (t.tagName === "IMG" && t.closest(".prose")) t.style.display = "none"; };
    document.addEventListener("error", hide, true);
    return () => document.removeEventListener("error", hide, true);
  }, []);

  const releaseHtml = useMemo(() => {
    if (!it?.content) return "";
    return it.content_type === "markdown" ? markdown(it.content, it.meta?.repo ? `https://github.com/${it.meta.repo}/raw/HEAD/` : "") : clean(it.content, it.url || "");
  }, [it]);

  const back = () => (window.history.length > 1 ? nav(-1) : nav("/"));
  if (isPending) return <div className="det"><button className="back" onClick={back}>← Back</button><Loading label="Loading…" /></div>;
  if (error || !it) return <div className="det"><button className="back" onClick={back}>← Back</button><h1>Update not found</h1><p className="lead">It may have been removed. Old code pushes and discussions are cleared after 30 days.</p></div>;

  const name = it.company_name || "Unknown";
  const isSaved = saved.includes(it.id);
  const yt = youtubeId(it.url);
  const n = needs({ ...it, clen: it.content?.length || 0 });
  const related = (more.data?.items || []).filter(x => x.id !== it.id).slice(0, 8);
  const longContent = (it.content?.length || 0) >= 1200 || it.kind === "release";

  const localUrl = `${location.origin}/i/${it.id}`;
  return (
    <div className="item-wrap">
      <div className="det">
        <button className="back" onClick={back}>← Back</button>
        <div className="ch">
          <Logo name={name} id={it.company_id} color={it.color} />
          {it.company_id ? <Link className="co" to={`/c/${it.company_id}`}>{name}</Link> : <span className="co">{name}</span>}
          <span style={{ marginLeft: 6 }}><TypeLine item={it} /></span>
          <span className="t">{ago(it.published_at, now)}</span>
        </div>
        <h1>{it.title}</h1>
        {it.summary && !["commits", "release"].includes(it.kind) && !repeats(it.summary, art.data?.html) && <p className="lead">{it.summary}</p>}
        <div className="links">
          {it.url && <a className="btn pri" href={it.url} target="_blank" rel="noopener">Open original ↗</a>}
          {it.kind === "buzz" && it.meta?.hn && <a className="btn" href={it.meta.hn} target="_blank" rel="noopener">Hacker News discussion ↗</a>}
          <button className={"btn" + (isSaved ? " on" : "")} aria-pressed={isSaved} onClick={() => actions.toggleSaved(it.id)}>{isSaved ? "Saved" : "Save"}</button>
          <button className="btn" onClick={() => quickShare(it.title, it.url || localUrl)}>Share</button>
        </div>
        {it.kind === "model" && it.meta && (
          <div className="facts">
            {it.meta.task && <span><b>{String(it.meta.task).replace(/-/g, " ")}</b>Task</span>}
            {it.meta.library && <span><b>{it.meta.library}</b>Library</span>}
            {typeof it.meta.downloads === "number" && <span><b>{it.meta.downloads.toLocaleString()}</b>Downloads</span>}
            {typeof it.meta.likes === "number" && <span><b>{it.meta.likes.toLocaleString()}</b>Likes</span>}
          </div>
        )}
        {yt && <Video id={yt} short={/\/shorts\//.test(it.url || "")} />}
        {!yt && it.image && !n.article && !n.readme && <img className="hero" src={it.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={e => ((e.target as HTMLElement).style.display = "none")} />}

        {n.commits && <CommitsBody it={it} now={now} />}
        {n.readme && <ReadmeBody it={it} />}
        {longContent && releaseHtml && <article className="prose"><div dangerouslySetInnerHTML={{ __html: releaseHtml }} /></article>}
        {n.article && <ArticleBody it={it} />}
        {n.comments && <CommentsBody it={it} now={now} />}
      </div>

      <aside className="item-side" aria-label="Share">
        <div className="side-t">Share</div>
        <ShareBar title={it.title} original={it.url} local={localUrl} />
        <dl className="mini">
          <div><dt>Type</dt><dd>{KIND_LABEL[it.kind]}{it.importance === 3 ? " · big news" : ""}</dd></div>
          <div><dt>Published</dt><dd>{new Date(it.published_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</dd></div>
          {it.url && <div><dt>Source</dt><dd><a href={it.url} target="_blank" rel="noopener">{host(it.url).split("/")[0]}</a></dd></div>}
        </dl>
      </aside>
      {related.length > 0 && (
        <div className="item-more">
          <div className="section-t"><span>More from {name}</span>{it.company_id && <Link to={`/c/${it.company_id}`}>All updates →</Link>}</div>
          <CardGrid items={related} now={now} grouped={false} />
        </div>
      )}
    </div>
  );
}
