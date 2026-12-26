const { app, BrowserWindow, Menu, Notification, Tray, globalShortcut, ipcMain, nativeImage, powerMonitor, protocol, screen, session, shell } = require("electron");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const batteries = require("./batteries.cjs");
const calendar = require("./calendar.cjs");
const desktop = require("./desktop.cjs");
const live = require("./live.cjs");
const L = require("./logic.cjs");
const news = require("./news.cjs");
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
let devices = [];
let warned = [];
let headlines = null;
/** id of a calendar -> its events, or { problem } */
const agendas = new Map();
let events = [];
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
const agenda = () => ({ events, problem: [...agendas.values()].some((a) => a.problem), loaded: agendas.size > 0 });
/** What pages get. The addresses of calendars stay here. */
const share = () => ({ ...db.data, told: undefined, calendars: db.data.calendars.map(({ secret, ...c }) => c), colours: calendar.COLOURS, behind: live.about(), version: app.getVersion(), update: updates?.is ?? { state: "off" }, types: L.TYPES, sizes: L.SIZES, every: L.EVERY, parts: L.PARTS, feeds: Object.fromEntries(Object.entries(news.FEEDS).map(([k, [name]]) => [k, name])), shown: L.todos.shown(db.data.todos), pip: L.buddy(db.data, Date.now(), put, calendar.next(events, Date.now())), shortcut: globalShortcut.isRegistered(KEY) ? "Ctrl + Alt + W" : null });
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
    if (["https://open-meteo.com/", "https://calendar.google.com/calendar/u/0/r/settings"].includes(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e) => e.preventDefault());
}

