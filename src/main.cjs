const { app, BrowserWindow, Menu, Notification, Tray, globalShortcut, ipcMain, nativeImage, powerMonitor, protocol, screen, session, shell } = require("electron");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const desktop = require("./desktop.cjs");
const live = require("./live.cjs");
const L = require("./logic.cjs");
const sensors = require("./sensors.cjs");
const store = require("./store.cjs");
const update = require("./update.cjs");
const wallpaper = require("./wallpaper.cjs");
const weather = require("./weather.cjs");

const UI = path.join(__dirname, "ui");
const KEY = "Control+Alt+W";
let db;
let tray;
let gallery;
/** Only in the installed app. */
let updates;
let walls = {};
let forecast = null;
let health = null;
/** What Pip was told to leave for now. Forgotten when the app closes. */
let put = {};
/** id of a widget -> its window */
const open = new Map();

protocol.registerSchemesAsPrivileged([{ scheme: "panes", privileges: { standard: true, secure: true } }]);
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".woff2": "font/woff2", ".png": "image/png" };
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'";
function serve(request) {
  const file = path.join(UI, path.normalize(decodeURIComponent(new URL(request.url).pathname)));
  if (!file.startsWith(UI + path.sep) || !MIME[path.extname(file)] || !fs.existsSync(file)) return new Response("", { status: 404 });
  return new Response(fs.readFileSync(file), { headers: { "Content-Type": MIME[path.extname(file)], "Content-Security-Policy": CSP } });
}

const FACES = ["analog", "digital", "flip"];

// ---------- state
const widget = (id) => db.data.widgets.find((w) => w.id === id);
const windows = () => [...open.values(), gallery].filter((w) => w && !w.isDestroyed());
const tell = (name, data) => windows().forEach((w) => w.webContents.send(name, data));
const share = () => ({ ...db.data, version: app.getVersion(), update: updates?.is ?? { state: "off" }, types: L.TYPES, sizes: L.SIZES, every: L.EVERY, shown: L.todos.shown(db.data.todos), pip: L.buddy(db.data, Date.now(), put), shortcut: globalShortcut.isRegistered(KEY) ? "Ctrl + Alt + W" : null });
function change(what) {
  db.set(what);
  tell("state", share());
}
const changeWidget = (id, what) => change({ widgets: db.data.widgets.map((w) => (w.id === id ? { ...w, ...what } : w)) });

// ---------- places. A window is the glass plus room for its shadow.
const grow = (b) => ({ x: Math.round(b.x - L.EDGE), y: Math.round(b.y - L.EDGE), width: Math.round(b.width + 2 * L.EDGE), height: Math.round(b.height + 2 * L.EDGE) });
const boxOf = (w) => ({ x: w.x, y: w.y, width: w.w, height: w.h });
const others = (id) => db.data.widgets.filter((w) => w.id !== id).map(boxOf);
function sendPlace(win) {
  const b = win.getBounds();
  const d = screen.getDisplayMatching(b);
  win.webContents.send("place", { x: b.x - d.bounds.x, y: b.y - d.bounds.y, screen: d.id, width: d.bounds.width, height: d.bounds.height });
}
function place(id, box) {
  const win = open.get(id);
  win?.setBounds(grow(box), false);
  changeWidget(id, { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.width), h: Math.round(box.height) });
}

function show(w) {
  const win = new BrowserWindow({
    ...grow(boxOf(w)),
    show: false,
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: w.pinned,
    title: L.TYPES[w.type].name,
    ...(process.platform === "win32" && { type: "toolbar" }),
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false },
  });
  open.set(w.id, win);
  if (w.pinned) win.setAlwaysOnTop(true, "floating");
  guard(win);
  win.once("ready-to-show", () => {
    win.showInactive();
    if (!w.pinned) desktop.sink(win);
  });
  win.on("move", () => sendPlace(win));
  win.on("resize", () => sendPlace(win));
  // Alt+F4 puts a widget away for good, like Remove does, so it does not come back by surprise.
  win.on("close", () => !quitting && widget(w.id) && remove(w.id, false));
  win.on("closed", () => open.delete(w.id));
  win.loadURL(`panes://ui/widget.html?id=${w.id}`);
}

function guard(win) {
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url === "https://open-meteo.com/") shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e) => e.preventDefault());
}

