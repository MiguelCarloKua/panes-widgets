// How busy and how warm the computer is. Numbers that Windows does not give are left out, never guessed.
const fs = require("node:fs");
const os = require("node:os");

// ---------- reading what others give, kept apart from Windows so it can be tested
/** Core Temp shares its numbers in memory. The warmest core is what matters. */
function readCoreTemp(b) {
  const n = Math.min(256, b.readUInt32LE(1536) * Math.max(1, b.readUInt32LE(1540)));
  const max = b.readUInt32LE(1024);
  let hot = -Infinity;
  for (let i = 0; i < n; i++) {
    let t = b.readFloatLE(1544 + i * 4);
    if (b[2684]) t = b[2685] ? t / 1.8 : (t - 32) / 1.8;
    if (b[2685]) t = max - t;
    hot = Math.max(hot, t);
  }
  return hot > 0 && hot < 130 ? hot : null;
}
/** LibreHardwareMonitor's own page, when its web server is switched on. */
function readLibre(root) {
  const cpu = [], gpu = [];
  const walk = (n) => {
    const at = String(n?.SensorId ?? "");
    if (n?.Type === "Temperature" || /\/temperature\//.test(at)) {
      const t = Number.isFinite(n.RawValue) ? n.RawValue : parseFloat(String(n.Value).replace(",", "."));
      const c = /°F/.test(n.Value) && !Number.isFinite(n.RawValue) ? (t - 32) / 1.8 : t;
      if (c > 0 && c < 130) {
        if (/cpu/i.test(at)) cpu.push([/package|tctl|tdie/i.test(n.Text) ? 1 : 0, c]);
        else if (/gpu/i.test(at)) gpu.push([/core/i.test(n.Text) ? 1 : 0, c]);
      }
    }
    for (const c of n?.Children ?? []) walk(c);
  };
  walk(root);
  const best = (l) => l.sort((a, b) => b[0] - a[0] || b[1] - a[1])[0]?.[1] ?? null;
  return { cpu: best(cpu), gpu: best(gpu) };
}
/** Windows counts each program and each part of the graphics card. The busiest part is what Task Manager shows. */
function readGpu(items) {
  const parts = {};
  for (const [name, v] of items) {
    const part = /luid_\w+?_phys_\d+_eng_\d+/i.exec(name)?.[0];
    if (part) parts[part] = (parts[part] ?? 0) + v;
  }
  const all = Object.values(parts);
  return all.length ? Math.min(100, Math.max(...all)) : null;
}

// ---------- Windows
let N;
function open() {
  const koffi = require("koffi");
  const pdh = koffi.load("pdh.dll"), gdi = koffi.load("gdi32.dll"), k = koffi.load("kernel32.dll");
  const p = "uintptr_t", out = (t) => koffi.out(koffi.pointer(t));
  const q = [0];
  const openQuery = pdh.func("__stdcall", "PdhOpenQueryW", "uint32", [p, p, out(p)]);
  const add = pdh.func("__stdcall", "PdhAddEnglishCounterW", "uint32", [p, "str16", p, out(p)]);
  const collect = pdh.func("__stdcall", "PdhCollectQueryData", "uint32", [p]);
  const array = pdh.func("__stdcall", "PdhGetFormattedCounterArrayW", "uint32", [p, "uint32", koffi.inout(koffi.pointer("uint32")), out("uint32"), "void *"]);
  if (openQuery(0, 0, q)) throw new Error("no counters");
  const counter = (path) => {
    const c = [0];
    return add(q[0], path, 0, c) ? null : c[0];
  };
  const DOUBLE = 0x200;
  const list = (c) => {
    if (!c) return [];
    const size = [0], n = [0];
    array(c, DOUBLE, size, n, null);
    if (!size[0]) return [];
    const b = Buffer.alloc(size[0] + 1024);
    size[0] = b.length;
    if (array(c, DOUBLE, size, n, b)) return [];
    const base = BigInt(koffi.address(b));
    const got = [];
    for (let i = 0; i < n[0]; i++) {
      const at = Number(b.readBigUInt64LE(i * 24) - base);
      if (at < 0 || at >= b.length || b.readUInt32LE(i * 24 + 8) > 1) continue;
      let end = at;
      while (end + 1 < b.length && b.readUInt16LE(end)) end += 2;
      got.push([b.toString("utf16le", at, end), b.readDoubleLE(i * 24 + 16)]);
    }
    return got;
  };
  N = {
    collect: () => new Promise((done) => collect.async(q[0], done)),
    list,
    gpu: counter("\\GPU Engine(*)\\Utilization Percentage"),
    down: counter("\\Network Interface(*)\\Bytes Received/sec"),
    up: counter("\\Network Interface(*)\\Bytes Sent/sec"),
    zone: counter("\\Thermal Zone Information(*)\\High Precision Temperature"),
    // What Task Manager asks the graphics driver. Works for every brand that reports it.
    adapters: gdi.func("__stdcall", "D3DKMTEnumAdapters2", "int32", ["void *"]),
    query: gdi.func("__stdcall", "D3DKMTQueryAdapterInfo", "int32", ["void *"]),
    shut: gdi.func("__stdcall", "D3DKMTCloseAdapter", "int32", ["void *"]),
    power: k.func("__stdcall", "GetSystemPowerStatus", "bool", ["void *"]),
    map: k.func("__stdcall", "OpenFileMappingW", p, ["uint32", "bool", "str16"]),
    view: k.func("__stdcall", "MapViewOfFile", "void *", [p, "uint32", "uint32", "uint32", "size_t"]),
    unview: k.func("__stdcall", "UnmapViewOfFile", "bool", ["void *"]),
    close: k.func("__stdcall", "CloseHandle", "bool", [p]),
    address: (b) => BigInt(koffi.address(b)),
    bytes: (v, n) => Buffer.from(koffi.decode(v, koffi.array("uint8", n, "Typed"))),
  };
}

