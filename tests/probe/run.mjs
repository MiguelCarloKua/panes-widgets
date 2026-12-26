import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const E = "node_modules\\electron\\dist\\electron.exe";
const ps = (t) => (writeFileSync("s.ps1", t), spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "s.ps1"], { encoding: "utf8", maxBuffer: 1e8 }).stdout.trim());
const kill = (c) => spawnSync("taskkill", ["/pid", String(c.pid), "/t", "/f"]);
// The same plain green that Windows has set under the moving wallpaper.
const windows = (picture) => ps(`Add-Type 'using System.Runtime.InteropServices; public class W { [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int SystemParametersInfo(int a, int b, string c, int d); [DllImport("user32.dll")] public static extern bool SetSysColors(int n, int[] e, int[] c); }'
Set-ItemProperty 'HKCU:\\Control Panel\\Colors' Background '10 80 54'; [W]::SetSysColors(1, @(1), @(3559434)) | Out-Null
[W]::SystemParametersInfo(20, 0, ${picture ? "'C:\\Windows\\Web\\Wallpaper\\Windows\\img0.jpg'" : "''"}, 3) | Out-Null
(New-Object -ComObject Shell.Application).MinimizeAll()`);
for (const [name, how, mode] of [["worker", "worker", "auto"], ["bottom", "bottom", "auto"], ["screen", "worker", "screen"], ["static", null, "auto"]]) {
  windows(name === "static");
  const wall = how && spawn(E, ["tests/probe/wall.cjs", how], { stdio: "inherit" });
  await wait(5000);
  const data = process.env.RUNNER_TEMP + "\\p" + Date.now();
  mkdirSync(data);
  const w = (id, type, x, y, W, h, o = {}) => ({ id, type, x, y, w: W, h, pinned: false, ...o });
  writeFileSync(data + "\\panes.json", JSON.stringify({ widgets: [w("a", "clock", 130, 60, 356, 170, { face: "flip" }), w("b", "todo", 500, 60, 356, 356), w("c", "clock", 316, 246, 170, 170, { face: "analog", style: { surface: "liquid", paint: { from: "#4a4e5a", to: "#1d1f26", angle: 160 } } })], todos: [], settings: { behind: mode } }));
  const app = spawn(E, [".", "--remote-debugging-port=9336", "--user-data-dir=" + data], { stdio: "inherit" });
  await wait(11000);
  const t = (await fetch("http://127.0.0.1:9336/json/list").then((r) => r.json())).find((t) => t.url.includes("widget"));
  const s = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r) => (s.onopen = r));
  const got = await new Promise((r) => ((s.onmessage = (m) => r(JSON.parse(m.data).result?.result?.value)), s.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression: "panes.start().then(s=>({behind:s.state.behind,walls:Object.values(s.walls).map(w=>[w.colour,!!w.live,(w.url||'').length])}))", awaitPromise: true, returnByValue: true } }))));
  console.log("STATE", name, JSON.stringify(got));
  console.log(`PIC-${name}:` + ps(`Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$s = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $b = New-Object System.Drawing.Bitmap $s.Width, $s.Height
[System.Drawing.Graphics]::FromImage($b).CopyFromScreen(0, 0, 0, 0, $b.Size); $m = New-Object System.IO.MemoryStream
$b.Save($m, [System.Drawing.Imaging.ImageFormat]::Jpeg); [Convert]::ToBase64String($m.ToArray())`));
  kill(app);
  if (wall) kill(wall);
  await wait(1500);
}
process.exit();
