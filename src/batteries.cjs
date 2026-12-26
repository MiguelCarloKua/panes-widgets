// Batteries of wireless things. Three ways to ask, and each only reads:
// - Bluetooth: Windows keeps the last level each device told it
// - Xbox controllers: XInput, which only knows a rough level
// - Logitech with a USB receiver or Bluetooth: its own HID++ messages
// A result is { id, name, kind, percent, word, charging }. percent is null when only a word is known.

/** What a name says about the thing, for its picture. */
const kindOf = (name) =>
  /mouse|trackball|\bG ?(?:102|203|30[0-9]|40[23]|50[0-9]|60[0-9]|70[0-9]|90[0-9])\b|\bMX (?:Master|Anywhere|Vertical|Ergo)|superlight|viper|deathadder|basilisk/i.test(name) ? "mouse"
  : /keyboard|\bkeys\b|keychron|\bK\d{2,3}\b|\bG(?:613|715|733 ?TKL|915)\b/i.test(name) ? "keyboard"
  : /head(?:set|phone)|buds|airpods|earpods|\bW[HF]-|jabra|bose|hands-free|speaker|soundcore|\bJBL\b|beats/i.test(name) ? "headset"
  : /controller|gamepad|dualsense|dualshock|joy-?con|xbox/i.test(name) ? "pad"
  : /\bpen\b|stylus/i.test(name) ? "pen" : /phone|galaxy|pixel/i.test(name) ? "phone" : "other";

// ---------- Bluetooth. One device is several entries that share its address.
/** `nodes` are { id, name, level, connected } as Windows lists them. */
function readBluetooth(nodes) {
  const found = new Map();
  for (const n of nodes) {
    const at = /(?:DEV_|&|_)([0-9A-F]{12})(?![0-9A-F])/i.exec(n.id)?.[1].toUpperCase();
    if (!at || /^0+$/.test(at)) continue;
    const it = found.get(at) ?? { id: `bt-${at}`, name: null, percent: null, connected: null };
    // The entry called DEV_ is the thing itself, the others are what it can do.
    if (n.name && (/DEV_/i.test(n.id) || !it.name)) it.name = n.name;
    if (Number.isInteger(n.level) && n.level <= 100) it.percent = n.level;
    if (typeof n.connected === "boolean") it.connected = it.connected || n.connected;
    found.set(at, it);
  }
  return [...found.values()].filter((d) => d.percent !== null && d.connected !== false)
    .map(({ id, name, percent }) => ({ id, name: (name ?? "Bluetooth device").replace(/ Hands-Free.*$/i, "").slice(0, 60), kind: kindOf(name ?? ""), percent, word: null, charging: false }));
}

// ---------- Xbox
const readPad = (i, type, level) => (type === 2 || type === 3) && level <= 3 ? { id: `pad-${i}`, name: i ? `Controller ${i + 1}` : "Controller", kind: "pad", percent: null, word: ["Empty", "Low", "Medium", "Full"][level], rough: [5, 25, 60, 100][level], charging: false } : null;

