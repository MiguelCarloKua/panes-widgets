const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { test } = require("node:test");
const { make } = require("../src/update.cjs");

function setup() {
  const u = new EventEmitter();
  const t = { u, checks: 0, installs: [], told: [], now: 1e12, auto: true, answer: async () => null };
  u.checkForUpdates = () => (t.checks++, t.answer());
  u.quitAndInstall = (...a) => t.installs.push(a);
  t.it = make(u, { auto: () => t.auto, tell: (s) => t.told.push(s), now: () => t.now });
  return t;
}

test("a new version is fetched once and installed only when it is ready", async () => {
  const t = setup();
  t.it.install();
  await t.it.check();
  t.u.emit("update-available", { version: "2.0.0" });
  t.u.emit("download-progress", { percent: 40.2 });
  t.u.emit("download-progress", { percent: 40.9 });
  await t.it.check();
  assert.equal(t.checks, 1);
  assert.deepEqual(t.told, [{ state: "checking" }, { state: "getting", version: "2.0.0", percent: 0 }, { state: "getting", version: "2.0.0", percent: 40 }]);
  assert.equal(t.installs.length, 0);
  t.u.emit("update-downloaded", { version: "2.0.0" });
  t.u.emit("error", new Error("late"));
  assert.deepEqual(t.it.is, { state: "ready", version: "2.0.0" });
  t.it.install();
  assert.deepEqual(t.installs, [[true, true]]);
});

test("it looks every six hours, only when switched on, and tries again after a problem", async (c) => {
  c.mock.method(console, "error", () => {});
  const t = setup();
  t.auto = false;
  await t.it.tick();
  assert.equal(t.checks, 0);
  t.auto = true;
  t.answer = async () => {
    t.u.emit("error", new Error("offline"));
    throw new Error("offline");
  };
  await t.it.tick();
  await t.it.tick();
  assert.deepEqual([t.checks, t.it.is.state], [1, "problem"]);
  t.now += 6 * 3_600_000;
  await t.it.tick();
  assert.equal(t.checks, 2);
});
