// The rules of the app, with no windows or files in here, so they are easy to test.

const TYPES = {
  clock: { name: "Clock", size: "small", min: [130, 130] },
  weather: { name: "Weather", size: "small", min: [150, 150] },
  todo: { name: "To-do", size: "large", min: [180, 160] },
  timer: { name: "Timer", size: "small", min: [150, 150] },
  pomodoro: { name: "Pomodoro", size: "wide", min: [160, 160] },
};
const SIZES = { small: [170, 170], wide: [356, 170], tall: [170, 356], large: [356, 356] };
/** Room around the glass for its shadow. The window is this much larger on each side. */
const EDGE = 16;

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
  add: (list, text, id) => (text.trim() ? [...list.filter((t) => !t.done), { id, text: text.trim().slice(0, 300), done: null }, ...list.filter((t) => t.done)].slice(0, 500) : list),
  toggle: (list, id, now) => list.map((t) => (t.id === id ? { ...t, done: t.done ? null : now } : t)),
  edit: (list, id, text) => (text.trim() ? list.map((t) => (t.id === id ? { ...t, text: text.trim().slice(0, 300) } : t)) : todos.remove(list, id)),
  remove: (list, id) => list.filter((t) => t.id !== id),
  clear: (list) => list.filter((t) => !t.done),
  move(list, id, before) {
    const it = list.find((t) => t.id === id);
    if (!it || id === before) return list;
    const rest = list.filter((t) => t.id !== id);
    const at = before ? rest.findIndex((t) => t.id === before) : rest.length;
    return at < 0 ? list : [...rest.slice(0, at), it, ...rest.slice(at)];
  },
};

// ---------- places on the screen. Everything here is the glass, without the room for its shadow.
/** Pulls a panel to the edges of the screen and of nearby panels, keeping an even gap. */
function snap(box, others, area, gap = 14, reach = 12) {
  const best = (from, to) => to.map((t) => t - from).filter((d) => Math.abs(d) <= reach).sort((a, b) => Math.abs(a) - Math.abs(b))[0];
  const near = (a, b, size, other) => a < b + other + gap + reach && b < a + size + gap + reach;
  const xs = [area.x + gap, area.x + area.width - gap - box.width];
  const ys = [area.y + gap, area.y + area.height - gap - box.height];
  for (const o of others) {
    if (near(box.y, o.y, box.height, o.height)) xs.push(o.x + o.width + gap, o.x - gap - box.width, o.x, o.x + o.width - box.width);
    if (near(box.x, o.x, box.width, o.width)) ys.push(o.y + o.height + gap, o.y - gap - box.height, o.y, o.y + o.height - box.height);
  }
  return { ...box, x: box.x + (best(box.x, xs) ?? 0), y: box.y + (best(box.y, ys) ?? 0) };
}

/** A free spot for a new panel: from the top right corner down, then the next column. */
function findSpot([width, height], others, area, gap = 14) {
  const hits = (x, y) => others.some((o) => x < o.x + o.width + gap && o.x < x + width + gap && y < o.y + o.height + gap && o.y < y + height + gap);
  for (let x = area.x + area.width - gap - width; x >= area.x; x -= 31) for (let y = area.y + gap; y + height + gap <= area.y + area.height; y += 31) if (!hits(x, y)) return { x, y };
  return { x: area.x + Math.round((area.width - width) / 2), y: area.y + Math.round((area.height - height) / 2) };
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

module.exports = { TYPES, SIZES, EDGE, clamp, timer, pomodoro, PLAN, dayOf, todos, snap, findSpot, keepOnScreen, placeWallpaper, sky, readWeather, MIN };