// ---------- Logitech
const SOFTWARE = 0x0b; // Marks our questions, so answers meant for Logitech's own program are left alone.
const VOLTS = [[4186, 100], [4067, 90], [3989, 80], [3922, 70], [3859, 60], [3811, 50], [3778, 40], [3751, 30], [3717, 20], [3671, 10], [3646, 5], [3579, 2], [3500, 0]];
function fromVolts(mv) {
  if (mv >= VOLTS[0][0]) return 100;
  const i = VOLTS.findIndex(([v]) => mv >= v);
  if (i < 0) return 0;
  const [low, a] = VOLTS[i], [high, b] = VOLTS[i - 1];
  return Math.round(a + ((b - a) * (mv - low)) / (high - low));
}
/** Asks one Logitech device. `send(message)` gives the answer that starts with the same four bytes, or null. */
async function askLogitech(send, index) {
  const call = async (feature, fn, ...params) => {
    const m = Buffer.alloc(20);
    m.set([0x11, index, feature, (fn << 4) | SOFTWARE, ...params]);
    return (await send(m))?.subarray(4) ?? null;
  };
  const where = async (id) => (await call(0, 0, id >> 8, id & 255))?.[0] || null;
  let got = null;
  // The first answer also tells whether anybody is there at all.
  const first = await call(0, 0, 0x10, 0x04);
  if (!first) return null;
  if (first[0]) {
    const s = await call(first[0], 1);
    if (s) got = { percent: s[0] || { 8: 100, 4: 60, 2: 20, 1: 5 }[s[1] & 15] || 0, charging: s[2] >= 1 && s[2] <= 3 };
  }
  let at;
  if (!got && (at = await where(0x1000))) {
    const s = await call(at, 0);
    if (s) got = { percent: s[0], charging: s[2] >= 1 && s[2] <= 4 };
  }
  if (!got && (at = await where(0x1001))) {
    const s = await call(at, 0);
    if (s) got = { percent: fromVolts(s.readUInt16BE(0)), charging: !!(s[2] & 0x80) };
  }
  if (!got || got.percent > 100) return null;
  let name = "", kind = null;
  if ((at = await where(0x0005))) {
    const size = Math.min(48, (await call(at, 0))?.[0] ?? 0);
    while (name.length < size) {
      const part = (await call(at, 1, name.length))?.toString("latin1").split("\0")[0];
      if (!part) break;
      name += part;
    }
    name = name.slice(0, size).replace(/[^\x20-\x7e]/g, "").trim();
    kind = { 0: "keyboard", 2: "keyboard", 3: "mouse", 4: "mouse", 5: "mouse", 8: "headset" }[(await call(at, 2))?.[0]];
  }
  return { ...got, word: null, name: name || "Logitech device", kind: kind ?? kindOf(name) };
}

// ---------- Windows
let N;
function open() {
  const koffi = require("koffi");
  const cfg = koffi.load("cfgmgr32.dll"), k = koffi.load("kernel32.dll"), hid = koffi.load("hid.dll");
  const p = "uintptr_t", out = (t) => koffi.out(koffi.pointer(t));
  const f = (lib, name, result, args) => lib.func("__stdcall", name, result, args);
  let pad = null;
  try {
    pad = f(koffi.load("xinput1_4.dll"), "XInputGetBatteryInformation", "uint32", ["uint32", "uint8", "void *"]);
  } catch {
    // Some versions of Windows come without it.
  }
  N = {
    pad,
    idSize: f(cfg, "CM_Get_Device_ID_List_SizeW", "uint32", [out("uint32"), "str16", "uint32"]),
    ids: f(cfg, "CM_Get_Device_ID_ListW", "uint32", ["str16", "void *", "uint32", "uint32"]),
    locate: f(cfg, "CM_Locate_DevNodeW", "uint32", [out("uint32"), "str16", "uint32"]),
    property: f(cfg, "CM_Get_DevNode_PropertyW", "uint32", ["uint32", "void *", out("uint32"), "void *", koffi.inout(koffi.pointer("uint32")), "uint32"]),
    pathSize: f(cfg, "CM_Get_Device_Interface_List_SizeW", "uint32", [out("uint32"), "void *", "str16", "uint32"]),
    paths: f(cfg, "CM_Get_Device_Interface_ListW", "uint32", ["void *", "str16", "void *", "uint32", "uint32"]),
    hidGuid: f(hid, "HidD_GetHidGuid", "void", ["void *"]),
    parsed: f(hid, "HidD_GetPreparsedData", "uint8", [p, out(p)]),
    unparse: f(hid, "HidD_FreePreparsedData", "uint8", [p]),
    caps: f(hid, "HidP_GetCaps", "int32", [p, "void *"]),
    file: f(k, "CreateFileW", p, ["str16", "uint32", "uint32", p, "uint32", "uint32", p]),
    read: f(k, "ReadFile", "bool", [p, "void *", "uint32", p, "void *"]),
    write: f(k, "WriteFile", "bool", [p, "void *", "uint32", p, "void *"]),
    event: f(k, "CreateEventW", p, [p, "bool", "bool", p]),
    wait: f(k, "WaitForSingleObject", "uint32", [p, "uint32"]),
    cancel: f(k, "CancelIoEx", "bool", [p, "void *"]),
    result: f(k, "GetOverlappedResult", "bool", [p, "void *", out("uint32"), "bool"]),
    close: f(k, "CloseHandle", "bool", [p]),
  };
}
const key = (guid, n) => {
  const [a, b, c, d, e] = guid.split("-"), out = Buffer.alloc(20);
  out.writeUInt32LE(parseInt(a, 16), 0);
  out.writeUInt16LE(parseInt(b, 16), 4);
  out.writeUInt16LE(parseInt(c, 16), 6);
  Buffer.from(d + e, "hex").copy(out, 8);
  out.writeUInt32LE(n, 16);
  return out;
};
const LEVEL = key("104ea319-6ee2-4701-bd47-8ddbf425bbe5", 2), CONNECTED = key("83da6326-97a6-4088-9453-a1923f573b29", 15);
const NAME = key("a45c254e-df1c-4efd-8020-67d146a850e0", 14), PLAIN = key("b725f130-47ef-101a-a5f1-02608c9eebac", 10);
const strings = (b) => b.toString("utf16le").split("\0").filter(Boolean);

