// The rules of the app, with no windows or files in here, so they are easy to test.

const TYPES = {
  clock: { name: "Clock", size: "small", min: [130, 130] },
  weather: { name: "Weather", size: "small", min: [150, 150] },
  todo: { name: "To-do", size: "large", min: [180, 160] },
  timer: { name: "Timer", size: "small", min: [150, 150] },
  pomodoro: { name: "Pomodoro", size: "wide", min: [160, 160] },
  buddy: { name: "Pip", size: "wide", min: [160, 160] },
  computer: { name: "Computer", size: "small", min: [160, 160] },
  news: { name: "News", size: "large", min: [170, 160] },
  calendar: { name: "Calendar", size: "large", min: [160, 160] },
};
const SIZES = { small: [170, 170], wide: [356, 170], tall: [170, 356], large: [356, 356] };
/** Room around the glass for its shadow. The window is this much larger on each side. */
const EDGE = 16;
/** Space between widgets. Two small ones and the space are as wide as a wide one. */
const GAP = 16;

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const MIN = 60_000;

// ---------- timer: { length, endsAt | left }
const timer = {
  fresh: (length = 10 * MIN) => ({ length, endsAt: null, left: length }),
  left: (t, now) => (t.endsAt ? Math.max(0, t.endsAt - now) : t.left),
  start: (t, now) => (t.endsAt ? t : { ...t, endsAt: now + (t.left || t.length), left: 0 }),
  pause: (t, now) => (t.endsAt ? { ...t, left: Math.max(0, t.endsAt - now), endsAt: null } : t),
  reset: (t) => ({ ...t, endsAt: null, left: t.length }),
  set: (t, length) => timer.fresh(clamp(Math.round(length / 1000) * 1000, 1000, 24 * 60 * MIN)),
  /** More time while it runs or waits. */
  add: (t, ms) => (t.endsAt ? { ...t, endsAt: t.endsAt + ms, length: t.length + ms } : { ...t, left: t.left + ms, length: Math.max(t.length, t.left + ms) }),
};