function add(type, face = "analog") {
  if (!L.TYPES[type] || db.data.widgets.length >= 30) return;
  const [width, height] = L.SIZES[face === "flip" ? "wide" : L.TYPES[type].size];
  const at = L.findSpot([width, height], others(), screen.getPrimaryDisplay().workArea);
  const w = { id: randomUUID(), type, ...at, w: width, h: height, pinned: false, ...(type === "timer" && { timer: L.timer.fresh() }), ...(type === "clock" && { face: FACES.includes(face) ? face : "analog" }) };
  change({ widgets: [...db.data.widgets, w] });
  show(w);
}
function remove(id, close = true) {
  change({ widgets: db.data.widgets.filter((w) => w.id !== id) });
  if (close) open.get(id)?.destroy();
  plan();
}
function pin(id, on) {
  changeWidget(id, { pinned: on });
  open.get(id)?.setAlwaysOnTop(on, "floating");
  // Letting go of the pin leaves it where it is until another window is used.
}
function resizeTo(id, name) {
  const win = open.get(id);
  if (!win || !L.SIZES[name]) return;
  const now = boxOf(widget(id));
  const [width, height] = L.SIZES[name];
  // The corner nearest the edge of the screen stays where it is.
  const area = screen.getDisplayMatching(now).workArea;
  const right = now.x + now.width / 2 > area.x + area.width / 2;
  const low = now.y + now.height / 2 > area.y + area.height / 2;
  place(id, { x: right ? now.x + now.width - width : now.x, y: low ? now.y + now.height - height : now.y, width, height });
}

function menuFor(id) {
  const w = widget(id);
  if (!w) return;
  const size = (label, name) => ({ label, type: "radio", checked: w.w === L.SIZES[name][0] && w.h === L.SIZES[name][1], click: () => resizeTo(id, name) });
  const face = (label, name) => ({ label, type: "radio", checked: w.face === name, click: () => changeWidget(id, { face: name }) });
  Menu.buildFromTemplate([
    { label: "Keep on top", type: "checkbox", checked: w.pinned, click: () => pin(id, !w.pinned) },
    { type: "separator" },
    size("Small", "small"), size("Wide", "wide"), size("Tall", "tall"), size("Large", "large"),
    ...(w.type === "clock" ? [{ type: "separator" }, face("Clock face", "analog"), face("Digital", "digital"), face("Flip", "flip")] : []),
    ...(w.type === "todo" && db.data.todos.some((t) => t.done) ? [{ type: "separator" }, { label: "Clear done to-dos", click: ACTIONS["todo:clear"] }] : []),
    { type: "separator" },
    { label: "Change its look", click: () => openGallery(`look:${id}`) },
    { label: "Tidy all widgets", click: tidy },
    { label: "Add widgets and settings", click: () => openGallery() },
    { type: "separator" },
    { label: `Remove ${L.TYPES[w.type].name}`, click: () => remove(id) },
  ]).popup({ window: open.get(id) });
}

// ---------- the window for adding widgets and changing settings
function openGallery(part) {
  if (gallery) {
    if (part) gallery.webContents.send("part", part);
    return gallery.isMinimized() ? gallery.restore() : gallery.focus();
  }
  gallery = new BrowserWindow({
    width: 1000, height: 740, minWidth: 420, minHeight: 480, show: false, title: "Panes", icon: path.join(UI, "icon.png"), backgroundColor: "#10131c", autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false },
  });
  guard(gallery);
  gallery.once("ready-to-show", () => gallery?.show());
  gallery.on("move", () => sendPlace(gallery));
  gallery.on("closed", () => (gallery = null));
  gallery.loadURL(`panes://ui/gallery.html${part ? `?part=${encodeURIComponent(part)}` : ""}`);
}

