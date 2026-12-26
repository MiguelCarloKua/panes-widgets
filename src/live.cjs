// What is really on the desktop. Windows only knows its own picture, but Wallpaper Engine, Lively, moving wallpapers
// of Windows itself and others draw over it, each in its own way. So every place it could come from is compared with
// what is on the screen, and the one that matches is used. When none does, the screen itself is copied.
const { nativeImage, screen } = require("electron");
let W;
try {
  if (process.platform === "win32") {
    const koffi = require("koffi");
    const u = koffi.load("user32.dll"), g = koffi.load("gdi32.dll"), k = koffi.load("kernel32.dll"), d = koffi.load("dwmapi.dll");
    const Rect = koffi.struct({ left: "int", top: "int", right: "int", bottom: "int" });
    const p = "uintptr_t", out = (t) => koffi.out(koffi.pointer(t));
    const f = (lib, name, result, args) => lib.func("__stdcall", name, result, args);
    W = {
      find: f(u, "FindWindowExW", p, [p, p, "str16", "str16"]),
      owner: f(u, "GetWindowThreadProcessId", "uint32", [p, out("uint32")]),
      front: f(u, "GetForegroundWindow", p, []),
      visible: f(u, "IsWindowVisible", "bool", [p]),
      rect: f(u, "GetWindowRect", "bool", [p, out(Rect)]),
      style: f(u, "GetWindowLongW", "int32", [p, "int"]),
      at: f(u, "WindowFromPoint", p, ["int64"]),
      root: f(u, "GetAncestor", p, [p, "uint32"]),
      print: f(u, "PrintWindow", "bool", [p, p, "uint32"]),
      hide: f(u, "SetWindowDisplayAffinity", "bool", [p, "uint32"]),
      dc: f(u, "GetDC", p, [p]),
      noDc: f(u, "ReleaseDC", "int", [p, p]),
      memory: f(g, "CreateCompatibleDC", p, [p]),
      bitmap: f(g, "CreateCompatibleBitmap", p, [p, "int", "int"]),
      select: f(g, "SelectObject", p, [p, p]),
      mode: f(g, "SetStretchBltMode", "int", [p, "int"]),
      stretch: f(g, "StretchBlt", "bool", [p, "int", "int", "int", "int", p, "int", "int", "int", "int", "uint32"]),
      bits: f(g, "GetDIBits", "int", [p, p, "uint32", "uint32", "void *", "void *", "uint32"]),
      drop: f(g, "DeleteObject", "bool", [p]),
      noMemory: f(g, "DeleteDC", "bool", [p]),
      flush: f(d, "DwmFlush", "int32", []),
      process: f(k, "OpenProcess", p, ["uint32", "bool", "uint32"]),
      path: f(k, "QueryFullProcessImageNameW", "bool", [p, "uint32", "void *", koffi.inout(koffi.pointer("uint32"))]),
      close: f(k, "CloseHandle", "bool", [p]),
    };
  }
} catch (e) {
  console.error("[live]", e.message);
}

const each = (parent, name) => {
  const out = [];
  for (let w = 0; (w = W.find(parent, w, name, null)) && out.length < 600; ) out.push(w);
  return out;
};
const pidOf = (w) => {
  const pid = [0];
  W.owner(w, pid);
  return pid[0];
};
function programOf(w) {
  const h = W.process(0x1000, false, pidOf(w));
  if (!h) return null;
  const size = [500], b = Buffer.alloc(1000);
  const ok = W.path(h, 0, b, size);
  W.close(h);
  return ok ? b.toString("utf16le", 0, size[0] * 2).split("\\").pop() : null;
}
const boxOf = (win) => {
  const r = {};
  W.rect(win, r);
  return { win, x: r.left, y: r.top, width: r.right - r.left, height: r.bottom - r.top };
};
const covers = (o, s, part) => {
  const w = Math.min(o.x + o.width, s.x + s.width) - Math.max(o.x, s.x), h = Math.min(o.y + o.height, s.y + s.height) - Math.max(o.y, s.y);
  return w > 0 && h > 0 && w * h >= part * s.width * s.height;
};

/** Every window that may hold the wallpaper of a screen, the likeliest first. */
function places(s) {
  const progman = W.find(0, 0, "Progman", null);
  if (!progman) return [];
  const explorer = pidOf(progman), inner = each(progman, "WorkerW"), outer = each(0, "WorkerW");
  const out = [], add = (win, kind) => {
    if (!W.visible(win) || out.some((o) => o.win === win)) return;
    const it = boxOf(win);
    if (covers(it, s, 0.6)) out.push({ ...it, kind });
  };
  // Another program's window placed inside the desktop, at any depth of two.
  for (const holder of [...inner, ...outer, progman]) for (const win of each(holder, null)) {
    if (pidOf(win) !== explorer) add(win, "app");
    else for (const deep of each(win, null)) if (pidOf(deep) !== explorer) add(deep, "app");
  }
  for (const w of [...inner, ...outer]) add(w, "desktop");
  add(progman, "desktop");
  // A window of its own right above the desktop: as large as the screen, no title bar, and not the one in use.
  const all = each(0, null), below = all.indexOf(progman), front = W.front();
  const last = all.slice(0, below < 0 ? undefined : below).filter((w) => W.visible(w) && w !== front && pidOf(w) !== process.pid && pidOf(w) !== explorer && (W.style(w, -16) & 0xc00000) !== 0xc00000 && covers(boxOf(w), s, 0.95)).at(-1);
  if (last) add(last, "app");
  return out;
}

