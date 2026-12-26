// Moving wallpapers (Wallpaper Engine, Lively and others) are windows that sit under the desktop icons.
// Windows does not know what is in them, so they are looked for and copied, small, for the glass.
const { nativeImage, screen } = require("electron");
let W;
try {
  if (process.platform === "win32") {
    const koffi = require("koffi");
    const u = koffi.load("user32.dll"), g = koffi.load("gdi32.dll");
    const Rect = koffi.struct({ left: "int", top: "int", right: "int", bottom: "int" });
    const p = "uintptr_t";
    W = {
      find: u.func("__stdcall", "FindWindowExW", p, [p, p, "str16", "str16"]),
      owner: u.func("__stdcall", "GetWindowThreadProcessId", "uint32", [p, koffi.out(koffi.pointer("uint32"))]),
      front: u.func("__stdcall", "GetForegroundWindow", p, []),
      visible: u.func("__stdcall", "IsWindowVisible", "bool", [p]),
      rect: u.func("__stdcall", "GetWindowRect", "bool", [p, koffi.out(koffi.pointer(Rect))]),
      print: u.func("__stdcall", "PrintWindow", "bool", [p, p, "uint32"]),
      dc: u.func("__stdcall", "GetDC", p, [p]),
      noDc: u.func("__stdcall", "ReleaseDC", "int", [p, p]),
      memory: g.func("__stdcall", "CreateCompatibleDC", p, [p]),
      bitmap: g.func("__stdcall", "CreateCompatibleBitmap", p, [p, "int", "int"]),
      select: g.func("__stdcall", "SelectObject", p, [p, p]),
      mode: g.func("__stdcall", "SetStretchBltMode", "int", [p, "int"]),
      stretch: g.func("__stdcall", "StretchBlt", "bool", [p, "int", "int", "int", "int", p, "int", "int", "int", "int", "uint32"]),
      bits: g.func("__stdcall", "GetDIBits", "int", [p, p, "uint32", "uint32", "void *", "void *", "uint32"]),
      drop: g.func("__stdcall", "DeleteObject", "bool", [p]),
      noMemory: g.func("__stdcall", "DeleteDC", "bool", [p]),
    };
  }
} catch (e) {
  console.error("[live]", e.message);
}

const each = (parent, name) => {
  const out = [];
  for (let w = 0; (w = W.find(parent, w, name, null)) && out.length < 200; ) out.push(w);
  return out;
};
const pidOf = (w) => {
  const pid = [0];
  W.owner(w, pid);
  return pid[0];
};

/** Windows of other programs placed inside the desktop: { win, x, y, width, height } in real pixels. */
function windows() {
  const progman = W.find(0, 0, "Progman", null);
  if (!progman) return [];
  const explorer = pidOf(progman);
  const holders = [progman, ...each(progman, "WorkerW"), ...each(0, "WorkerW")];
  const found = [];
  for (const holder of holders) for (const win of each(holder, null)) {
    if (!W.visible(win) || pidOf(win) === explorer) continue;
    const r = {};
    W.rect(win, r);
    const it = { win, x: r.left, y: r.top, width: r.right - r.left, height: r.bottom - r.top };
    if (it.width >= 300 && it.height >= 200) found.push(it);
  }
  return found;
}

const later = (f, ...args) => new Promise((done, no) => f.async(...args, (e, v) => (e ? no(e) : done(v))));

/** A small copy of one of those windows, or null when nothing can be read from it. */
async function copy(it, part, width) {
  const height = Math.max(1, Math.round((width * part.height) / part.width));
  const desk = W.dc(0);
  const from = W.memory(desk), to = W.memory(desk);
  const big = W.bitmap(desk, it.width, it.height), small = W.bitmap(desk, width, height);
  W.noDc(0, desk);
  const was = [W.select(from, big), W.select(to, small)];
  try {
    // 3: only its contents, also when a graphics card drew them.
    if (!(await later(W.print, it.win, from, 3))) return null;
    W.mode(to, 4);
    await later(W.stretch, to, 0, 0, width, height, from, part.x - it.x, part.y - it.y, part.width, part.height, 0x00cc0020);
    W.select(to, was[1]);
    const head = Buffer.alloc(40);
    head.writeUInt32LE(40, 0);
    head.writeInt32LE(width, 4);
    head.writeInt32LE(-height, 8);
    head.writeUInt16LE(1, 12);
    head.writeUInt16LE(32, 14);
    const pixels = Buffer.alloc(width * height * 4);
    if (!W.bits(to, small, 0, height, pixels, head, 0)) return null;
    const px = new Uint32Array(pixels.buffer, pixels.byteOffset, width * height);
    let any = 0;
    for (let i = 0; i < px.length; i++) {
      any |= px[i] & 0xffffff;
      px[i] |= 0xff000000;
    }
    return any ? nativeImage.createFromBitmap(pixels, { width, height }) : null;
  } finally {
    W.select(from, was[0]);
    W.select(to, was[1]);
    for (const b of [big, small]) W.drop(b);
    for (const d of [from, to]) W.noMemory(d);
  }
}

/** { id of a screen: { url } or "same" } for each screen with a moving wallpaper. url is null when it could not be read. */
async function read(displays) {
  const out = {};
  if (!W) return out;
  const all = windows();
  if (!all.length) return out;
  const f = {}, front = W.front(), mine = new Set([W.find(0, 0, "Progman", null), ...each(0, "WorkerW")]);
  if (front && !mine.has(front)) W.rect(front, f);
  for (const d of displays) {
    const s = screen.dipToScreenRect(null, d.bounds);
    // Nobody sees the glass behind a game or a window that fills the screen, so leave the graphics card alone.
    if (f.left <= s.x && f.top <= s.y && f.right >= s.x + s.width && f.bottom >= s.y + s.height - 60) {
      out[d.id] = "same";
      continue;
    }
    const shared = (o) => ({ x: Math.max(o.x, s.x), y: Math.max(o.y, s.y), right: Math.min(o.x + o.width, s.x + s.width), bottom: Math.min(o.y + o.height, s.y + s.height) });
    const best = all.map((o) => ({ o, a: shared(o) })).filter(({ a }) => (a.right - a.x) * (a.bottom - a.y) > 0.6 * s.width * s.height && a.right > a.x)[0];
    if (!best) continue;
    const { a, o } = best;
    const part = { x: a.x, y: a.y, width: a.right - a.x, height: a.bottom - a.y };
    const img = await copy(o, part, Math.min(part.width, 960)).catch((e) => (console.error("[live]", e.message), null));
    out[d.id] = { url: img ? `data:image/jpeg;base64,${img.toJPEG(80).toString("base64")}` : null };
  }
  return out;
}
module.exports = { read, windows: () => (W ? windows() : []) };
