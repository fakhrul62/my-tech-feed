import { test } from "node:test";
import assert from "node:assert/strict";
import { parseFeed } from "../worker/lib/feed.ts";
import { extractLinks, pageMeta } from "../worker/lib/extract.ts";
import { importance, kindFromUrl } from "../worker/lib/classify.ts";
import { summarizePushes } from "../worker/sources/github.ts";
import { clip, decodeEntities, hashId, stripTags } from "../worker/lib/text.ts";

const lab = { id: "x", name: "Lab", category: "Frontier labs (US/West)", website: "x.ai", github: "[]", tier: 1 };
const chips = { ...lab, category: "Chips & hardware", tier: 2 };

test("parses RSS 2.0 with CDATA and entities", () => {
  const xml = `<rss><channel><title>Blog</title>
    <item><title><![CDATA[Introducing Model &amp; Tools]]></title><link>https://ex.com/a</link><guid>a1</guid>
    <pubDate>Fri, 18 Dec 2026 10:00:00 GMT</pubDate><description>&lt;p&gt;Hello &amp; welcome&lt;/p&gt;</description></item>
    <item><title>Second</title><link>https://ex.com/b</link></item></channel></rss>`;
  const e = parseFeed(xml);
  assert.equal(e.length, 2);
  assert.equal(e[0].title, "Introducing Model & Tools");
  assert.equal(e[0].url, "https://ex.com/a");
  assert.equal(e[0].guid, "a1");
  assert.equal(e[0].summary, "Hello & welcome");
  assert.equal(e[0].published, Date.parse("2026-12-18T10:00:00Z"));
  assert.equal(e[1].guid, "https://ex.com/b");
});

test("parses Atom and YouTube feeds", () => {
  const xml = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><id>yt:video:abc</id><title>Demo day</title>
    <link rel="alternate" href="https://www.youtube.com/watch?v=abc"/><published>2026-12-19T17:04:00+00:00</published>
    <media:group><media:description>A demo</media:description><media:thumbnail url="https://i.ytimg.com/vi/abc/hq.jpg"/></media:group></entry></feed>`;
  const [e] = parseFeed(xml);
  assert.equal(e.url, "https://www.youtube.com/watch?v=abc");
  assert.equal(e.summary, "A demo");
  assert.equal(e.image, "https://i.ytimg.com/vi/abc/hq.jpg");
  assert.equal(e.guid, "yt:video:abc");
});

test("finds post links on a news page and ignores navigation", () => {
  const html = `<nav><a href="/news">News</a><a href="/news/category/product">Product</a><a href="/careers">Jobs</a></nav>
    <a href="/news/introducing-claude-9"><h3>Introducing Claude 9</h3><p>teaser</p></a>
    <a href="https://www.example.com/news/research-update-2026">Read more</a>
    <a href="/news/page/2">Next</a><a href="https://other.com/news/x-post-here">Elsewhere</a>
    <a href="/research/interpretability-findings">Interpretability findings</a>`;
  const links = extractLinks(html, "https://example.com/news");
  assert.deepEqual(links.map(l => l.url), [
    "https://example.com/news/introducing-claude-9",
    "https://www.example.com/news/research-update-2026",
    "https://example.com/research/interpretability-findings",
  ]);
  assert.equal(links[0].title, "Introducing Claude 9");
  assert.equal(links[1].title, "Research update 2026"); // "Read more" falls back to the slug
});

test("reads post metadata", () => {
  const m = pageMeta(`<head><meta property="og:title" content="Big launch"><meta name="description" content="We launched.">
    <meta property="article:published_time" content="2026-12-18T09:00:00Z"></head>`);
  assert.equal(m.title, "Big launch");
  assert.equal(m.description, "We launched.");
  assert.equal(m.published, Date.parse("2026-12-18T09:00:00Z"));
});

test("importance rules", () => {
  assert.equal(importance("model", "x", lab), 3);
  assert.equal(importance("model", "x", chips), 2);
  assert.equal(importance("blog", "Introducing our new chip", chips), 2);
  assert.equal(importance("blog", "Anything", lab), 3);
  assert.equal(importance("blog", "Join our webinar", lab), 1);
  assert.equal(importance("release", "sdk v1.2.3", lab, { tag: "v1.2.3" }), 2);
  assert.equal(importance("release", "sdk v2.0.0", lab, { tag: "v2.0.0" }), 3);
  assert.equal(importance("release", "sdk v2.0.0-rc1", lab, { tag: "v2.0.0-rc1" }), 1);
  assert.equal(importance("release", "double v0.1.0-next.20", lab, { tag: "v0.1.0-next.20" }), 1);
  assert.equal(importance("release", "open-swe 7324b534b71b5252cb71", lab, { tag: "7324b534b71b5252cb71" }), 1);
  assert.equal(importance("commits", "", lab), 1);
  assert.equal(kindFromUrl("https://arxiv.org/abs/1", "blog"), "paper");
  assert.equal(kindFromUrl("https://ex.com/blog/x", "blog"), "blog");
});

test("groups pushes and merges repeats", () => {
  const s = summarizePushes("org", [["1", "org/a", 1], ["2", "org/a", 1], ["3", "org/b", 1]], 5);
  assert.equal(s.title, "3 pushes to main across 2 repos");
  assert.equal(s.url, "https://github.com/org/a/commits");
  assert.deepEqual(s.meta?.repos, { "org/a": 2, "org/b": 1 });
});

test("text helpers", () => {
  assert.equal(decodeEntities("&#x2019;&#8212;&amp;"), "’—&");
  assert.equal(stripTags("<p>a<br>b</p><script>x</script>"), "a b");
  assert.equal(clip("one two three four", 10), "one two…");
  assert.equal(hashId("abc"), hashId("abc"));
  assert.notEqual(hashId("abc"), hashId("abd"));
});