function add(type, face = "analog", parts = null) {
  if (!L.TYPES[type] || db.data.widgets.length >= 30) return;
  const [width, height] = L.SIZES[face === "flip" || parts ? "wide" : L.TYPES[type].size];
  const at = L.findSpot([width, height], others(), screen.getPrimaryDisplay().workArea);
  const w = { id: randomUUID(), type, ...at, w: width, h: height, pinned: false, ...(type === "timer" && { timer: L.timer.fresh() }), ...(type === "clock" && { face: FACES.includes(face) ? face : "analog" }), ...(type === "computer" && { show: L.showList(parts) }) };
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

/** Everything, or any mix of parts and wireless things. */
function partsMenu(w) {
  const pick = (key, label) => ({ label, type: "checkbox", checked: !!w.show?.includes(key), click: () => changeWidget(w.id, { show: L.toggleShow(widget(w.id)?.show ?? null, key) }) });
  const known = Object.entries(db.data.devices);
  return [
    { label: "Everything", type: "checkbox", checked: !w.show, click: () => changeWidget(w.id, { show: null }) },
    { type: "separator" },
    ...Object.entries(L.PARTS).filter(([k]) => k !== "battery" || health?.battery).map(([k, name]) => pick(k, name)),
    ...(known.length ? [{ type: "separator" }, ...known.map(([id, d]) => pick(`dev:${id}`, d.name.replaceAll("&", "&&")))] : []),
  ];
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
    ...(w.type === "computer" ? [{ type: "separator" }, { label: "Show", submenu: partsMenu(w) }] : []),
    ...(w.type === "calendar" ? [{ type: "separator" }, { label: "Choose calendars", click: () => openGallery("settings:calendar") }, { label: "Get the latest", click: () => updateCalendars() }] : []),
    ...(w.type === "news" ? [{ type: "separator" }, { label: "Choose the news", click: () => openGallery("settings:news") }, { label: "Get the latest", click: () => updateNews(true) }] : []),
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
  const ends = [db.data.pomodoro.endsAt, ...db.data.widgets.map((w) => w.timer?.endsAt), ...db.data.todos.filter((t) => !t.done || t.every).map((t) => t.at), calendar.reminders(events, now, db.data.settings.eventLead, db.data.told).at].filter(Number.isFinite);
  if (ends.length) alarm = setTimeout(ring, Math.min(2 ** 31 - 1, Math.max(0, Math.min(...ends) - now)));
}
function notify(title, body, sound = true, click = raise) {
  if (sound) tell("chime");
  if (!db.data.settings.notify || !Notification.isSupported()) return false;
  const n = new Notification({ title, body, silent: true, icon: path.join(UI, "icon.png") });
  n.on("click", click);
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
  const soon = calendar.reminders(events, now, db.data.settings.eventLead, db.data.told).now;
  if (soon.length) {
    change({ told: [...db.data.told, ...soon.map((e) => e.id)].slice(-200) });
    for (const e of soon.slice(0, 4)) {
      const min = Math.max(1, Math.ceil((e.start - now) / L.MIN)), when = new Date(e.start).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
      notify(e.title, `In ${min} min, at ${when}.${e.place ? ` ${e.place}.` : ""}${e.join ? " Click to join." : ""}`, true, e.join ? () => shell.openExternal(e.join) : raise);
    }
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
const moving = {};
let still = {}, looking = false, waiting = false, behind = "";
/** Moving wallpapers are looked at again and again, and laid over what Windows says is there. */
async function updateLive(force) {
  if (looking) return void (waiting ||= force);
  looking = true;
  const next = { ...still };
  for (const d of screen.getAllDisplays()) if (moving[d.id]) next[d.id] = walls[d.id];
  let changed = force;
  try {
    const got = await live.read(screen.getAllDisplays(), { still, mode: db.data.settings.behind, again: force, own: [...open.values()].filter((w) => !w.isDestroyed() && w.isVisible()).map((w) => ({ win: Number(w.getNativeWindowHandle().readBigUInt64LE()), ...screen.dipToScreenRect(w, w.getBounds()) })) });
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
  const seen = JSON.stringify(live.about());
  if (seen !== behind) (behind = seen, tell("state", share()));
  if (changed) (walls = next, tell("wallpaper", walls));
  if (waiting) (waiting = false, updateLive(true));
}

// ---------- the computer itself
async function updateHealth() {
  if (!db.data.widgets.some((w) => w.type === "computer")) return;
  const now = await sensors.read().catch((e) => (console.error("[sensors]", e.message), null));
  if (now) health = { ...now, devices };
  if (!health) return;
  tell("health", health);
}

async function updateBatteries() {
  if (!db.data.widgets.some((w) => w.type === "computer")) return;
  devices = await batteries.read().catch((e) => (console.error("[batteries]", e.message), devices));
  const fresh = devices.filter((d) => db.data.devices[d.id]?.name !== d.name);
  if (fresh.length) change({ devices: Object.fromEntries([...Object.entries(db.data.devices), ...fresh.map((d) => [d.id, { name: d.name, kind: d.kind }])].slice(-30)) });
  const low = batteries.low(devices, warned);
  warned = low.warned;
  if (db.data.settings.lowBattery) for (const d of low.now) notify(`${d.name} is running low`, d.percent === null ? "Time to charge it or change its batteries." : `${d.percent}% left. Time to charge it.`, false);
  if (health) tell("health", (health = { ...health, at: Date.now(), devices, only: true }));
}

// ---------- news
async function updateNews(fresh) {
  if (!db.data.widgets.some((w) => w.type === "news")) return;
  if (!fresh && headlines?.at > Date.now() - 14 * 60_000) return;
  const { news: chosen } = db.data.settings;
  try {
    headlines = await news.read(chosen);
    if (db.data.settings.news !== chosen) return updateNews(true);
  } catch (e) {
    console.error("[news]", e.message);
    headlines = headlines?.stories ? { ...headlines, stale: true } : { problem: true };
  }
  tell("news", headlines);
}

// ---------- calendars
async function updateCalendars(only) {
  await Promise.all(db.data.calendars.filter((c) => !only || c.id === only).map(async (c) => {
    try {
      const got = await calendar.update(c);
      agendas.set(c.id, { events: got.events.map((e) => ({ ...e, calendar: c.id })) });
    } catch (e) {
      console.error("[calendar]", e.message);
      // What was read before is still likely to be right.
      agendas.set(c.id, { events: agendas.get(c.id)?.events ?? [], problem: true });
    }
  }));
  for (const id of agendas.keys()) if (!db.data.calendars.some((c) => c.id === id)) agendas.delete(id);
  events = calendar.join([...agendas.values()].map((a) => a.events));
  tell("calendar", agenda());
  tell("state", share());
  ring();
}
/** Tries an address before keeping it. Gives { name } or { problem }. */
async function addCalendar(typed) {
  const { url, problem } = calendar.address(typed);
  if (problem) return { problem };
  if (db.data.calendars.length >= 10) return { problem: "many" };
  try {
    const got = await calendar.fetchFrom(url), id = randomUUID();
    const used = db.data.calendars.map((c) => c.colour);
    const kept = { id, name: got.name || new URL(url).host, colour: calendar.COLOURS.find((c) => !used.includes(c)) ?? calendar.COLOURS[0], secret: calendar.lock(url) };
    change({ calendars: [...db.data.calendars, kept] });
    agendas.set(id, { events: got.events.map((e) => ({ ...e, calendar: id })) });
    await updateCalendars("none");
    return { name: kept.name };
  } catch (e) {
    console.error("[calendar]", e.message);
    return { problem: e.problem ?? (/answered 40\d/.test(e.message) ? "refused" : "reach") };
  }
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
  "event:join": (d) => {
    const link = events.find((e) => e.id === d)?.join;
    if (link) shell.openExternal(link);
  },
  "calendar:add": (d) => addCalendar(text(d).slice(0, 2000)),
  "calendar:remove": (d) => (change({ calendars: db.data.calendars.filter((c) => c.id !== d) }), updateCalendars("none")),
  "calendar:colour": (d) => /^#[0-9a-f]{6}$/i.test(d?.colour) && change({ calendars: db.data.calendars.map((c) => (c.id === d.id ? { ...c, colour: d.colour } : c)) }),
  "calendar:refresh": () => updateCalendars(),
  "buddy:later": (d) => ((put = text(d).startsWith("event:") ? { ...put, event: d.slice(6) } : { ...put, [d === "later" ? "later" : "twice"]: true }), change({})),
  "buddy:focus": (d) => {
    const p = db.data.pomodoro.mode === "focus" ? db.data.pomodoro : L.pomodoro.to(db.data.pomodoro, "focus");
    time({ pomodoro: { ...L.timer.start(p, Date.now()), task: db.data.todos.some((t) => t.id === d) ? d : null } });
  },
  "buddy:one": (d) => db.data.widgets.filter((w) => L.alike(w) === d).slice(1).forEach((w) => remove(w.id)),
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
  "widget:add": (d) => (add(d?.type ?? d, d?.face, d?.show), updateWeather(), updateHealth().then(updateBatteries), updateNews()),
  "widget:show": (d) => widget(d?.id)?.type === "computer" && changeWidget(d.id, { show: d.key ? L.toggleShow(widget(d.id).show ?? null, d.key) : null }),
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
  /** `free` is while Alt is held: exactly where the mouse is. */
  "move:step": (free, w) => {
    if (sizing?.id !== w.id) return;
    const at = screen.getCursorScreenPoint();
    const to = { ...sizing.box, x: sizing.box.x + at.x - sizing.from.x, y: sizing.box.y + at.y - sizing.from.y };
    sizing.free = free === true || !db.data.settings.snap;
    sizing.raw = to;
    sizing.now = sizing.free ? to : L.snap(to, others(w.id), screen.getDisplayMatching(to).workArea);
    open.get(w.id)?.setBounds(grow(sizing.now), false);
  },
  "move:end": (_, w) => {
    if (sizing?.id !== w.id) return;
    const { now, raw, free } = sizing;
    sizing = null;
    if (now) place(w.id, free ? now : L.settle(raw, others(w.id), screen.getDisplayMatching(raw).workArea));
  },
  "size:start": (d, w) => {
    const win = open.get(w.id);
    if (win) sizing = { id: w.id, side: /^(n|s)?(e|w)?$/.test(text(d)) ? text(d) || "se" : "se", from: screen.getCursorScreenPoint(), box: boxOf(w) };
  },
  "size:move": (free, w) => {
    if (sizing?.id !== w.id) return;
    const at = screen.getCursorScreenPoint();
    sizing.now = L.pull(sizing.box, sizing.side, at.x - sizing.from.x, at.y - sizing.from.y, L.TYPES[w.type].min);
    if (db.data.settings.snap && free !== true) {
      const { min } = L.TYPES[w.type], to = L.snapEdges(sizing.now, sizing.side, others(w.id), screen.getDisplayMatching(sizing.now).workArea);
      if (to.width >= min[0] && to.height >= min[1]) sizing.now = to;
    }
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
  "news:open": (d) => {
    // Only a story that is on the list, so a page cannot open anything else.
    const link = headlines?.stories?.find((s) => s.link === d)?.link;
    if (link) shell.openExternal(link);
  },
  /** Tries a feed before it is kept. Gives its name, or null when it is not one. */
  "news:add": async (d) => {
    const url = news.web(text(d).includes("://") ? d : `https://${text(d)}`);
    const got = url && (await news.feed(null, url).catch((e) => (console.error("[news]", e.message), null)));
    if (!got) return null;
    setNews({ ...db.data.settings.news, own: [...db.data.settings.news.own, url] });
    return got[0].from;
  },
  "news:choose": (d) => setNews(d),
  "city:find": (d) => weather.findCity(text(d)),
  settings: (d) => {
    const s = { ...db.data.settings };
    const pick = (k, list) => list.includes(d?.[k]) && (s[k] = d[k]);
    pick("units", ["c", "f"]);
    pick("hours", ["auto", "12", "24"]);
    for (const k of ["sound", "snap", "startup", "updates", "notify", "lowBattery"]) if (typeof d?.[k] === "boolean") s[k] = d[k];
    if ([0, 5, 10, 15, 30, 60].includes(Number(d?.eventLead))) s.eventLead = Number(d.eventLead);
    pick("behind", ["auto", "screen", "plain"]);
    if (d && "font" in d) s.font = L.font(d.font);
    const c = d?.city;
    const moved = c && typeof c.name === "string" && Math.abs(c.lat) <= 90 && Math.abs(c.lon) <= 180;
    if (moved) s.city = { name: c.name.slice(0, 80), area: text(c.area).slice(0, 120), lat: c.lat, lon: c.lon };
    const other = s.behind !== db.data.settings.behind;
    change({ settings: s });
    if (other) updateLive(true);
    if (d?.eventLead !== undefined) ring();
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
function setNews(chosen) {
  change({ settings: { ...db.data.settings, news: news.choice(chosen) } });
  updateNews(true);
}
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
  return { state: share(), walls, weather: forecast, health, news: headlines, calendar: agenda(), edge: L.EDGE };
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
    // The list of installed fonts is the only thing a page may ask Windows for, and only the settings window.
    session.defaultSession.setPermissionRequestHandler((from, what, answer) => answer(what === "local-fonts" && from === gallery?.webContents));
    session.defaultSession.setPermissionCheckHandler((from, what) => what === "local-fonts" && from === gallery?.webContents);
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
    updateHealth().then(updateBatteries);
    updateNews();
    updateCalendars();
    setInterval(() => updateCalendars(), 10 * 60_000);
    setInterval(updateBatteries, 60_000);
    setInterval(() => updateNews(), 15 * 60_000);
    setInterval(updateWeather, 15 * 60_000);
    setInterval(updateHealth, 2000);
    setInterval(() => updateLive(), 3000);
    // Pip says good evening too.
    setInterval(() => {
      const e = calendar.next(events, Date.now());
      if ((e && e.start - Date.now() < 95 * L.MIN) || new Date().getMinutes() % 10 === 0) tell("state", share());
    }, 60_000);
    wallpaper.watch(updateWalls);
    desktop.watch(() => [...open].filter(([id, win]) => !win.isDestroyed() && !widget(id)?.pinned).map(([, win]) => win));
    for (const e of ["display-added", "display-removed", "display-metrics-changed"]) screen.on(e, screensChanged);
    powerMonitor.on("resume", () => (ring(), updateWeather(true), updateNews(true), updateCalendars()));
  });
}