// ---------- clocks that run out. Kept as the moment they end, so sleep and restarts do not matter.
let alarm;
function plan() {
  clearTimeout(alarm);
  const now = Date.now();
  const ends = [db.data.pomodoro.endsAt, ...db.data.widgets.map((w) => w.timer?.endsAt), ...db.data.todos.filter((t) => !t.done || t.every).map((t) => t.at)].filter(Boolean);
  if (ends.length) alarm = setTimeout(ring, Math.min(2 ** 31 - 1, Math.max(0, Math.min(...ends) - now)));
}
function notify(title, body) {
  tell("chime");
  if (!db.data.settings.notify || !Notification.isSupported()) return false;
  const n = new Notification({ title, body, silent: true, icon: path.join(UI, "icon.png") });
  n.on("click", raise);
  n.show();
  return true;
}
function ring() {
  const now = Date.now();
  // One that ended while the computer was off or asleep is closed quietly.
  const late = (t) => now - t > 60_000;
  for (const w of db.data.widgets) if (w.timer?.endsAt && w.timer.endsAt <= now) {
    const quiet = late(w.timer.endsAt);
    changeWidget(w.id, { timer: { ...w.timer, endsAt: null, left: 0 } });
    if (!quiet) notify("Time is up", `Your ${spoken(w.timer.length)} timer has finished.`);
  }
  const p = db.data.pomodoro;
  if (p.endsAt && p.endsAt <= now) {
    const quiet = late(p.endsAt);
    let next = L.pomodoro.next(p, now, L.dayOf(p.endsAt), true);
    if (quiet) next = L.timer.reset(next);
    change({ pomodoro: next });
    const words = { focus: ["Back to focus", `${next.plan.focus} minutes.`], short: ["Time for a short break", `${next.plan.short} minutes.`], long: ["Time for a long break", `You finished ${next.plan.every} rounds. Take ${next.plan.long} minutes.`] };
    if (!quiet) notify(...words[next.mode]);
  }
  // A reminder is never dropped, however late. Many at once become one message.
  const { rings, list } = L.due(db.data.todos, now);
  if (rings.length) {
    change({ todos: list });
    if (rings.length > 3) notify(`${rings.length} reminders`, rings.map((t) => t.text).join(", ").slice(0, 200));
    else for (const t of rings) notify(t.text, late(t.at) ? `This was for ${new Date(t.at).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })}.` : "Reminder from Panes");
  }
  plan();
}
const spoken = (ms) => {
  const s = Math.round(ms / 1000);
  return s % 3600 === 0 ? `${s / 3600}-hour` : s % 60 === 0 ? `${s / 60}-minute` : `${s}-second`;
};

// ---------- new versions
function trayMenu() {
  const ready = updates?.is.state === "ready";
  tray.setToolTip(ready ? "Panes: an update is ready" : "Panes");
  tray.setContextMenu(Menu.buildFromTemplate([
    ...(ready ? [{ label: `Restart to update to ${updates.is.version}`, click: updates.install }, { type: "separator" }] : []),
    { label: "Show widgets", accelerator: KEY, click: raise },
    { label: "Tidy widgets", click: tidy },
    { label: "Add widgets and settings", click: () => openGallery() },
    { type: "separator" },
    { label: "Quit Panes", click: () => app.quit() },
  ]));
}
function startUpdates() {
  if (!app.isPackaged || process.platform !== "win32") return;
  updates = update.make(require("electron-updater").autoUpdater, {
    auto: () => db.data.settings.updates,
    tell: () => (tell("state", share()), trayMenu()),
  });
  // Not in the first seconds, when Windows may still be starting.
  setTimeout(updates.tick, 20_000);
  setInterval(updates.tick, 10 * 60_000);
}

// ---------- weather
async function updateWeather(fresh) {
  const { city } = db.data.settings;
  if (!city || !db.data.widgets.some((w) => w.type === "weather")) return;
  try {
    forecast = await weather.forecast(city, fresh);
    if (db.data.settings.city !== city) return updateWeather(fresh);
  } catch (e) {
    console.error("[weather]", e.message);
    // An old forecast is still useful, as long as it says how old it is.
    forecast = forecast?.city === city.name ? { ...forecast, stale: true } : { problem: true };
  }
  tell("weather", forecast);
}