/** What Windows knows about the devices from these sources. */
function nodesFrom(sources) {
  const nodes = [];
  for (const from of sources) {
    const size = [0];
    // 0x101: from this source, and there now.
    if (N.idSize(size, from, 0x101) || size[0] < 2) continue;
    const list = Buffer.alloc(size[0] * 2);
    if (N.ids(from, list, size[0], 0x101)) continue;
    for (const id of strings(list)) {
      const node = [0];
      if (N.locate(node, id, 0)) continue;
      const get = (what) => {
        const type = [0], n = [512], data = Buffer.alloc(512);
        return N.property(node[0], what, type, data, n, 0) ? null : data.subarray(0, n[0]);
      };
      const text = (v) => (v ? strings(v)[0] ?? null : null);
      const level = get(LEVEL), on = get(CONNECTED);
      nodes.push({ id, name: text(get(NAME)) ?? text(get(PLAIN)), level: level?.[0] ?? null, connected: on ? !!on[0] : null });
    }
  }
  return nodes;
}
const bluetooth = () => readBluetooth(nodesFrom(["BTHLE", "BTHENUM", "BTHLEDEVICE", "BTH"]));

function pads() {
  if (!N.pad) return [];
  return [0, 1, 2, 3].map((i) => {
    const b = Buffer.alloc(2);
    return N.pad(i, 0, b) ? null : readPad(i, b[0], b[1]);
  }).filter(Boolean);
}

