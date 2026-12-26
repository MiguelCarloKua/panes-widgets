// Headlines from the feeds that news sites publish for reading elsewhere. No account and nothing about the reader is sent.
const FEEDS = {
  bbc: ["BBC World", "https://feeds.bbci.co.uk/news/world/rss.xml"],
  rappler: ["Rappler", "https://www.rappler.com/feed/"],
  inquirer: ["Inquirer", "https://www.inquirer.net/fullfeed"],
  gma: ["GMA News", "https://data.gmanetwork.com/gno/rss/news/feed.xml"],
  philstar: ["Philstar", "https://www.philstar.com/rss/headlines"],
  aljazeera: ["Al Jazeera", "https://www.aljazeera.com/xml/rss/all.xml"],
  guardian: ["The Guardian", "https://www.theguardian.com/world/rss"],
  tech: ["BBC Technology", "https://feeds.bbci.co.uk/news/technology/rss.xml"],
  verge: ["The Verge", "https://www.theverge.com/rss/index.xml"],
  business: ["BBC Business", "https://feeds.bbci.co.uk/news/business/rss.xml"],
  f1: ["Formula 1", "https://feeds.bbci.co.uk/sport/formula1/rss.xml"],
  sport: ["BBC Sport", "https://feeds.bbci.co.uk/sport/rss.xml"],
};
const web = (v) => {
  try {
    const u = new URL(String(v).trim());
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
  } catch {
    return null;
  }
};
/** What was chosen, with anything that is not a feed left out. */
const choice = (n) => {
  const on = Array.isArray(n?.on) ? [...new Set(n.on.filter((k) => Object.hasOwn(FEEDS, k)))] : ["bbc"];
  return { on, own: Array.isArray(n?.own) ? [...new Set(n.own.map(web).filter(Boolean))].slice(0, 6) : [] };
};

const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", ndash: "–", mdash: "—", hellip: "…" };
const decode = (t) => t.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (all, d, x, n) => {
  const c = d ? Number(d) : x ? parseInt(x, 16) : 0;
  return n ? (NAMED[n] ?? all) : c > 31 && c <= 0x10ffff ? String.fromCodePoint(c) : "";
});
/** Text may be wrapped, escaped once or escaped twice, depending on the site. */
const plain = (t) => {
  const inner = t.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, x) => x.replace(/&(?!#?\w+;)/g, "&amp;").replace(/</g, "&lt;"));
  return decode(decode(inner).replace(/<\/?[a-z][^>]*>/gi, " ")).replace(/\s+/g, " ").trim();
};
/** RSS and Atom alike. */
function readFeed(xml, from, base) {
  const out = [];
  for (const [, , body] of xml.matchAll(/<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
    const tag = (n) => new RegExp(`<${n}\\b[^>]*>([\\s\\S]*?)</${n}>`).exec(body)?.[1] ?? "";
    const attr = (re) => decode(re.exec(body)?.[1] ?? "");
    const title = plain(tag("title"));
    const href = plain(tag("link")) || attr(/<link\b(?=[^>]*rel=["']alternate["'])[^>]*href=["']([^"']+)/) || attr(/<link\b[^>]*href=["']([^"']+)/);
    let link = null;
    try {
      link = web(new URL(href, base));
    } catch {
      // A story that cannot be opened is still left out below.
    }
    if (!title || !link) continue;
    const at = Date.parse(plain(tag("pubDate") || tag("published") || tag("updated") || tag("dc:date")));
    const picture = attr(/<media:(?:thumbnail|content)\b[^>]*url=["']([^"']+)/) || attr(/<enclosure\b(?=[^>]*type=["']image)[^>]*url=["']([^"']+)/) || /<img\b[^>]*src=["']([^"']+)/.exec(decode(body))?.[1] || "";
    out.push({ title: title.slice(0, 240), link, from, at: Number.isFinite(at) ? at : null, picture: web(decode(picture)) });
    if (out.length === 40) break;
  }
  return out;
}
/** The newest first, but no site twice in a row while others have something, and each story once. */
function mix(lists, now, most = 24) {
  const seen = new Set();
  const left = lists.map((l) => l.filter((s) => {
    const k = s.title.toLowerCase().replace(/\W+/g, "") || s.link;
    if (seen.has(k) || (s.at && s.at > now + 3_600_000)) return false;
    return seen.add(k);
  }).sort((a, b) => (b.at ?? 0) - (a.at ?? 0))).filter((l) => l.length);
  const out = [];
  while (out.length < most && left.some((l) => l.length)) for (const l of [...left].filter((l) => l.length).sort((a, b) => (b[0].at ?? 0) - (a[0].at ?? 0))) if (out.length < most) out.push(l.shift());
  return out;
}

async function take(url, most, kind) {
  const { net } = require("electron");
  const res = await net.fetch(url, { signal: AbortSignal.timeout(12_000), credentials: "omit", headers: { Accept: kind } });
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
  const parts = [];
  let size = 0;
  for await (const p of res.body) {
    size += p.length;
    if (size > most) throw new Error(`${new URL(url).host} sent too much`);
    parts.push(p);
  }
  return Buffer.concat(parts);
}
const pictures = new Map();
async function picture(url) {
  if (!url) return null;
  if (!pictures.has(url)) {
    const { nativeImage } = require("electron");
    const img = await take(url, 4e6, "image/jpeg,image/png").then((b) => nativeImage.createFromBuffer(b), () => null);
    if (pictures.size > 60) pictures.delete(pictures.keys().next().value);
    pictures.set(url, img && !img.isEmpty() ? `data:image/jpeg;base64,${img.resize({ width: Math.min(480, img.getSize().width), quality: "good" }).toJPEG(80).toString("base64")}` : null);
  }
  return pictures.get(url);
}
async function feed(name, url) {
  const raw = await take(url, 6e6, "application/rss+xml, application/atom+xml, application/xml, text/xml");
  const xml = raw.toString(/encoding=["'](?:iso-8859-1|windows-1252)/i.test(raw.toString("latin1", 0, 200)) ? "latin1" : "utf8");
  const stories = readFeed(xml, name ?? (plain(/<title\b[^>]*>([\s\S]*?)<\/title>/.exec(xml)?.[1] ?? "").slice(0, 40) || new URL(url).host.replace(/^www\./, "")), url);
  if (!stories.length) throw new Error(`${new URL(url).host} is not a news feed`);
  return stories;
}
/** Every chosen feed. One that fails does not stop the others. */
async function read(chosen) {
  const { on, own } = choice(chosen);
  if (process.env.PANES_NEWS) return { at: Date.now(), stories: JSON.parse(require("node:fs").readFileSync(process.env.PANES_NEWS, "utf8")), failed: [] };
  const all = [...on.map((k) => FEEDS[k]), ...own.map((u) => [null, u])];
  const got = await Promise.allSettled(all.map(([name, url]) => feed(name, url)));
  const failed = all.filter((_, i) => got[i].status === "rejected").map(([name, url]) => name ?? new URL(url).host);
  for (const g of got) if (g.status === "rejected") console.error("[news]", g.reason.message);
  if (all.length && failed.length === all.length) throw new Error("no feed answered");
  const stories = mix(got.filter((g) => g.status === "fulfilled").map((g) => g.value), Date.now());
  await Promise.all(stories.slice(0, 12).map(async (s) => (s.image = await picture(s.picture))));
  return { at: Date.now(), stories: stories.map(({ picture, ...s }) => s), failed };
}
module.exports = { FEEDS, choice, web, readFeed, mix, read, feed, take };
