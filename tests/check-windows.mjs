// Installs the finished installer on this Windows computer, opens the widgets and looks at the desktop.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const need = (what, ok) => {
  console.log(ok ? "ok " : "BAD", what);
  if (!ok) process.exitCode = 1;
};
const shell = (script) => {
  writeFileSync("check.ps1", script);
  const r = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "check.ps1"], { encoding: "utf8", timeout: 60_000 });
  if (r.status) console.log(r.stderr?.slice(0, 600));
  return r.stdout ?? "";
};
// Any picture that comes with Windows will do as a wallpaper.
console.log(shell(`$p = Get-ChildItem C:\\Windows\\Web -Recurse -Include *.jpg -ErrorAction SilentlyContinue | Sort-Object Length -Descending | Select-Object -First 1
Add-Type 'using System.Runtime.InteropServices; public class W { [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int SystemParametersInfo(int a, int b, string c, int d); }'
Set-ItemProperty 'HKCU:\\Control Panel\\Desktop' WallpaperStyle 10
[W]::SystemParametersInfo(20, 0, $p.FullName, 3) | Out-Null
"wallpaper $($p.FullName)"`).trim());

const setup = readdirSync("dist").find((f) => f.endsWith(".exe"));
const code = spawnSync(join("dist", setup), ["/S"], { timeout: 180_000 }).status;
need(`installer finished (${code})`, code === 0);
const programs = join(process.env.LOCALAPPDATA, "Programs");
const app = readdirSync(programs).map((d) => join(programs, d, "Panes.exe")).find(existsSync);
need(`installed at ${app}`, !!app);
if (!app) process.exit(1);

const data = join(process.env.APPDATA, "check-panes");
const child = spawn(app, ["--remote-debugging-port=9334", `--user-data-dir=${data}`], { stdio: "inherit" });
let list = [];
for (let i = 0; i < 60 && list.length < 5; i++) {
  await wait(1000);
  list = (await fetch("http://127.0.0.1:9334/json/list").then((r) => r.json(), () => [])).filter((t) => t.url.startsWith("panes://"));
}
need(`four widgets and the add window opened (${list.length})`, list.length === 5);