// ---------- pomodoro
const PLAN = { focus: 25, short: 5, long: 15, every: 4, auto: false };
const pomodoro = {
  fresh: (plan = PLAN) => ({ plan, mode: "focus", round: 1, task: null, log: {}, ...timer.fresh(plan.focus * MIN) }),
  to: (p, mode, round = p.round) => ({ ...p, mode, round, ...timer.fresh(p.plan[mode] * MIN) }),
  /** What follows the current part. Only a focus that ran to its end is counted. */
  next(p, now, day, finished) {
    let n;
    if (p.mode === "focus") {
      const log = finished ? { ...p.log, [day]: { count: (p.log[day]?.count ?? 0) + 1, minutes: (p.log[day]?.minutes ?? 0) + Math.round(p.length / MIN) } } : p.log;
      n = pomodoro.to({ ...p, log }, p.round >= p.plan.every ? "long" : "short");
    } else n = pomodoro.to(p, "focus", p.mode === "long" ? 1 : p.round + 1);
    return p.plan.auto && finished ? timer.start(n, now) : n;
  },
  plan(p, change) {
    const n = (k, lo, hi) => (Number.isFinite(change[k]) ? clamp(Math.round(change[k]), lo, hi) : p.plan[k]);
    const plan = { focus: n("focus", 1, 180), short: n("short", 1, 60), long: n("long", 1, 90), every: n("every", 2, 10), auto: typeof change.auto === "boolean" ? change.auto : p.plan.auto };
    const next = { ...p, plan, round: Math.min(p.round, plan.every) };
    // A part that is already under way keeps its length.
    return next.endsAt || next.left !== next.length ? next : pomodoro.to(next, next.mode);
  },
};
const dayOf = (now) => {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// ---------- to-dos
const todos = {
  /** `more` can hold when ("today" or "later"), at (a moment to remind) and every. */
  add: (list, text, id, more = {}) => (text.trim() ? [...list.filter((t) => !t.done), { id, text: text.trim().slice(0, 300), done: null, ...more }, ...list.filter((t) => t.done)].slice(0, 500) : list),
  toggle: (list, id, now) => list.map((t) => (t.id === id ? { ...t, done: t.done ? null : now } : t)),
  edit: (list, id, text) => (text.trim() ? list.map((t) => (t.id === id ? { ...t, text: text.trim().slice(0, 300) } : t)) : todos.remove(list, id)),
  remove: (list, id) => list.filter((t) => t.id !== id),
  clear: (list) => list.filter((t) => !t.done),
  move(list, id, before) {
    const it = list.find((t) => t.id === id);
    if (!it || id === before) return list;
    const rest = list.filter((t) => t.id !== id);
    const at = before ? rest.findIndex((t) => t.id === before) : rest.length;
    if (at < 0) return list;
    // Dropped among those for later, it is for later too, and the other way round.
    const by = before && rest[at];
    return [...rest.slice(0, at), by && !by.done && !it.done ? { ...it, when: by.when } : it, ...rest.slice(at)];
  },
  sort: (list, id, when) => list.map((t) => (t.id === id ? { ...t, when } : t)),
  /** As they are shown: for today, not sorted yet, later, then done with the latest first. */
  shown(list) {
    const rank = { today: 0, later: 2 };
    return [...list.filter((t) => !t.done).sort((a, b) => (rank[a.when] ?? 1) - (rank[b.when] ?? 1)), ...list.filter((t) => t.done).sort((a, b) => b.done - a.done)];
  },
  remind: (list, id, at, every = null) => list.map((t) => (t.id === id ? { ...t, at: at ?? null, every: at ? (EVERY[every] ? every : null) : null } : t)),
};

// ---------- reminders
const HOUR = 60 * MIN;
const EVERY = { hour: "Every hour", day: "Every day", weekday: "Every weekday", week: "Every week" };
/** The next time after now. Clock times stay the same when daylight saving starts or ends. */
function again(at, every, now) {
  if (every === "hour") return at + Math.max(1, Math.ceil((now + 1 - at) / HOUR)) * HOUR;
  const d = new Date(at);
  do d.setDate(d.getDate() + (every === "week" ? 7 : 1));
  while (d.getTime() <= now || (every === "weekday" && [0, 6].includes(d.getDay())));
  return d.getTime();
}
/** Which to-dos ring now, and the list afterwards. */
function due(list, now) {
  const rings = list.filter((t) => t.at && t.at <= now && (!t.done || t.every));
  const ids = new Set(rings.map((t) => t.id));
  // One that repeats comes back as not done.
  return { rings, list: rings.length ? list.map((t) => (ids.has(t.id) ? { ...t, at: t.every ? again(t.at, t.every, now) : null, done: t.every ? null : t.done } : t)) : list };
}
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
/** Takes a time out of what someone typed: "Call Ana tomorrow at 3pm" is "Call Ana" and that moment. */
function readTime(typed, now) {
  let rest = ` ${typed} `, day = null, time = null, every = null, exact = null;
  const take = (re, job) => {
    const m = re.exec(rest);
    if (!m || job(m) === false) return;
    rest = `${rest.slice(0, m.index)} ${rest.slice(m.index + m[0].length)}`;
  };
  const start = new Date(now);
  const dayAt = (n) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + n);
  const nextDay = (name) => dayAt((DAYS.findIndex((d) => d.startsWith(name.slice(0, 3).toLowerCase())) - start.getDay() + 7) % 7 || 7);
  const names = "(sun|mon|tues|wednes|thurs|fri|satur)day";
  take(/\s(?:every hour|hourly)(?=[\s,.!])/i, () => void (every = "hour"));
  take(/\s(?:every ?day|daily)(?=[\s,.!])/i, () => void (every = "day"));
  take(/\severy (?:weekday|workday)(?=[\s,.!])/i, () => void (every = "weekday"));
  take(new RegExp(`\\severy ${names}(?=[\\s,.!])`, "i"), (m) => void ((every = "week"), (day = nextDay(m[1]))));
  take(/\sin (?:an?|(\d{1,3})) ?(min(?:ute)?s?|h(?:ou)?rs?|days?|weeks?)(?=[\s,.!])/i, (m) => {
    const n = Number(m[1] ?? 1), unit = m[2][0].toLowerCase();
    if (unit === "m" || unit === "h") exact = now + n * (unit === "m" ? MIN : HOUR);
    else day = dayAt(n * (unit === "w" ? 7 : 1));
  });
  take(/\s(?:tomorrow|tmr|tmrw)(?=[\s,.!])/i, () => void (day = dayAt(1)));
  take(/\stonight(?=[\s,.!])/i, () => void ((day = dayAt(0)), (time = [20, 0])));
  take(/\stoday(?=[\s,.!])/i, () => void (day = dayAt(0)));
  if (!day) take(new RegExp(`\\s(?:on|next|this) ${names}(?=[\\s,.!])`, "i"), (m) => void (day = nextDay(m[1])));
  let half = false;
  const clock = (m) => {
    let h = Number(m[1]);
    const min = Number(m[2] || 0), part = m[3]?.[0]?.toLowerCase();
    if (h > 23 || min > 59 || (part && (h > 12 || !h))) return false;
    if (part) h = (h % 12) + (part === "p" ? 12 : 0);
    // "at 3" is in the afternoon, "at 9" in the morning unless that has passed.
    else if (h >= 1 && h <= 6 && m[1].length === 1) h += 12;
    else half = h >= 7 && h <= 11;
    time = [h, min];
  };
  take(/\s(?:at |@ ?)?(\d{1,2})(?::(\d\d))? ?([ap]\.?m\b\.?)(?=[\s,.!])/i, clock);
  // "Look at 3 flats" is not a time.
  take(/\s(?:at|@) ?(\d{1,2}):(\d\d)()(?=[\s,.!])/i, clock);
  if (!time) take(/\s(?:at|@) ?(\d{1,2})()()(?=\s*$|[,.!]|\s(?:to|for|with|in|on)\s)/i, clock);
  take(/\s(?:at )?noon(?=[\s,.!])/i, () => void (time = [12, 0]));
  const text = rest.replace(/\s+/g, " ").replace(/^(?: ?(?:please )?remind me (?:to |about )?)/i, "").replace(/\s([,.!?])/g, "$1").trim().replace(/[,\s]+$/, "");
  const said = text ? text[0].toUpperCase() + text.slice(1) : typed.trim();
  let at = exact;
  if (!at && (day || time || every)) {
    if (every === "hour" && !time) at = now + HOUR;
    else {
      const base = day ?? dayAt(0);
      const [h, min] = time ?? [9, 0];
      const on = (n, hour) => new Date(base.getFullYear(), base.getMonth(), base.getDate() + n, hour, min).getTime();
      at = on(0, h);
      if (at <= now && half && !every) at = on(0, h + 12);
      // "Today" with no time that is left is only a day to do it.
      if (at <= now) at = day && !every ? null : on(1, h);
      if (every === "weekday") while (at && [0, 6].includes(new Date(at).getDay())) at = again(at, "day", at);
    }
  }
  return { text: said, at, every, today: !!at && dayOf(at) === dayOf(now) || (!!day && dayOf(day) === dayOf(now)) };
}