/** The warmest graphics card and its name. */
function graphics() {
  const many = Buffer.alloc(16), list = Buffer.alloc(20 * 16);
  many.writeUInt32LE(16, 0);
  many.writeBigUInt64LE(N.address(list), 8);
  if (N.adapters(many)) return null;
  let best = null;
  for (let i = 0; i < Math.min(16, many.readUInt32LE(0)); i++) {
    const handle = list.readUInt32LE(i * 20);
    const ask = (type, size) => {
      const data = Buffer.alloc(size), q = Buffer.alloc(24);
      q.writeUInt32LE(handle, 0);
      q.writeUInt32LE(type, 4);
      q.writeBigUInt64LE(N.address(data), 8);
      q.writeUInt32LE(size, 16);
      return N.query(q) ? null : data;
    };
    const perf = ask(62, 64), temp = perf ? perf.readUInt32LE(56) / 10 : 0;
    if (temp > 0 && temp < 130 && temp > (best?.temp ?? 0)) best = { temp, name: ask(8, 2080)?.toString("utf16le", 0, 520).split("\0")[0] || null };
    const h = Buffer.alloc(4);
    h.writeUInt32LE(handle, 0);
    N.shut(h);
  }
  return best;
}
function coreTemp() {
  const m = N.map(4, false, "CoreTempMappingObject") || N.map(4, false, "CoreTempMappingObjectEx");
  if (!m) return null;
  const v = N.view(m, 4, 0, 0, 0);
  try {
    return v ? readCoreTemp(N.bytes(v, 2688)) : null;
  } finally {
    if (v) N.unview(v);
    N.close(m);
  }
}
let skip = 0;
async function libre() {
  if (Date.now() < skip) return null;
  try {
    return readLibre(await (await fetch("http://127.0.0.1:8085/data.json", { signal: AbortSignal.timeout(900), redirect: "error" })).json());
  } catch {
    skip = Date.now() + 30_000;
    return null;
  }
}

const busy = () => os.cpus().reduce(([idle, all], { times: t }) => [idle + t.idle, all + t.idle + t.user + t.nice + t.sys + t.irq], [0, 0]);
let was = busy();
const quiet = (job) => {
  try {
    return job();
  } catch (e) {
    console.error("[sensors]", e.message);
    return null;
  }
};

/** Percent, degrees Celsius and bytes. null is for what this computer does not tell. */
async function read() {
  const now = busy();
  const cpu = now[1] > was[1] ? 100 - (100 * (now[0] - was[0])) / (now[1] - was[1]) : 0;
  was = now;
  const disk = quiet(() => {
    const s = fs.statfsSync(process.platform === "win32" ? `${process.env.SystemDrive ?? "C:"}\\` : "/");
    return { free: s.bavail * s.bsize, total: s.blocks * s.bsize };
  });
  const out = { at: Date.now(), cpu, cpuName: os.cpus()[0]?.model.trim() ?? "", cpuTemp: null, cpuFrom: null, gpu: null, gpuTemp: null, gpuName: null, used: os.totalmem() - os.freemem(), memory: os.totalmem(), disk, down: null, up: null, battery: null };
  if (process.platform !== "win32") return out;
  if (N === undefined) quiet(() => open());
  if (!N) return ((N = null), out);
  await N.collect();
  quiet(() => {
    out.gpu = readGpu(N.list(N.gpu));
    const sum = (c) => N.list(c).reduce((n, [, v]) => n + v, 0);
    [out.down, out.up] = [sum(N.down), sum(N.up)];
  });
  quiet(() => {
    const card = graphics();
    if (card) [out.gpuTemp, out.gpuName] = [card.temp, card.name];
  });
  quiet(() => {
    const b = Buffer.alloc(12);
    if (N.power(b) && !(b[1] & 128) && b[2] <= 100) out.battery = { percent: b[2], charging: b[0] === 1 };
  });
  const lib = await libre();
  out.gpuTemp ??= lib?.gpu ?? null;
  const from = (v, name) => out.cpuTemp === null && v !== null && v !== undefined && ([out.cpuTemp, out.cpuFrom] = [v, name]);
  from(lib?.cpu, "LibreHardwareMonitor");
  from(quiet(coreTemp), "Core Temp");
  // A sensor on the board, near the processor on most laptops. Some computers have it stuck on one number.
  const zones = quiet(() => N.list(N.zone).map(([, v]) => v / 10 - 273.15).filter((t) => t > 15 && t < 125)) ?? [];
  out.zone = zones.length ? Math.max(...zones) : null;
  return out;
}
module.exports = { read, readCoreTemp, readLibre, readGpu };