const connect = async (target) => {
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => (socket.onopen = r));
  let id = 0;
  const waiting = new Map();
  socket.onmessage = ({ data: text }) => {
    const m = JSON.parse(text);
    waiting.get(m.id)?.(m.result);
  };
  return (expression) => new Promise((r) => (waiting.set(++id, (x) => r(x.result?.value)), socket.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true } }))));
};
const pages = [];
for (const t of list) {
  const run = await connect(t);
  pages.push({ run, gallery: t.url.includes("gallery"), kind: await run("document.querySelector('.fit')?.className ?? ''") });
}
const add = pages.find((p) => p.gallery), first = pages.find((p) => !p.gallery);
if (add && first) {
  const walls = await first.run("panes.start().then((s) => Object.values(s.walls).map((w) => [!!w.url, Math.round(w.width), Math.round(w.height), w.colour]))");
  need(`the glass has the real wallpaper: ${JSON.stringify(walls)}`, walls?.every((w) => w[0]));
  await add.run("panes.act('todo:add', 'Try Panes on Windows')");
  await add.run("panes.act('todo:add', 'Drag this one up')");
  await add.run("panes.act('pomodoro:toggle')");
  const city = await add.run("panes.act('city:find', 'Manila').then((c) => panes.act('settings', { city: c[0] }).then(() => c[0].name))").catch(() => null);
  need(`city search: ${city}`, city === "Manila");
  const sky = pages.find((p) => /weather|ask/.test(p.kind));
  let seen = "";
  for (let i = 0; i < 15 && !/°/.test(seen); i++) {
    await wait(1000);
    seen = await sky.run("document.querySelector('.fit').innerText.replace(/\\s+/g, ' ')");
  }
  // The forecast has a daily limit for each address, and this one is shared with strangers.
  console.log(/°/.test(seen) ? "ok " : "note", `real forecast: ${seen}`);
  // Every news site is tried. One that is down today is worth knowing, but is not our fault.
  await add.run("panes.act('widget:add', 'news')");
  const all = await add.run("panes.start().then((s) => { const on = Object.keys(s.state.feeds); return panes.act('news:choose', { on }).then(() => on.length); })");
  let paper = null;
  for (let i = 0; i < 30 && !(paper?.failed && paper.froms > 1); i++) {
    await wait(1000);
    paper = await add.run("panes.start().then(({ news: n }) => n?.stories && { count: n.stories.length, pictures: n.stories.filter((s) => s.image).length, failed: n.failed, froms: new Set(n.stories.map((s) => s.from)).size, first: n.stories[0].title })");
  }
  need(`news from ${all} sites: ${JSON.stringify(paper)}`, paper?.count > 5 && paper.failed.length < all / 2);
  await add.run("panes.start().then((s) => panes.act('widget:remove', s.state.widgets.find((w) => w.type === 'news').id))");
  await add.run("panes.act('widget:add', 'timer')");
  await wait(2500);
  await add.run("window.close()");
  await wait(1500);
  // Pictures of the desktop, small enough to read from the log.
  const picture = (name, before = "") => {
    const got = shell(`${before}
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$s = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$b = New-Object System.Drawing.Bitmap $s.Width, $s.Height
[System.Drawing.Graphics]::FromImage($b).CopyFromScreen(0, 0, 0, 0, $b.Size)
$m = New-Object System.IO.MemoryStream
$b.Save($m, [System.Drawing.Imaging.ImageFormat]::Jpeg)
[Convert]::ToBase64String($m.ToArray())`).trim();
    need(`${name} picture (${got.length})`, got.length > 20_000);
    for (let i = 0; i < got.length; i += 4000) console.log(`PIC-${name}:${got.slice(i, i + 4000)}`);
  };
  const list2 = (await fetch("http://127.0.0.1:9334/json/list").then((r) => r.json())).filter((t) => t.url.includes("widget.html"));
  const widgets = await Promise.all(list2.map(connect));
  // Pull the corner of one with the real mouse. It has to be on top, or something else gets the press.
  for (const run of widgets) await run("panes.act('widget:pin')");
  const ONE = "panes.start().then((s) => { const w = s.state.widgets.find((w) => w.id === panes.id); return [w.x, w.y, w.w, w.h, devicePixelRatio]; })";
  const [x, y, w, h, k] = await widgets[0](ONE);
  const at = [x + w - 5, y + h - 5, x + w - 85, y + h + 60].map((n) => Math.round(n * k));
  console.log(spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "tests/mouse.ps1", `drag ${at.join(" ")}`], { encoding: "utf8" }).stdout.trim());
  for (const run of widgets) {
    if (!(await run("!!document.querySelector('.tick')"))) continue;
    // Lined up, so that nothing covers it.
    await run("panes.act('tidy')");
    await wait(700);
    const spot = await run("(() => { const b = document.querySelector('.tick').getBoundingClientRect(); return [screenX + b.x + b.width / 2, screenY + b.y + b.height / 2].map((n) => Math.round(n * devicePixelRatio)); })()");
    console.log(spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "tests/mouse.ps1", `click ${spot.join(" ")}`], { encoding: "utf8" }).stdout.trim());
    need("a to-do can be ticked with the mouse", await run("panes.start().then((s) => s.state.todos.some((t) => t.done))"));
  }
  const now = await widgets[0](ONE);
  need(`the corner can be pulled with the mouse: ${[w, h]} to ${now.slice(2, 4)}`, now[3] > h + 30);
  for (const run of widgets) await run("panes.act('widget:pin')");
  for (const run of widgets) await run("panes.act('widget:pin')");
  await wait(1200);
  picture("pinned");
  for (const run of widgets) await run("panes.act('widget:pin')");
  picture("desktop", "(New-Object -ComObject Shell.Application).ToggleDesktop(); Start-Sleep 3");
  picture("covered", "Start-Process notepad; Start-Sleep 5");
  await wait(500);
  const saved = JSON.parse(readFileSync(join(data, "panes.json"), "utf8"));
  need("work is saved", saved.todos.length === 2 && saved.widgets.length === 5 && !!saved.pomodoro.endsAt);
}
spawnSync("taskkill", ["/pid", String(child.pid), "/t", "/f"]);
process.exit();