const later = (f, ...args) => new Promise((done, no) => f.async(...args, (e, v) => (e ? no(e) : done(v))));
/** Pixels of a memory picture, or null when there is nothing but black in it. */
function pixels(dc, bitmap, width, height) {
  const head = Buffer.alloc(40);
  head.writeUInt32LE(40, 0);
  head.writeInt32LE(width, 4);
  head.writeInt32LE(-height, 8);
  head.writeUInt16LE(1, 12);
  head.writeUInt16LE(32, 14);
  const data = Buffer.alloc(width * height * 4);
  if (!W.bits(dc, bitmap, 0, height, data, head, 0)) return null;
  const px = new Uint32Array(data.buffer, data.byteOffset, width * height);
  let any = 0;
  for (let i = 0; i < px.length; i++) {
    any |= px[i] & 0xffffff;
    px[i] |= 0xff000000;
  }
  return any ? data : null;
}
/** Copies `part` of a source into pictures of the wanted widths. `draw` fills the source, or null is the screen. */
async function copy(part, widths, from) {
  const desk = W.dc(0), own = from ? W.memory(desk) : 0;
  const big = from ? W.bitmap(desk, from.width, from.height) : 0, was = from ? W.select(own, big) : 0;
  try {
    // 3: only its contents, also when a graphics card drew them.
    if (from && !(await later(W.print, from.win, own, 3))) return null;
    const out = [];
    for (const width of widths) {
      const height = Math.max(1, Math.round((width * part.height) / part.width));
      const to = W.memory(desk), small = W.bitmap(desk, width, height), before = W.select(to, small);
      W.mode(to, 4);
      W.stretch(to, 0, 0, width, height, from ? own : desk, part.x - (from?.x ?? 0), part.y - (from?.y ?? 0), part.width, part.height, 0x00cc0020);
      W.select(to, before);
      const data = pixels(to, small, width, height);
      W.drop(small);
      W.noMemory(to);
      if (!data) return null;
      out.push({ data, width, height });
    }
    return out;
  } finally {
    if (from) {
      W.select(own, was);
      W.drop(big);
      W.noMemory(own);
    }
    W.noDc(0, desk);
  }
}

const GRID = 64;
/** How much of the visible screen is the same as a candidate, leaving out our own widgets. */
function alike(shot, other, own, s) {
  let same = 0, all = 0;
  const { width, height } = shot;
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
    const x = s.x + ((i + 0.5) * s.width) / width, y = s.y + ((j + 0.5) * s.height) / height;
    if (own.some((o) => x > o.x - 8 && x < o.x + o.width + 8 && y > o.y - 8 && y < o.y + o.height + 8)) continue;
    all++;
    const k = (j * width + i) * 4;
    if (Math.max(Math.abs(shot.data[k] - other.data[k]), Math.abs(shot.data[k + 1] - other.data[k + 1]), Math.abs(shot.data[k + 2] - other.data[k + 2])) <= 24) same++;
  }
  return all ? same / all : 0;
}
/** Windows' own picture as it would look on the same small grid. */
function drawn(still, d, width, height) {
  const data = Buffer.alloc(width * height * 4), [r, g, b] = still.colour.match(/\d+/g).map(Number);
  const img = still.url ? nativeImage.createFromDataURL(still.url).resize({ width: Math.max(1, Math.round((width * still.width) / d.bounds.width)), quality: "good" }) : null;
  const size = img?.getSize(), px = img?.toBitmap();
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
    let c = null;
    if (size) {
      let x = Math.floor((((i + 0.5) * d.bounds.width) / width - still.x) * (size.width / still.width)), y = Math.floor((((j + 0.5) * d.bounds.height) / height - still.y) * (size.height / still.height));
      if (still.repeat) [x, y] = [((x % size.width) + size.width) % size.width, ((y % size.height) + size.height) % size.height];
      if (x >= 0 && y >= 0 && x < size.width && y < size.height) c = (y * size.width + x) * 4;
    }
    data.set(c === null ? [b, g, r] : px.subarray(c, c + 3), (j * width + i) * 4);
  }
  return { data, width, height };
}