// ---------- Pip, who asks one small thing at a time
/** Widgets that show the same. Two computer widgets may well show different things. */
const alike = (w) => `${w.type}|${w.show?.join() ?? ""}`;
/** What Pip says and which buttons are under it. `put` holds what was waved away for now. */
function buddy(data, now, put = {}, event = null) {
  const open = data.todos.filter((t) => !t.done);
  const today = open.filter((t) => t.when === "today"), unsorted = open.filter((t) => !t.when);
  const cut = (t) => (t.length > 60 ? `${t.slice(0, 58).trim()}…` : t);
  const p = data.pomodoro, hour = new Date(now).getHours();
  const twice = Object.entries(data.widgets.reduce((n, w) => ({ ...n, [alike(w)]: (n[alike(w)] ?? 0) + 1 }), {})).find(([, n]) => n > 2);
  const kind = TYPES[twice?.[0].split("|")[0]]?.name;
  if (p.endsAt && p.mode === "focus") {
    const t = data.todos.find((x) => x.id === p.task);
    return { mood: "focus", say: t ? `Shh. We are on "${cut(t.text)}".` : "Shh. Focus time.", buttons: t && !t.done ? [["I finished it", "todo:toggle", t.id]] : [] };
  }
  const wait = event ? Math.ceil((event.start - now) / MIN) : Infinity, name = event && cut(event.title);
  if (wait <= 15 && put.event !== event.id) return { mood: "think", say: `${name} starts in ${wait} min.`, note: event.place || "", buttons: [...(event.join ? [["Join", "event:join", event.id]] : []), ["Got it", "buddy:later", `event:${event.id}`]] };
  if (p.endsAt) return { mood: "happy", say: "Break time. Stand up and stretch a little.", buttons: [] };
  if (twice && !put.twice) return { mood: "think", say: `You have ${twice[1]} ${kind === "Pip" ? kind : kind.toLowerCase()} widgets. Shall I keep just one?`, buttons: [["Keep one", "buddy:one", twice[0]], ["Keep all", "buddy:later", "twice"]] };
  if (unsorted.length && !put.sort) return { mood: "think", say: `Is "${cut(unsorted[0].text)}" for today?`, note: unsorted.length > 1 ? `${unsorted.length} to sort` : "", buttons: [["Today", "buddy:sort", { id: unsorted[0].id, when: "today" }], ["Later", "buddy:sort", { id: unsorted[0].id, when: "later" }], ["Not needed", "todo:remove", unsorted[0].id]] };
  const next = today.filter((t) => t.id !== put.next)[0] ?? today[0];
  if (next) return { mood: "happy", say: `Next up: ${cut(next.text)}`, note: wait <= 90 ? `${wait} min before ${name}` : `${today.length} left today`, buttons: [["Focus on it", "buddy:focus", next.id], ["Done", "todo:toggle", next.id], ...(today.length > 1 ? [["Another", "buddy:next", next.id]] : [])] };
  const later = open.find((t) => t.when === "later");
  const finished = data.todos.filter((t) => t.done && dayOf(t.done) === dayOf(now)).length;
  if (later && !put.later) return { mood: finished ? "cheer" : "happy", say: `${finished ? "All done for today!" : "Nothing for today yet."} Want to take on "${cut(later.text)}"?`, buttons: [["Yes, today", "buddy:sort", { id: later.id, when: "today" }], ["Not today", "buddy:later", "later"]] };
  if (finished) return { mood: "cheer", say: `You finished ${finished} thing${finished === 1 ? "" : "s"} today. Nice work!`, buttons: [] };
  return { mood: hour >= 23 || hour < 6 ? "sleep" : "happy", say: `${hour < 5 || hour >= 22 ? "It is late. Rest well" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening"}. Tell me what is on your mind and I will sort it.`, buttons: [] };
}
/** "Milk, call mum and pay rent" is three things when commas or lines split them. */
const split = (text) => text.split(/[\n;,]+/).map((t) => t.replace(/^\s*(?:and |then |[-*•]\s*)/i, "").trim()).filter(Boolean).slice(0, 20);

