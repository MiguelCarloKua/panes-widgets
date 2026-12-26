// Keeps widgets that are not pinned at the level of the desktop: behind other windows, but still there after Show desktop.
// Windows shows the desktop by raising it above everything that is not kept on top, so while the desktop is in front they are too.
let user32;
try {
  if (process.platform === "win32") {
    const koffi = require("koffi");
    const lib = koffi.load("user32.dll");
    user32 = {
      front: lib.func("uintptr_t __stdcall GetForegroundWindow()"),
      className: lib.func("int __stdcall GetClassNameW(uintptr_t window, _Out_ uint16_t *name, int max)"),
      place: lib.func("bool __stdcall SetWindowPos(uintptr_t window, uintptr_t after, int x, int y, int width, int height, uint32_t flags)"),
    };
  }
} catch (e) {
  // Without it, widgets behave like ordinary small windows.
  console.error("[desktop]", e.message);
}

const handle = (win) => win.getNativeWindowHandle().readBigUInt64LE();
const BOTTOM = 1, KEEP_SIZE_PLACE_FOCUS = 0x13;
const sink = (win) => user32?.place(handle(win), BOTTOM, 0, 0, 0, 0, KEEP_SIZE_PLACE_FOCUS);

/** `loose` gives the windows that are not pinned. */
function watch(loose) {
  if (!user32) return;
  const name = new Uint16Array(64);
  let last;
  setInterval(() => {
    const front = BigInt(user32.front());
    // 0 is the moment between two windows.
    if (front === last || front === 0n) return;
    const wins = loose();
    // Using a widget does not send the others anywhere.
    if (wins.some((w) => handle(w) === front)) return;
    last = front;
    const kind = String.fromCharCode(...name.subarray(0, user32.className(front, name, name.length)));
    const desktop = kind === "Progman" || kind === "WorkerW";
    for (const w of wins) {
      w.setAlwaysOnTop(desktop, "floating");
      if (!desktop) sink(w);
    }
  }, 250).unref();
}
module.exports = { watch, sink };
