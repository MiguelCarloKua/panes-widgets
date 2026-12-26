const { app, BrowserWindow, screen } = require("electron");
const koffi = require("koffi"), how = process.argv.at(-1);
const u = koffi.load("user32.dll"), p = "uintptr_t", f = (n, r, a) => u.func("__stdcall", n, r, a);
const find = f("FindWindowExW", p, [p, p, "str16", "str16"]), send = f("SendMessageTimeoutW", p, [p, "uint32", p, p, "uint32", "uint32", p]), into = f("SetParent", p, [p, p]), place = f("SetWindowPos", "bool", [p, p, "int", "int", "int", "int", "uint32"]);
app.whenReady().then(async () => {
  const w = new BrowserWindow({ ...screen.getPrimaryDisplay().bounds, frame: false, show: false, focusable: how !== "bottom", skipTaskbar: true, webPreferences: { backgroundThrottling: false } });
  await w.loadFile(__dirname + "/live.html");
  w.showInactive();
  const me = Number(w.getNativeWindowHandle().readBigUInt64LE()), progman = find(0, 0, "Progman", null);
  if (how === "bottom") place(me, 1, 0, 0, 0, 0, 0x13);
  else if (how === "worker") {
    send(progman, 0x052c, 0xd, 1, 0, 1000, 0);
    let host = find(progman, 0, "WorkerW", null);
    for (let t = 0; !host && (t = find(0, t, "WorkerW", null)); ) if (find(t, 0, "SHELLDLL_DefView", null)) host = find(0, t, "WorkerW", null);
    into(me, host || progman);
  }
  console.log("placed", how);
});
