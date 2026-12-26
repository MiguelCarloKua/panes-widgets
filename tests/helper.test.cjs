const assert = require("node:assert/strict");
const { test } = require("node:test");
const L = require("../src/logic.cjs");
const { readCoreTemp, readLibre, readGpu } = require("../src/sensors.cjs");

// A Saturday, 26 December 2026, 14:00
const NOW = new Date(2026, 11, 26, 14).getTime();
const at = (d, h, m = 0) => new Date(2026, 11, d, h, m).getTime();

test("times are taken out of what someone types", () => {
  const say = (t) => {
    const r = L.readTime(t, NOW);
    return [r.text, r.at, r.every];
  };
  assert.deepEqual(say("call Ana tomorrow at 3pm"), ["Call Ana", at(27, 15), null]);
  assert.deepEqual(say("Remind me to drink water every hour"), ["Drink water", NOW + 3_600_000, "hour"]);
  assert.deepEqual(say("Check the oven in 20 minutes"), ["Check the oven", NOW + 20 * 60_000, null]);
  assert.deepEqual(say("Dinner at 7"), ["Dinner", at(26, 19), null]);
  assert.deepEqual(say("Standup every weekday at 9:30"), ["Standup", at(28, 9, 30), "weekday"]);
  assert.deepEqual(say("Gym on Monday at 6am"), ["Gym", at(28, 6), null]);
  assert.deepEqual(say("Laundry every sunday 10am"), ["Laundry", at(27, 10), "week"]);
  assert.deepEqual(say("Pay rent today"), ["Pay rent", null, null]);
  assert.deepEqual(say("Movie tonight"), ["Movie", at(26, 20), null]);
  assert.deepEqual(say("Meet at 1:15 pm"), ["Meet", at(27, 13, 15), null]);
  for (const t of ["Buy 5 eggs", "Read chapter 10", "Look at 3 flats", "Email Sunday school", "Call 911 office", "Todayish plan"]) assert.deepEqual(say(t), [t, null, null]);
  assert.equal(L.readTime("tomorrow", NOW).text, "tomorrow");
});

test("reminders ring once, and ones that repeat come back", () => {
  const list = [{ id: "a", text: "A", done: null, at: NOW - 1000 }, { id: "b", text: "B", done: 5, at: NOW - 5 * 3_600_000, every: "hour" }, { id: "c", text: "C", done: 5, at: NOW - 1 }, { id: "d", text: "D", done: null, at: NOW + 9 }];
  const r = L.due(list, NOW);
  assert.deepEqual(r.rings.map((t) => t.id), ["a", "b"]);
  assert.deepEqual([r.list[0].at, r.list[1].done], [null, null]);
  assert.equal(r.list[1].at, NOW + 3_600_000);
  assert.equal(L.due(r.list, NOW).rings.length, 0);
  assert.equal(L.again(at(25, 9), "weekday", NOW), at(28, 9));
  assert.equal(L.todos.remind(list, "a", 5, "never")[0].every, null);
});

test("Pip sorts what is new, then offers what is next", () => {
  const data = { widgets: [], pomodoro: L.pomodoro.fresh(), todos: [{ id: "a", text: "A", done: null }] };
  let b = L.buddy(data, NOW);
  assert.match(b.say, /for today\?/);
  data.todos = L.todos.sort(data.todos, "a", "today");
  assert.match(L.buddy(data, NOW).say, /^Next up: A/);
  data.todos = L.todos.toggle(data.todos, "a", NOW);
  b = L.buddy(data, NOW);
  assert.equal(b.mood, "cheer");
  data.widgets = [...Array(5).fill({ type: "clock" }), ...["cpu", "gpu", "disk"].map((k) => ({ type: "computer", show: [k] }))];
  assert.match(L.buddy(data, NOW).say, /5 clock widgets/);
  assert.doesNotMatch(L.buddy(data, NOW, { twice: true }).say, /clock/);
  assert.deepEqual(L.split("Milk, call mum\n- pay rent; "), ["Milk", "call mum", "pay rent"]);
});

test("to-dos show today first and later last", () => {
  const list = [{ id: "l", when: "later" }, { id: "n" }, { id: "d", done: 1 }, { id: "t", when: "today" }];
  assert.equal(L.todos.shown(list).map((t) => t.id).join(""), "tnld");
  assert.equal(L.todos.move(list, "n", "l").find((t) => t.id === "n").when, "later");
});

test("tidying leaves no gaps, overlaps or strays", () => {
  const area = { x: 0, y: 0, width: 1920, height: 1040 };
  const all = [[170, 170], [356, 356], [170, 170], [356, 170], [170, 356], [170, 170], [240, 200]].map(([width, height], i) => ({ id: i, x: 40 * i, y: 77 * i, width, height }));
  const out = L.tidy(all, area);
  assert.equal(out.length, all.length);
  for (const a of out) {
    assert.ok(a.x >= 0 && a.y >= 16 && a.x + a.width <= 1904 && a.y + a.height <= 1024);
    for (const b of out) assert.ok(a === b || a.x >= b.x + b.width + 16 || b.x >= a.x + a.width + 16 || a.y >= b.y + b.height + 16 || b.y >= a.y + a.height + 16);
  }
});

test("only proper looks are kept", () => {
  assert.deepEqual(L.style({ surface: "x", ink: "dark", paint: { from: "#112233", to: "url(x)", angle: 999 }, accent: "red" }), { surface: "liquid", ink: "dark", paint: { from: "#112233", to: null, angle: 360 }, accent: null });
  assert.deepEqual(L.style(null), L.STYLE);
});

test("temperatures are read as other programs give them", () => {
  const b = Buffer.alloc(2688);
  b.writeUInt32LE(100, 1024);
  b.writeUInt32LE(2, 1536);
  b.writeUInt32LE(1, 1540);
  b.writeFloatLE(51, 1544);
  b.writeFloatLE(63, 1548);
  assert.equal(readCoreTemp(b), 63);
  b[2685] = 1;
  assert.equal(readCoreTemp(b), 49);
  assert.equal(readCoreTemp(Buffer.alloc(2688)), null);
  const tree = { Children: [{ Children: [{ Text: "Core #1", SensorId: "/intelcpu/0/temperature/1", Type: "Temperature", Value: "71,0 °C" }, { Text: "CPU Package", SensorId: "/intelcpu/0/temperature/0", Type: "Temperature", RawValue: 66.5, Value: "66.5 °C" }, { Text: "GPU Core", SensorId: "/gpu-nvidia/0/temperature/0", Type: "Temperature", Value: "122.0 °F" }] }] };
  assert.deepEqual(readLibre(tree), { cpu: 66.5, gpu: 50 });
  assert.equal(readGpu([["pid_1_luid_0x0_0x1_phys_0_eng_0_engtype_3D", 20], ["pid_2_luid_0x0_0x1_phys_0_eng_0_engtype_3D", 5], ["pid_1_luid_0x0_0x1_phys_0_eng_3_engtype_Copy", 9]]), 25);
});
