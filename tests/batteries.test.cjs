const assert = require("node:assert/strict");
const { test } = require("node:test");
const B = require("../src/batteries.cjs");
const { toggleShow, showList } = require("../src/logic.cjs");

/** A pretend Logitech device: { feature number: { function: answer } }. */
const fake = (features, index = 1) => {
  const ids = Object.keys(features).map(Number);
  return async (m) => {
    if (m[1] !== index) return null;
    assert.deepEqual([m[0], m.length, m[3] & 15], [0x11, 20, 0x0b]);
    const r = Buffer.alloc(20);
    m.copy(r, 0, 0, 4);
    if (m[2] === 0) r[4] = ids.indexOf(m.readUInt16BE(4)) + 1;
    else {
      const a = features[ids[m[2] - 1]][m[3] >> 4];
      r.set(typeof a === "function" ? a(m) : a, 4);
    }
    return r;
  };
};
const name = (text, type) => ({ 0: [text.length], 1: (m) => [...Buffer.from(text.slice(m[4], m[4] + 16))], 2: [type] });

test("Logitech devices tell their battery in each of the three ways", async () => {
  assert.deepEqual(await B.askLogitech(fake({ 0x0005: name("PRO X SUPERLIGHT 2 Wireless Mouse", 3), 0x1004: { 1: [73, 4, 0, 0] } }), 1), { percent: 73, charging: false, word: null, name: "PRO X SUPERLIGHT 2 Wireless Mouse", kind: "mouse" });
  assert.deepEqual(await B.askLogitech(fake({ 0x1000: { 0: [40, 30, 1] }, 0x0005: name("K800", 0) }), 1), { percent: 40, charging: true, word: null, name: "K800", kind: "keyboard" });
  assert.equal((await B.askLogitech(fake({ 0x1001: { 0: [0x0f, 0x13, 0x80] } }), 1)).percent, 60);
  assert.equal(await B.askLogitech(fake({ 0x1004: { 1: [73, 4, 0, 0] } }), 2), null, "nobody there");
  assert.equal(await B.askLogitech(fake({ 0x0005: name("Receiver", 7) }), 1), null, "no battery");
  assert.deepEqual([B.fromVolts(5000), B.fromVolts(3100), B.fromVolts(3989)], [100, 0, 80]);
});

test("Bluetooth entries of one device become one battery", () => {
  const nodes = [
    { id: "BTHENUM\\DEV_AABBCCDDEEFF\\7&1", name: "WH-1000XM4", level: null, connected: true },
    { id: "BTHENUM\\{0000111E-0000-1000-8000-00805F9B34FB}_VID&0002054C_PID&0D58\\7&1&0&AABBCCDDEEFF_C00000000", name: "WH-1000XM4 Hands-Free AG", level: 80, connected: null },
    { id: "BTHLE\\DEV_112233445566\\8&2", name: "MX Keys", level: 55, connected: true },
    { id: "BTHLE\\DEV_010203040506\\8&3", name: "Old mouse", level: 20, connected: false },
    { id: "BTH\\MS_BTHBRB\\1", name: "Adapter", level: null, connected: null },
  ];
  assert.deepEqual(B.readBluetooth(nodes).map((d) => [d.id, d.name, d.kind, d.percent]), [["bt-AABBCCDDEEFF", "WH-1000XM4", "headset", 80], ["bt-112233445566", "MX Keys", "keyboard", 55]]);
});

test("controllers say a word, wired ones nothing, and nobody is listed twice", () => {
  assert.equal(B.readPad(0, 1, 3), null);
  assert.deepEqual([B.readPad(1, 3, 1).name, B.readPad(1, 3, 1).word, B.readPad(1, 3, 1).percent], ["Controller 2", "Low", null]);
  const pad = B.readPad(0, 3, 2);
  assert.equal(B.merge([{ name: "MX Keys" }], [{ name: "mx keys" }, { name: "Xbox Wireless Controller" }], [pad]).length, 2);
  assert.equal(B.merge([], [], [pad]).length, 1);
});

test("a low battery is warned about once, until it has been charged", () => {
  let r = B.low([{ id: "a", percent: 12 }, { id: "b", percent: 50 }, { id: "c", percent: 5, charging: true }], []);
  assert.deepEqual([r.now.map((d) => d.id), r.warned], [["a"], ["a"]]);
  assert.equal(B.low([{ id: "a", percent: 9 }], r.warned).now.length, 0);
  r = B.low([{ id: "a", percent: 90 }], r.warned);
  assert.deepEqual(r.warned, []);
});

test("a widget shows everything, or only what was chosen", () => {
  assert.deepEqual(toggleShow(null, "cpu"), ["cpu"]);
  assert.deepEqual(toggleShow(["cpu"], "dev:bt-1"), ["cpu", "dev:bt-1"]);
  assert.equal(toggleShow(["cpu"], "cpu"), null);
  assert.deepEqual(showList(["cpu", "<b>", 3, "cpu", "dev:logi-c539-1"]), ["cpu", "dev:logi-c539-1"]);
  assert.equal(showList([]), null);
});