async function updateWalls() {
  still = await wallpaper.read(screen.getAllDisplays()).catch((e) => (console.error("[wallpaper]", e.message), {}));
  await updateLive(true);
}
let still = {}, looking = false;
/** Moving wallpapers are looked at again and again, and laid over what Windows says is there. */
async function updateLive(force) {
  if (looking && !force) return;
  looking = true;
  const next = { ...still };
  for (const d of screen.getAllDisplays()) if (moving[d.id]) next[d.id] = walls[d.id];
  let changed = force;
  try {
    const got = await live.read(screen.getAllDisplays());
    for (const d of screen.getAllDisplays()) {
      const it = got[d.id];
      if (it === "same") continue;
      if (!it && moving[d.id]) (delete moving[d.id], (next[d.id] = still[d.id]), (changed = true));
      if (!it) continue;
      // Its colour when it cannot be read. Better a quiet dark than the picture it hides.
      moving[d.id] = true;
      next[d.id] = { colour: "rgb(20,21,26)", url: it.url, x: 0, y: 0, width: d.bounds.width, height: d.bounds.height, live: true };
      changed ||= it.url !== walls[d.id]?.url;
    }
  } catch (e) {
    console.error("[live]", e.message);
  }
  looking = false;
  if (!changed) return;
  walls = next;
  tell("wallpaper", walls);
}
const moving = {};

// ---------- the computer itself
async function updateHealth() {
  if (!db.data.widgets.some((w) => w.type === "computer")) return;
  health = await sensors.read().catch((e) => (console.error("[sensors]", e.message), health));
  tell("health", health);
}

/** Lines all widgets up on the screen each one is on. */
function tidy() {
  const byScreen = Map.groupBy(db.data.widgets, (w) => screen.getDisplayMatching(boxOf(w)).id);
  for (const d of screen.getAllDisplays()) for (const p of L.tidy((byScreen.get(d.id) ?? []).map((w) => ({ id: w.id, ...boxOf(w) })), d.workArea)) place(p.id, p);
}
function screensChanged() {
  const areas = screen.getAllDisplays().map((d) => d.workArea);
  for (const w of db.data.widgets) {
    const box = L.keepOnScreen(boxOf(w), areas);
    if (box.x !== w.x || box.y !== w.y) place(w.id, box);
  }
  updateWalls();
}

/** Brings every widget in front of the other windows for a moment. */
function raise() {
  for (const [id, win] of open) {
    win.showInactive();
    win.setAlwaysOnTop(true, "floating");
    win.moveTop();
    if (!widget(id)?.pinned) setTimeout(() => !win.isDestroyed() && win.setAlwaysOnTop(!!widget(id)?.pinned, "floating"), 250);
  }
}