const BAD = (h) => !h || BigInt(h) === 0xffffffffffffffffn || h === -1;
/** One read or write that gives up after a while. */
async function io(what, h, data, ms) {
  const done = N.event(0, true, false, 0);
  const over = Buffer.alloc(32);
  over.writeBigUInt64LE(BigInt(done), 24);
  const n = [0];
  try {
    N[what](h, data, data.length, 0, over);
    const late = await new Promise((ok, no) => N.wait.async(done, ms, (e, r) => (e ? no(e) : ok(r))));
    if (late) N.cancel(h, over);
    // Waits for the cancelling too, so Windows never writes into memory that is gone.
    return N.result(h, over, n, true) && !late ? n[0] : 0;
  } finally {
    N.close(done);
  }
}
async function logitech() {
  const guid = Buffer.alloc(16), size = [0];
  N.hidGuid(guid);
  if (N.pathSize(size, guid, null, 0) || size[0] < 2) return [];
  const list = Buffer.alloc(size[0] * 2);
  if (N.paths(guid, null, list, size[0], 0)) return [];
  const out = [];
  for (const path of strings(list)) {
    const pid = /vid(?:_|&\w{2})046d.*?pid(?:_|&)([0-9a-f]{4})/i.exec(path)?.[1].toLowerCase();
    if (!pid) continue;
    // Reading and writing, shared with everyone else, and never waiting without end.
    const h = N.file(path, 0xc0000000, 3, 0, 3, 0x40000000, 0);
    if (BAD(h)) continue;
    try {
      const data = [0], caps = Buffer.alloc(64);
      if (!N.parsed(h, data)) continue;
      const ok = N.caps(data[0], caps) === 0x110000;
      N.unparse(data[0]);
      // Only the channel made for these messages, never the one that carries keys or movement.
      if (!ok || caps.readUInt16LE(2) < 0xff00 || caps.readUInt16LE(4) !== 20 || caps.readUInt16LE(6) !== 20) continue;
      const send = async (m) => {
        if (!(await io("write", h, Buffer.from(m), 300))) return null;
        const until = Date.now() + 450;
        while (Date.now() < until) {
          const b = Buffer.alloc(20);
          if (!(await io("read", h, b, Math.max(1, until - Date.now())))) return null;
          if (b[0] !== 0x11 || b[1] !== m[1]) continue;
          if (b[2] === m[2] && b[3] === m[3]) return b;
          if ((b[2] === 0xff || b[2] === 0x8f) && b[3] === m[2] && b[4] === m[3]) return null;
        }
        return null;
      };
      // A receiver has up to six devices. Without one, the device answers for itself.
      for (const index of pid.startsWith("c5") ? [1, 2, 3, 4, 5, 6] : [255]) {
        const it = await askLogitech(send, index);
        if (it) out.push({ id: `logi-${pid}-${index}`, ...it });
      }
    } finally {
      N.close(h);
    }
  }
  return out;
}

/** The same thing can be found twice, such as a Logitech mouse on Bluetooth. */
function merge(own, bt, xbox) {
  const names = new Set(own.map((d) => d.name.toLowerCase()));
  const others = bt.filter((d) => !names.has(d.name.toLowerCase()));
  let known = others.filter((d) => /xbox/i.test(d.name)).length;
  return [...own, ...others, ...xbox.filter(() => known-- <= 0)];
}

let own = [], asked = 0;
async function read() {
  if (process.platform !== "win32" || N === null) return [];
  if (!N) try {
    open();
  } catch (e) {
    console.error("[batteries]", e.message);
    N = null;
    return [];
  }
  const quiet = (job) => {
    try {
      return job();
    } catch (e) {
      return console.error("[batteries]", e.message), [];
    }
  };
  if (Date.now() - asked > 4 * 60_000) {
    asked = Date.now();
    const now = await logitech().catch((e) => (console.error("[batteries]", e.message), []));
    // One that sleeps does not answer. Its last level is kept for some hours.
    own = [...now.map((d) => ({ ...d, seen: asked })), ...own.filter((d) => asked - d.seen < 6 * 3_600_000 && !now.some((n) => n.id === d.id))];
  }
  return merge(own, quiet(bluetooth), quiet(pads));
}

/** Which devices to warn about, and the ones already warned about. Charging it past 30% allows the next warning. */
function low(devices, warned) {
  const level = (d) => d.percent ?? d.rough;
  const now = devices.filter((d) => level(d) <= 15 && !d.charging && !warned.includes(d.id));
  return { now, warned: [...warned.filter((id) => !devices.some((d) => d.id === id && (level(d) > 30 || d.charging))), ...now.map((d) => d.id)] };
}
module.exports = { read, readBluetooth, readPad, askLogitech, fromVolts, merge, kindOf, low, forChecks: { nodesFrom, io, windows: () => N } };
