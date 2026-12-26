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