// ---------- what a page may ask for
const text = (v) => (typeof v === "string" ? v : "");
const num = (v, lo, hi) => (Number.isFinite(v) ? L.clamp(v, lo, hi) : lo);
let sizing = null;
const ACTIONS = {
  "todo:add": (d) => addTodos([text(d)]),
  "todo:remind": (d) => time({ todos: L.todos.remind(db.data.todos, d?.id, Number.isFinite(d?.at) ? Math.max(d.at, Date.now() + 1000) : null, d?.every) }),
  "buddy:tell": (d) => ((put = { ...put, sort: false }), addTodos(L.split(text(d)))),
  "buddy:sort": (d) => change({ todos: L.todos.sort(db.data.todos, d?.id, d?.when === "today" ? "today" : "later") }),
  "buddy:next": (d) => ((put = { ...put, next: d }), change({})),
  "buddy:later": (d) => ((put = { ...put, [d === "later" ? "later" : "twice"]: true }), change({})),
  "buddy:focus": (d) => {
    const p = db.data.pomodoro.mode === "focus" ? db.data.pomodoro : L.pomodoro.to(db.data.pomodoro, "focus");
    time({ pomodoro: { ...L.timer.start(p, Date.now()), task: db.data.todos.some((t) => t.id === d) ? d : null } });
  },
  "buddy:one": (d) => db.data.widgets.filter((w) => w.type === d).slice(1).forEach((w) => remove(w.id)),
  tidy: () => tidy(),
  "note:test": () => notify("Reminders are on", "This is how Panes will remind you."),
  "todo:toggle": (d) => time({ todos: L.todos.toggle(db.data.todos, d, Date.now()) }),
  "todo:edit": (d) => (change({ todos: L.todos.edit(db.data.todos, d?.id, text(d?.text)) }), dropTask()),
  "todo:remove": (d) => (change({ todos: L.todos.remove(db.data.todos, d) }), dropTask()),
  "todo:move": (d) => change({ todos: L.todos.move(db.data.todos, d?.id, d?.before) }),
  "todo:clear": () => (change({ todos: L.todos.clear(db.data.todos) }), dropTask()),
  "pomodoro:toggle": () => time({ pomodoro: L.timer[db.data.pomodoro.endsAt ? "pause" : "start"](db.data.pomodoro, Date.now()) }),
  "pomodoro:reset": () => time({ pomodoro: L.pomodoro.to(db.data.pomodoro, db.data.pomodoro.mode) }),
  "pomodoro:skip": () => time({ pomodoro: L.pomodoro.next(db.data.pomodoro, Date.now(), L.dayOf(Date.now()), false) }),
  "pomodoro:task": (d) => change({ pomodoro: { ...db.data.pomodoro, task: db.data.todos.some((t) => t.id === d) ? d : null } }),
  "pomodoro:plan": (d) => time({ pomodoro: L.pomodoro.plan(db.data.pomodoro, Object(d)) }),
  "timer:toggle": (_, w) => w.timer && myTimer(w, L.timer[w.timer.endsAt ? "pause" : "start"](w.timer, Date.now())),
  "timer:reset": (_, w) => w.timer && myTimer(w, L.timer.reset(w.timer)),
  "timer:set": (d, w) => w.timer && myTimer(w, L.timer.set(w.timer, num(d, 1000, 86_400_000))),
  "timer:add": (_, w) => w.timer && myTimer(w, L.timer.add(w.timer, L.MIN)),
  "widget:add": (d) => (add(d?.type ?? d, d?.face), updateWeather(), updateHealth()),
  "widget:remove": (d, w) => remove(w?.id ?? d),
  /** Without an id it is the look of every widget that has none of its own. */
  "style:set": (d) => (d?.id ? changeWidget(d.id, { style: d.style ? L.style(d.style) : undefined }) : change({ settings: { ...db.data.settings, style: L.style(d?.style) } })),
  "style:same": () => change({ widgets: db.data.widgets.map(({ style, ...w }) => w) }),
  "widget:pin": (_, w) => pin(w.id, !w.pinned),
  "widget:menu": (_, w) => menuFor(w.id),
  "widget:cycle": (_, w) => {
    const names = Object.keys(L.SIZES);
    resizeTo(w.id, names[(names.findIndex((n) => L.SIZES[n][0] === w.w && L.SIZES[n][1] === w.h) + 1) % names.length]);
  },
  /** `d` is the edge or corner that is held, as on a compass. */
  // Moving is done here and not by Windows, which then keeps every click on the panel for itself.
  "move:start": (_, w) => (sizing = { id: w.id, from: screen.getCursorScreenPoint(), box: boxOf(w) }),
  "move:step": (_, w) => {
    if (sizing?.id !== w.id) return;
    const at = screen.getCursorScreenPoint();
    sizing.now = { ...sizing.box, x: sizing.box.x + at.x - sizing.from.x, y: sizing.box.y + at.y - sizing.from.y };
    open.get(w.id)?.setBounds(grow(sizing.now), false);
  },
  "move:end": (_, w) => {
    if (sizing?.id !== w.id) return;
    const { now } = sizing;
    sizing = null;
    if (now) place(w.id, db.data.settings.snap ? L.snap(now, others(w.id), screen.getDisplayMatching(now).workArea) : now);
  },
  "size:start": (d, w) => {
    const win = open.get(w.id);
    if (win) sizing = { id: w.id, side: /^(n|s)?(e|w)?$/.test(text(d)) ? text(d) || "se" : "se", from: screen.getCursorScreenPoint(), box: boxOf(w) };
  },
  "size:move": (_, w) => {
    if (sizing?.id !== w.id) return;
    const at = screen.getCursorScreenPoint();
    sizing.now = L.pull(sizing.box, sizing.side, at.x - sizing.from.x, at.y - sizing.from.y, L.TYPES[w.type].min);
    open.get(w.id)?.setBounds(grow(sizing.now), false);
  },
  "size:end": (_, w) => {
    if (sizing?.id !== w.id) return;
    // The numbers that were asked for, because Windows rounds the real ones when the screen is scaled.
    const { now } = sizing;
    sizing = null;
    if (now) place(w.id, now);
  },
  "gallery:open": (d) => openGallery(text(d) || undefined),
  "update:check": () => updates?.check(),
  "update:install": () => updates?.install(),
  "city:find": (d) => weather.findCity(text(d)),
  settings: (d) => {
    const s = { ...db.data.settings };
    const pick = (k, list) => list.includes(d?.[k]) && (s[k] = d[k]);
    pick("units", ["c", "f"]);
    pick("hours", ["auto", "12", "24"]);
    for (const k of ["sound", "snap", "startup", "updates", "notify"]) if (typeof d?.[k] === "boolean") s[k] = d[k];
    const c = d?.city;
    const moved = c && typeof c.name === "string" && Math.abs(c.lat) <= 90 && Math.abs(c.lon) <= 180;
    if (moved) s.city = { name: c.name.slice(0, 80), area: text(c.area).slice(0, 120), lat: c.lat, lon: c.lon };
    change({ settings: s });
    if (typeof d?.startup === "boolean" && app.isPackaged) app.setLoginItemSettings({ openAtLogin: s.startup });
    if (moved) {
      forecast = null;
      tell("weather", null);
      updateWeather();
    }
  },
};
function time(what) {
  change(what);
  plan();
}
const myTimer = (w, timer) => (changeWidget(w.id, { timer }), plan());
function addTodos(lines) {
  let list = db.data.todos;
  for (const line of lines) {
    const it = L.readTime(line, Date.now());
    list = L.todos.add(list, it.text, randomUUID(), { ...(it.today && { when: "today" }), ...(it.at && { at: it.at, every: it.every }) });
  }
  time({ todos: list });
}
const dropTask = () => db.data.pomodoro.task && !db.data.todos.some((t) => t.id === db.data.pomodoro.task) && change({ pomodoro: { ...db.data.pomodoro, task: null } });

