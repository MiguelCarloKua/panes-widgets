const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { open } = require("../src/store.cjs");

test("work is kept, and a damaged file falls back to the last good one", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "panes-"));
  const file = path.join(dir, "panes.json");
  let s = open(dir);
  assert.equal(s.isNew, true);
  s.set({ todos: [{ id: "a", text: "A", done: null }] });
  s.flush();
  s.set({ todos: [] });
  s.flush();
  fs.writeFileSync(file, "{ half");
  s = open(dir);
  assert.equal(s.data.todos.length, 1);
  assert.equal(s.isNew, false);
  fs.writeFileSync(file, "junk");
  fs.writeFileSync(`${file}.old`, "junk");
  s = open(dir);
  assert.deepEqual([s.data.todos.length, s.isNew, fs.readFileSync(`${file}.unreadable`, "utf8")], [0, false, "junk"]);
  fs.rmSync(dir, { recursive: true });
});

test("settings from before 0.3 become a style", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "panes-"));
  fs.writeFileSync(path.join(dir, "panes.json"), JSON.stringify({ widgets: [{ id: "a" }], todos: [], settings: { look: "light", glass: "frosted", units: "f" } }));
  const { settings } = open(dir).data;
  assert.deepEqual([settings.style.surface, settings.style.ink, settings.units, settings.notify, "glass" in settings], ["frosted", "dark", "f", true, false]);
  fs.rmSync(dir, { recursive: true });
});