const toUrl = ({ data, width, height }) => `data:image/jpeg;base64,${nativeImage.createFromBitmap(data, { width, height }).toJPEG(82).toString("base64")}`;
/** The screen without our widgets. They are left out of the copy for a moment, which nobody can see. */
const kept = new Map();
async function fromScreen(d, s, own) {
  for (const o of own) W.hide(o.win, 0x11);
  let got;
  try {
    W.flush();
    W.flush();
    got = await copy(s, [Math.min(s.width, 960)], null);
  } finally {
    for (const o of own) W.hide(o.win, 0);
  }
  if (!got) return null;
  const [now] = got, before = kept.get(d.id);
  // Where a widget is under another window, that window was copied. What was there before is a better guess.
  if (before?.data.length === now.data.length) for (const o of own) {
    const spots = [[0.5, 0.5], [0.12, 0.12], [0.88, 0.12], [0.12, 0.88], [0.88, 0.88]].map(([a, b]) => W.root(W.at((BigInt(Math.round(o.y + o.height * b)) << 32n) | (BigInt(Math.round(o.x + o.width * a)) & 0xffffffffn)), 2));
    if (spots.every((w) => w === o.win)) continue;
    const k = now.width / s.width, clip = (v, most) => Math.min(most, Math.max(0, Math.round(v)));
    const [x1, x2] = [clip((o.x - s.x) * k, now.width), clip((o.x + o.width - s.x) * k, now.width)];
    for (let y = clip((o.y - s.y) * k, now.height); y < clip((o.y + o.height - s.y) * k, now.height); y++) before.data.copy(now.data, (y * now.width + x1) * 4, (y * now.width + x1) * 4, (y * now.width + x2) * 4);
  }
  kept.set(d.id, now);
  return toUrl(now);
}

/** What was chosen for each screen: { use: "still" | "window" | "screen", win, at, misses } */
const chosen = new Map();
async function choose(d, s, still, own) {
  const list = places(s), shots = await copy(s, [GRID], null), shot = shots?.[0];
  const was = chosen.get(d.id) ?? { use: "still", misses: 0 };
  if (!shot) return was;
  const tries = [];
  for (const it of list) {
    const got = await copy(s, [GRID], it).catch(() => null);
    if (got) tries.push({ ...it, score: alike(shot, got[0], own, s) });
  }
  const best = tries.sort((a, b) => b.score - a.score || (a.kind === "app" ? -1 : 1))[0], plain = alike(shot, drawn(still, d, shot.width, shot.height), own, s);
  const app = tries.find((t) => t.kind === "app");
  const about = `windows ${plain.toFixed(2)}, ${tries.map((t) => `${t.kind === "app" ? programOf(t.win) : t.kind} ${t.score.toFixed(2)}`).join(", ") || "none"}`;
  const window = (t) => ({ use: "window", win: t.win, name: t.kind === "app" ? programOf(t.win) : null, about, misses: 0 });
  // Another program's window wins when it is as good as the rest, because the others may show the icons as well.
  const good = app && best && app.score >= best.score - 0.03 ? app : best;
  // The desktop with its icons always matches a little better than the picture alone.
  if (good && good.score > 0.04 && good.score > plain + (good.kind === "app" ? 0.03 : 0.15)) return window(good);
  if (plain > 0.04) return { use: "still", about, misses: 0 };
  // Nothing matches. Either windows cover it all, or it is drawn in a way that cannot be read.
  const misses = was.misses + 1;
  if (was.use !== "still") return { ...was, about, misses };
  if (app && misses < 3) return { ...window(app), misses };
  return misses >= 3 ? { use: "screen", about, misses } : { ...was, about, misses };
}

/**
 * { id of a screen: { url } or "same" } for each screen where Windows' own picture is not what is seen.
 * url is null when it could not be read. `own` are our widgets in real pixels, `mode` is what the person chose.
 */
async function read(displays, { still = {}, own = [], mode = "auto", again = false } = {}) {
  const out = {};
  if (mode === "plain") return Object.fromEntries(displays.map((d) => [d.id, { url: null }]));
  if (!W) return out;
  const front = W.front(), f = front ? boxOf(front) : null, desk = new Set([W.find(0, 0, "Progman", null), ...each(0, "WorkerW")]);
  for (const d of displays) {
    const s = screen.dipToScreenRect(null, d.bounds), mine = own.filter((o) => covers(s, o, 0.3));
    // Nobody sees the glass behind a game or a window that fills the screen, so leave the graphics card alone.
    if (f && !desk.has(front) && f.x <= s.x && f.y <= s.y && f.x + f.width >= s.x + s.width && f.y + f.height >= s.y + s.height - 60) {
      out[d.id] = "same";
      continue;
    }
    let how = mode === "screen" ? { use: "screen", about: "chosen" } : chosen.get(d.id);
    if (mode === "auto" && (again || !how || how.misses || Date.now() - how.at > 30_000 || (how.use === "window" && !W.visible(how.win)))) {
      how = { ...(await choose(d, s, still[d.id] ?? { colour: "rgb(0,0,0)", url: null }, mine)), at: Date.now() };
      chosen.set(d.id, how);
    }
    if (how.use === "still") continue;
    if (how.use === "window") {
      const got = await copy(s, [Math.min(s.width, 960)], boxOf(how.win)).catch((e) => (console.error("[live]", e.message), null));
      if (got) {
        out[d.id] = { url: toUrl(got[0]) };
        continue;
      }
    }
    out[d.id] = { url: await fromScreen(d, s, mine) };
  }
  return out;
}
/** For the settings window: which source is in use, in a few words. */
const about = () => [...chosen.values()].map((c) => ({ use: c.use, name: c.name ?? null, about: c.about ?? "" }));
module.exports = { read, about };