function from(event) {
  if (!event.senderFrame?.url.startsWith("panes://ui/") || event.senderFrame !== event.sender.mainFrame) throw new Error("Not allowed");
  return [...open].find(([, win]) => win.webContents === event.sender)?.[0];
}
ipcMain.handle("start", (event) => {
  from(event);
  const win = BrowserWindow.fromWebContents(event.sender);
  setImmediate(() => !win.isDestroyed() && sendPlace(win));
  return { state: share(), walls, weather: forecast, health, edge: L.EDGE };
});
ipcMain.handle("act", (event, name, data) => {
  const id = from(event);
  if (!Object.hasOwn(ACTIONS, name)) throw new Error("Unknown action");
  const w = id && widget(id);
  if (/^(timer|size|move):|^widget:(pin|menu|cycle)/.test(name) && !w) return;
  return ACTIONS[name](data, w);
});

// ---------- start
let quitting = false;
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.commandLine.appendSwitch("disable-component-update");
  app.on("second-instance", () => (raise(), openGallery()));
  app.on("window-all-closed", () => {}); // The tray icon keeps it going.
  app.on("before-quit", () => {
    quitting = true;
    db?.flush();
  });
  app.whenReady().then(async () => {
    app.setAppUserModelId("com.miguelkua.panes");
    Menu.setApplicationMenu(null);
    db = store.open(app.getPath("userData"));
    protocol.handle("panes", serve);
    session.defaultSession.setPermissionRequestHandler((_, __, answer) => answer(false));
    session.defaultSession.setSpellCheckerEnabled(false);
    await updateWalls();
    globalShortcut.register(KEY, raise);
    tray = new Tray(nativeImage.createFromPath(path.join(UI, "tray.png")));
    startUpdates();
    trayMenu();
    tray.on("click", raise);
    if (db.isNew) for (const type of ["clock", "weather", "pomodoro", "todo"]) add(type);
    else db.data.widgets.filter((w) => L.TYPES[w.type]).forEach(show);
    if (db.isNew || !db.data.widgets.length) openGallery();
    screensChanged();
    ring();
    updateWeather();
    updateHealth();
    setInterval(updateWeather, 15 * 60_000);
    setInterval(updateHealth, 2000);
    setInterval(() => updateLive(), 3000);
    // Pip says good evening too.
    setInterval(() => tell("state", share()), 10 * 60_000);
    wallpaper.watch(updateWalls);
    desktop.watch(() => [...open].filter(([id, win]) => !win.isDestroyed() && !widget(id)?.pinned).map(([, win]) => win));
    for (const e of ["display-added", "display-removed", "display-metrics-changed"]) screen.on(e, screensChanged);
    powerMonitor.on("resume", () => (ring(), updateWeather(true)));
  });
}
