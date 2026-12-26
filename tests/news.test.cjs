const assert = require("node:assert/strict");
const { test } = require("node:test");
const { readFeed, mix, choice } = require("../src/news.cjs");

test("RSS and Atom are read, whatever way the text is wrapped", () => {
  const rss = `<rss><channel><title>Site</title><item><title><![CDATA[Fish & chips <b>win</b> at 5 < 6]]></title><link>https://a.com/1?x=1&amp;y=2</link><pubDate>Sat, 26 Dec 2026 09:35:19 GMT</pubDate><media:thumbnail width="240" url="https://a.com/p.jpg?a=1&amp;b=2"/></item><item><title>Ma&#241;ana &amp;amp; more</title><link><![CDATA[https://a.com/2]]></link></item><item><title>Bad</title><link>javascript:alert(1)</link></item></channel></rss>`;
  const [a, b, c] = readFeed(rss, "A", "https://a.com/feed");
  assert.deepEqual([a.title, a.link, a.picture, a.at], ["Fish & chips win at 5 < 6", "https://a.com/1?x=1&y=2", "https://a.com/p.jpg?a=1&b=2", Date.UTC(2026, 11, 26, 9, 35, 19)]);
  assert.deepEqual([b.title, b.link, c], ["Mañana & more", "https://a.com/2", undefined]);
  const [d] = readFeed(`<feed><entry><title type="html">It&amp;#8217;s here</title><link rel="self" href="https://b.com/x.xml"/><link rel="alternate" href="/story"/><published>2026-12-26T08:00:00Z</published><content type="html">&lt;img src="https://b.com/i.png"&gt;</content></entry></feed>`, "B", "https://b.com/rss");
  assert.deepEqual([d.title, d.link, d.picture], ["It’s here", "https://b.com/story", "https://b.com/i.png"]);
});

test("sites take turns and a story is shown once", () => {
  const s = (from, title, at) => ({ from, title, at, link: `https://x.com/${title}` });
  const out = mix([[s("A", "one", 90), s("A", "two", 80), s("A", "three", 70)], [s("B", "One!", 60), s("B", "four", 50)]], 100);
  assert.deepEqual(out.map((x) => x.title), ["one", "four", "two", "three"]);
});

test("only real feeds can be chosen", () => {
  assert.deepEqual(choice(null), { on: ["bbc"], own: [] });
  assert.deepEqual(choice({ on: ["f1", "toString", "f1"], own: ["file:///etc/passwd", "https://ok.com/rss", "nonsense"] }), { on: ["f1"], own: ["https://ok.com/rss"] });
});
