// Calendars read from a private iCal address, such as Google Calendar's "Secret address in iCal format".
// Whoever has such an address can read the calendar, so it is kept encrypted, never logged and never given to a page.
const module_ = require("ical.js");
const ICAL = module_.default ?? module_;
const DAY = 86_400_000;
const COLOURS = ["#4aa3ff", "#ff7a6b", "#4be08d", "#ffb340", "#c39bff", "#ff7ab8"];

/** The address to read, or { problem } with what was pasted instead. */
function address(typed) {
  let u;
  try {
    u = new URL(String(typed).trim().replace(/^webcals?:/i, "https:"));
  } catch {
    return { problem: "link" };
  }
  if (u.protocol !== "https:") return { problem: "link" };
  if (/(^|\.)google\.com$/.test(u.hostname) && !u.pathname.includes("/ical/")) return { problem: "page" };
  return { url: u.href };
}

/** What a clock in some time zone shows, as a moment. For zones the file names but does not describe. */
function inZone(t, zone) {
  const guess = Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute, t.second);
  try {
    const f = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" });
    const off = (ms) => {
      const p = Object.fromEntries(f.formatToParts(ms).map((x) => [x.type, Number(x.value)]));
      return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - ms;
    };
    return guess - off(guess - off(guess));
  } catch {
    return new Date(t.year, t.month - 1, t.day, t.hour, t.minute, t.second).getTime();
  }
}
function moment(t, zone) {
  // A whole day is that day wherever the person is.
  if (t.isDate) return new Date(t.year, t.month - 1, t.day).getTime();
  if (t.zone === ICAL.Timezone.localTimezone) return inZone(t, zone);
  return t.toUnixTime() * 1000;
}
const JOIN = /https:\/\/(?:meet\.google\.com\/[a-z0-9-]+|(?:[\w-]+\.)*zoom\.(?:us|com)\/(?:j|my|w|s)\/[^\s"'<>\\]+|teams\.(?:microsoft|live)\.com\/(?:l\/meetup-join|meet)\/[^\s"'<>\\]+|(?:[\w-]+\.)+webex\.com\/[^\s"'<>\\]+)/i;

/** Every event between two moments, with the ones that repeat written out. */
function read(text, from, to) {
  const root = new ICAL.Component(ICAL.parse(text));
  if (root.name !== "vcalendar") throw new Error("not a calendar");
  for (const z of root.getAllSubcomponents("vtimezone")) ICAL.TimezoneService.register(z);
  const main = new Map(), changed = [];
  for (const c of root.getAllSubcomponents("vevent")) {
    const e = new ICAL.Event(c);
    if (!e.startDate) continue;
    if (e.isRecurrenceException()) changed.push(e);
    else main.set(e.uid, e);
  }
  const alone = changed.filter((e) => {
    const of = main.get(e.uid);
    if (of) of.relateException(e);
    return !of;
  });
  const out = [];
  const put = (e, s, f) => {
    if (e.component.getFirstPropertyValue("status") === "CANCELLED") return;
    const zone = e.component.getFirstProperty("dtstart").getParameter("tzid");
    const start = moment(s, zone), end = Math.max(start, f ? moment(f, zone) : start);
    if ((end === start ? end < from : end <= from) || start >= to) return;
    const value = (n) => String(e.component.getFirstPropertyValue(n) ?? "");
    const place = value("location").replace(/\s+/g, " ").trim();
    out.push({
      id: `${e.uid}|${start}`, title: value("summary").trim().slice(0, 200) || "Busy", start, end, allDay: s.isDate,
      place: JOIN.test(place) ? "" : place.slice(0, 120),
      join: [value("x-google-conference"), place, value("url"), value("description")].map((v) => JOIN.exec(v.replace(/&amp;/g, "&"))?.[0]).find(Boolean) ?? null,
    });
  };
  for (const e of [...main.values(), ...alone]) try {
    if (!e.isRecurring() || alone.includes(e)) {
      put(e, e.startDate, e.endDate);
      continue;
    }
    const it = e.iterator();
    for (let i = 0, t; i < 20_000 && (t = it.next()); i++) {
      // Two days of room, because one that was moved is found at its old place.
      if (moment(t, null) > to + 2 * DAY) break;
      const o = e.getOccurrenceDetails(t);
      put(o.item, o.startDate, o.endDate);
    }
    // One that was moved here from far away.
    for (const x of changed) if (x.uid === e.uid) put(x, x.startDate, x.endDate);
  } catch {
    // One event that cannot be read does not hide the others.
  }
  const once = new Map(out.map((e) => [e.id, e]));
  return { name: String(root.getFirstPropertyValue("x-wr-calname") ?? "").trim().slice(0, 60), events: [...once.values()].sort((a, b) => a.start - b.start || b.allDay - a.allDay) };
}

/** The same event in two calendars is shown once. */
function join(lists) {
  const seen = new Map();
  for (const e of lists.flat()) if (!seen.has(e.id)) seen.set(e.id, e);
  return [...seen.values()].sort((a, b) => a.start - b.start || b.allDay - a.allDay);
}
/** The next event at a clock time that is not over: the one going on, unless another starts sooner than it ends. */
const next = (events, now) => events.find((e) => !e.allDay && e.start > now) ?? null;
/** What to remind of now, and when to look again. `told` are the ids that were done before. */
function reminders(events, now, lead, told) {
  if (!lead) return { now: [], at: null };
  const left = events.filter((e) => !e.allDay && e.start > now && !told.includes(e.id));
  return { now: left.filter((e) => e.start - lead * 60_000 <= now), at: Math.min(...left.map((e) => e.start - lead * 60_000).filter((t) => t > now)) };
}

// ---------- keeping and fetching
const safe = () => {
  const { app, safeStorage } = require("electron");
  // While developing on Linux there may be no key store. The Windows app always has one.
  if (process.platform === "linux" && !app.isPackaged) safeStorage.setUsePlainTextEncryption(true);
  return safeStorage;
};
const lock = (url) => {
  if (!safe().isEncryptionAvailable()) throw Object.assign(new Error("encryption is not available"), { problem: "keep" });
  return safe().encryptString(url).toString("base64");
};
/** { name, events } from an address. Errors never contain the address. */
async function fetchFrom(url, now = Date.now()) {
  const text = process.env.PANES_CALENDAR ? require("node:fs").readFileSync(process.env.PANES_CALENDAR, "utf8") : (await require("./news.cjs").take(url, 30e6, "text/calendar")).toString("utf8");
  if (!/BEGIN:VCALENDAR/i.test(text.slice(0, 2000))) throw Object.assign(new Error("that address is not a calendar"), { problem: "calendar" });
  return read(text, now - 45 * DAY, now + 120 * DAY);
}
const update = (kept) => fetchFrom(safe().decryptString(Buffer.from(kept.secret, "base64")));
module.exports = { COLOURS, address, read, join, next, reminders, lock, fetchFrom, update };
