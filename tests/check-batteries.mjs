// No wireless device is plugged into this computer, so the calls to Windows are tried on what is there.
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import batteries from "../src/batteries.cjs";

const need = (what, ok) => {
  console.log(ok ? "ok " : "BAD", what);
  if (!ok) process.exitCode = 1;
};
let trouble = 0;
const say = console.error;
console.error = (...a) => (trouble++, say(...a));
const got = await batteries.read();
need(`asked for batteries without trouble: ${JSON.stringify(got)}`, Array.isArray(got) && !trouble);
const { nodesFrom, io, windows } = batteries.forChecks;
const nodes = nodesFrom(["ROOT", "ACPI", "USB", "HID"]);
need(`names of ${nodes.length} devices: ${nodes.slice(0, 3).map((n) => n.name).join(", ")}`, nodes.length > 3 && nodes.filter((n) => n.name).length > nodes.length / 2 && nodes.every((n) => n.level === null));
// Reading that finishes, and reading from something that never answers.
const W = windows(), file = join(mkdtempSync(join(tmpdir(), "panes-")), "a.txt");
writeFileSync(file, "0123456789");
const h = W.file(file, 0x80000000, 3, 0, 3, 0x40000000, 0), data = Buffer.alloc(10);
need("reads with a time limit", (await io("read", h, data, 1000)) === 10 && data.toString() === "0123456789");
W.close(h);
const koffi = (await import("koffi")).default, k = koffi.load("kernel32.dll");
const pipe = k.func("__stdcall", "CreateNamedPipeW", "uintptr_t", ["str16", "uint32", "uint32", "uint32", "uint32", "uint32", "uint32", "uintptr_t"]);
const name = `\\\\.\\pipe\\panes-${process.pid}`, server = pipe(name, 0x40000003, 0, 1, 64, 64, 0, 0), silent = W.file(name, 0xc0000000, 3, 0, 3, 0x40000000, 0);
const from = Date.now(), none = await io("read", silent, Buffer.alloc(20), 400);
need(`gives up on one that is silent after ${Date.now() - from} ms`, none === 0 && Date.now() - from < 900);
W.close(silent);
W.close(server);
