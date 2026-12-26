// Updates the installed app to the newer build in dist-next, the way a person would, from a server on this computer.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { basename, dirname, join } from "node:path";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const need = (what, ok) => {
  console.log(ok ? "ok " : "BAD", what);
  if (!ok) process.exitCode = 1;
};
const programs = join(process.env.LOCALAPPDATA, "Programs");
const app = readdirSync(programs).map((d) => join(programs, d, "Panes.exe")).find(existsSync);
const now = JSON.parse(readFileSync("package.json", "utf8")).version;

let sent = 0;
const server = createServer((req, res) => {
  const name = basename(new URL(req.url, "http://x").pathname);
  const file = ["dist-next", "dist"].map((d) => join(d, name)).find(existsSync);
  if (!file) return res.writeHead(404).end();
  let data = readFileSync(file);
  const total = data.length;
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? "");
  if (range) data = data.subarray(Number(range[1]), range[2] ? Number(range[2]) + 1 : undefined);
  sent += data.length;
  res.writeHead(range ? 206 : 200, { "Content-Length": data.length, "Accept-Ranges": "bytes", ...(range && { "Content-Range": `bytes ${range[1]}-${Number(range[1]) + data.length - 1}/${total}` }) }).end(data);
}).listen(8099, "127.0.0.1");

const feed = join(dirname(app), "resources", "app-update.yml");
const before = readFileSync(feed, "utf8");
need(`the app looks at its GitHub releases: ${before.replace(/\s+/g, " ")}`, /provider: github/.test(before) && /repo: panes-widgets/.test(before));
writeFileSync(feed, `provider: generic\nurl: http://127.0.0.1:8099\nuseMultipleRangeRequest: false\n${before.match(/updaterCacheDirName:.*/)[0]}\n`);

const start = async () => {
  spawn(app, ["--remote-debugging-port=9335"], { stdio: "inherit" });
  for (let i = 0; i < 60; i++) {
    await wait(1000);
    const page = await fetch("http://127.0.0.1:9335/json/list").then((r) => r.json(), () => []).then((l) => l.find((t) => t.url.startsWith("panes://")));
    if (!page) continue;
    const socket = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r) => (socket.onopen = r));
    let id = 0;
    const waiting = new Map();
    socket.onmessage = ({ data }) => (data = JSON.parse(data), waiting.get(data.id)?.(data.result));
    return (expression) => new Promise((r) => (waiting.set(++id, (x) => r(x.result?.value)), socket.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true } }))));
  }
  throw new Error("Panes did not open");
};
const version = () => spawnSync("powershell", ["-NoProfile", "-Command", `(Get-Item '${app}').VersionInfo.ProductVersion`], { encoding: "utf8" }).stdout.trim();
const running = () => spawnSync("tasklist", ["/FI", "IMAGENAME eq Panes.exe", "/NH"], { encoding: "utf8" }).stdout.includes("Panes.exe");
const STATE = "panes.start().then((s) => s.state)";

let run = await start();
await run("panes.act('todo:add', 'Still here after the update')");
await run("panes.act('settings', { units: 'f' })");
// Google's own calendar of Philippine holidays, which is public. Its address must be kept, and only encrypted.
const HOLIDAYS = "https://calendar.google.com/calendar/ical/en.philippines%23holiday%40group.v.calendar.google.com/public/basic.ics";
const added = await run(`panes.act('calendar:add', '${HOLIDAYS}')`);
const agenda = await run("panes.start().then((s) => s.calendar)");
need(`a Google calendar: ${JSON.stringify(added)}, ${agenda?.events.length} events, first ${agenda?.events[0]?.title}`, !!added?.name && agenda.events.length > 3);
await wait(1000);
const folder = ["Panes", "panes-widgets"].map((n) => join(process.env.APPDATA, n, "panes.json")).find(existsSync);
const written = readFileSync(folder, "utf8");
need("its address is not written down or given to pages", JSON.parse(written).calendars[0].secret.length > 100 && !/basic\.ics|holiday%40/.test(written) && !(await run("panes.start().then((s) => JSON.stringify(s))")).match(/basic\.ics|secret/));
const old = await run(STATE);
need(`${old.version} is running`, old.version === now);
await run("panes.act('update:check')");
let is = {};
for (let i = 0; i < 90 && !["ready", "problem"].includes(is.state); i++) {
  await wait(1000);
  is = (await run(STATE)).update;
}
need(`the newer version is ready: ${JSON.stringify(is)}`, is.state === "ready" && is.version === "99.0.0");
const size = statSync(join("dist-next", "Panes-Setup-99.0.0.exe")).size;
need(`only the changed parts were downloaded: ${(sent / 1e6).toFixed(1)} of ${(size / 1e6).toFixed(1)} MB`, sent < size / 2);

run("panes.act('update:install')");
let got = "";
for (let i = 0; i < 90 && !(got.startsWith("99.0.0") && running()); i++) {
  await wait(1000);
  got = existsSync(app) ? version() : "";
}
need(`installed ${got}`, got.startsWith("99.0.0"));
await wait(5000);
need("Panes opened again by itself", running());
spawnSync("taskkill", ["/im", "Panes.exe", "/t", "/f"]);
await wait(2000);
run = await start();
const after = await run(STATE);
let again = null;
for (let i = 0; i < 20 && !again?.events.length; i++) (await wait(1000), again = await run("panes.start().then((s) => s.calendar)"));
need(`the calendar still opens after the update: ${again?.events.length} events`, again?.events.length === agenda.events.length && !again.problem);
need(`${after.version} is running with the same widgets, to-dos and settings`, after.version === "99.0.0" && JSON.stringify([after.widgets, after.todos, after.settings]) === JSON.stringify([old.widgets, old.todos, old.settings]) && after.todos.length > 0);
spawnSync("taskkill", ["/im", "Panes.exe", "/t", "/f"]);
server.close();
process.exit();