// ---------- what a computer widget shows. null is everything.
const PARTS = { cpu: "CPU", gpu: "GPU", memory: "Memory", disk: "Disk", network: "Network", battery: "This computer's battery", devices: "All wireless batteries" };
const isPart = (k) => typeof k === "string" && (Object.hasOwn(PARTS, k) || /^dev:[\w-]{1,60}$/.test(k));
const showList = (list) => {
  const good = Array.isArray(list) ? [...new Set(list.filter(isPart))].slice(0, 20) : [];
  return good.length ? good : null;
};
const toggleShow = (show, k) => showList(show?.includes(k) ? show.filter((x) => x !== k) : [...(show ?? []), k]);

// ---------- looks
/** A font's name, or null for the one Panes comes with. */
const font = (v) => (typeof v === "string" && /^[\p{L}\p{N}][\p{L}\p{N} .&_'()+-]{0,78}$/u.test(v) ? v : null);
const HEX = /^#[0-9a-f]{6}$/i;
const STYLE = { surface: "liquid", ink: "auto", paint: null, accent: null };
/** Keeps only what is a proper look. Used for what pages send and for what was saved. */
function style(s) {
  const p = s?.paint, one = (v, list, other) => (list.includes(v) ? v : other);
  return {
    surface: one(s?.surface, ["liquid", "frosted", "solid"], "liquid"),
    ink: one(s?.ink, ["auto", "light", "dark"], "auto"),
    paint: p && HEX.test(p.from) ? { from: p.from, to: HEX.test(p.to) ? p.to : null, angle: Number.isFinite(p.angle) ? clamp(Math.round(p.angle), 0, 360) : 160 } : null,
    accent: HEX.test(s?.accent) ? s.accent : null,
  };
}

// ---------- places on the screen. Everything here is the glass, without the room for its shadow.
const nearest = (from, to, reach) => to.map((t) => t - from).filter((d) => Math.abs(d) <= reach).sort((a, b) => Math.abs(a) - Math.abs(b))[0];
/** Side by side, or close to it, along one direction. */
const beside = (a, size, b, other, gap, reach) => a < b + other + gap + reach && b < a + size + gap + reach;
/** Places along one direction where a panel has the same space around it as its neighbours have. */
function even(size, line) {
  const row = [...line].sort((a, b) => a[0] - b[0]), out = [];
  for (let i = 1; i < row.length; i++) {
    const [a, wide] = row[i - 1], [b, next] = row[i], space = b - a - wide;
    // In the middle of the two, or carrying their spacing on at either end.
    if (space >= size) out.push(a + wide + (space - size) / 2);
    if (space > 0) out.push(b + next + space, a - space - size);
  }
  return out;
}
/** Pulls a panel to the edges of the screen and of nearby panels, keeping an even gap. */
function snap(box, others, area, gap = GAP, reach = 14) {
  const xs = [area.x + gap, area.x + area.width - gap - box.width];
  const ys = [area.y + gap, area.y + area.height - gap - box.height];
  const row = others.filter((o) => box.y < o.y + o.height && o.y < box.y + box.height), column = others.filter((o) => box.x < o.x + o.width && o.x < box.x + box.width);
  for (const o of others) {
    if (beside(box.y, box.height, o.y, o.height, gap, reach)) xs.push(o.x + o.width + gap, o.x - gap - box.width, o.x, o.x + o.width - box.width);
    if (beside(box.x, box.width, o.x, o.width, gap, reach)) ys.push(o.y + o.height + gap, o.y - gap - box.height, o.y, o.y + o.height - box.height);
  }
  const dx = nearest(box.x, xs, reach) ?? nearest(box.x, even(box.width, row.map((o) => [o.x, o.width])), reach) ?? 0;
  const dy = nearest(box.y, ys, reach) ?? nearest(box.y, even(box.height, column.map((o) => [o.y, o.height])), reach) ?? 0;
  return { ...box, x: Math.round(box.x + dx), y: Math.round(box.y + dy) };
}
/** Where a panel comes to rest: snapped, and moved to the closest free place when it was dropped on another. */
function settle(box, others, area, gap = GAP) {
  const at = snap(box, others, area, gap);
  const free = (b) => !hits(b.x, b.y, b.width, b.height, others, 0);
  if (free(at)) return at;
  const xs = [at.x, area.x + gap, area.x + area.width - gap - box.width], ys = [at.y, area.y + gap, area.y + area.height - gap - box.height];
  for (const o of others) {
    xs.push(o.x + o.width + gap, o.x - gap - box.width, o.x);
    ys.push(o.y + o.height + gap, o.y - gap - box.height, o.y);
  }
  // In line with something is worth going a little further for.
  const lined = (b) => others.some((o) => b.x === o.x || b.y === o.y);
  const far = (b) => Math.hypot(b.x - box.x, b.y - box.y) + (lined(b) ? 0 : 60);
  const inside = (b) => b.x >= area.x && b.y >= area.y && b.x + b.width <= area.x + area.width && b.y + b.height <= area.y + area.height;
  const best = xs.flatMap((x) => ys.map((y) => ({ ...at, x, y }))).filter((b) => inside(b) && !hits(b.x, b.y, b.width, b.height, others, gap)).sort((a, b) => far(a) - far(b))[0];
  return best ?? at;
}
/** The edges that are pulled stop in line with other panels, or an even gap before them. */
function snapEdges(box, side, others, area, gap = GAP, reach = 9) {
  const out = { ...box };
  const near = (o) => [beside(box.y, box.height, o.y, o.height, gap, 0), beside(box.x, box.width, o.x, o.width, gap, 0)];
  const lines = (start, size, i) => [area[start] + gap, area[start] + area[size] - gap, ...others.flatMap((o) => [o[start], o[start] + o[size], ...(near(o)[i] ? [o[start] - gap, o[start] + o[size] + gap] : [])])];
  const pullTo = (start, size, low, high, i) => {
    if (side.includes(high)) out[size] += nearest(out[start] + out[size], lines(start, size, i), reach) ?? 0;
    if (side.includes(low)) {
      const d = nearest(out[start], lines(start, size, i), reach) ?? 0;
      out[start] += d;
      out[size] -= d;
    }
  };
  pullTo("x", "width", "w", "e", 0);
  pullTo("y", "height", "n", "s", 1);
  return out;
}

const hits = (x, y, width, height, others, gap) => others.some((o) => x < o.x + o.width + gap && o.x < x + width + gap && y < o.y + o.height + gap && o.y < y + height + gap);
/** A free spot for a new panel, in even columns from the top right corner. */
function findSpot([width, height], others, area, gap = GAP) {
  const cell = SIZES.small[0] + gap, right = area.x + area.width - gap;
  // In line first, then anywhere there is room.
  for (const step of [cell, 31]) for (let far = right; far - width >= area.x; far -= step) for (let y = area.y + gap; y + height + gap <= area.y + area.height; y += step) if (!hits(far - width, y, width, height, others, gap)) return { x: far - width, y };
  return { x: area.x + Math.round((area.width - width) / 2), y: area.y + Math.round((area.height - height) / 2) };
}
/** Puts all panels in even columns, big ones first, and otherwise in the order they were in. */
function tidy(panels, area) {
  const big = (p) => p.width * p.height > 100_000;
  const order = [...panels].sort((a, b) => big(b) - big(a) || Math.round((b.x + b.width - a.x - a.width) / 120) || a.y - b.y);
  const placed = [];
  for (const p of order) placed.push({ ...p, ...findSpot([p.width, p.height], placed, area) });
  return placed;
}

/** A panel whose edge or corner ("n", "se") is pulled. The other side stays where it is. */
function pull(box, side, dx, dy, min, max = 900) {
  const out = { ...box };
  if (/[ew]/.test(side)) out.width = clamp(box.width + (side.includes("w") ? -dx : dx), min[0], max);
  if (/[ns]/.test(side)) out.height = clamp(box.height + (side.includes("n") ? -dy : dy), min[1], max);
  if (side.includes("w")) out.x = box.x + box.width - out.width;
  if (side.includes("n")) out.y = box.y + box.height - out.height;
  return out;
}

/** Brings a panel back when the screen it was on is gone or smaller. */
function keepOnScreen(box, areas) {
  const seen = (a) => Math.max(0, Math.min(box.x + box.width, a.x + a.width) - Math.max(box.x, a.x)) * Math.max(0, Math.min(box.y + box.height, a.y + a.height) - Math.max(box.y, a.y));
  const area = [...areas].sort((a, b) => seen(b) - seen(a))[0];
  if (seen(area) >= box.width * box.height * 0.5) return box;
  return { ...box, x: clamp(box.x, area.x + 14, Math.max(area.x + 14, area.x + area.width - box.width - 14)), y: clamp(box.y, area.y + 14, Math.max(area.y + 14, area.y + area.height - box.height - 14)) };
}

/** Where Windows draws the wallpaper on a screen, for each of its "fit" choices. */
function placeWallpaper(style, tile, image, screen) {
  const { width: iw, height: ih } = image;
  const { width: sw, height: sh, scale = 1 } = screen;
  if (tile) return { x: 0, y: 0, width: iw / scale, height: ih / scale, repeat: true };
  if (style === "2") return { x: 0, y: 0, width: sw, height: sh, repeat: false };
  const k = style === "0" ? 1 / scale : style === "6" ? Math.min(sw / iw, sh / ih) : Math.max(sw / iw, sh / ih);
  const width = iw * k, height = ih * k;
  return { x: (sw - width) / 2, y: (sh - height) / 2, width, height, repeat: false };
}

// ---------- weather
/** Open-Meteo's weather codes as the few pictures the app draws. */
const sky = (code) => (code === 0 ? "clear" : code <= 2 ? "partly" : code === 3 ? "cloudy" : code <= 48 ? "fog" : code <= 57 ? "drizzle" : code <= 67 || (code >= 80 && code <= 82) ? "rain" : code <= 77 || code === 85 || code === 86 ? "snow" : "storm");
const SKY = { clear: ["Sunny", "Clear"], partly: ["Partly cloudy", "Partly cloudy"], cloudy: ["Cloudy", "Cloudy"], fog: ["Fog", "Fog"], drizzle: ["Drizzle", "Drizzle"], rain: ["Rain", "Rain"], snow: ["Snow", "Snow"], storm: ["Thunderstorm", "Thunderstorm"] };
function readWeather(raw) {
  const { current: c, hourly: h, daily: d } = raw;
  const from = h.time.findIndex((t) => t > c.time);
  const word = (s, day) => SKY[s][day ? 0 : 1];
  const now = sky(c.weather_code);
  return {
    zone: raw.timezone,
    now: { temp: c.temperature_2m, feels: c.apparent_temperature, wind: c.wind_speed_10m, humidity: c.relative_humidity_2m, sky: now, day: !!c.is_day, word: word(now, c.is_day) },
    hours: h.time.slice(from, from + 12).map((t, i) => ({ hour: Number(t.slice(11, 13)), temp: h.temperature_2m[from + i], rain: h.precipitation_probability[from + i] ?? 0, sky: sky(h.weather_code[from + i]), day: !!h.is_day[from + i] })),
    days: d.time.map((t, i) => ({ date: t, high: d.temperature_2m_max[i], low: d.temperature_2m_min[i], rain: d.precipitation_probability_max[i] ?? 0, sky: sky(d.weather_code[i]) })),
  };
}

module.exports = { alike, font, PARTS, showList, toggleShow, TYPES, SIZES, EDGE, GAP, EVERY, again, due, readTime, buddy, split, style, STYLE, tidy, clamp, timer, pomodoro, PLAN, dayOf, todos, snap, settle, snapEdges, pull, findSpot, keepOnScreen, placeWallpaper, sky, readWeather, MIN };
