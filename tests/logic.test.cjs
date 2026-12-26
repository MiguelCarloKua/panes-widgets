const assert = require("node:assert/strict");
const { test } = require("node:test");
const L = require("../src/logic.cjs");
const M = L.MIN;

test("a timer keeps the right time through pause, start and more time", () => {
  let t = L.timer.start(L.timer.fresh(10 * M), 0);
  assert.equal(L.timer.left(t, 4 * M), 6 * M);
  t = L.timer.pause(t, 4 * M);
  assert.equal(L.timer.left(t, 99 * M), 6 * M);
  t = L.timer.add(L.timer.start(t, 100 * M), M);
  assert.equal(t.endsAt, 107 * M);
  assert.deepEqual(L.timer.reset(L.timer.fresh(5 * M)), L.timer.fresh(5 * M));
  assert.equal(L.timer.start({ length: M, endsAt: null, left: 0 }, 0).endsAt, M, "a finished one starts over");
  assert.equal(L.timer.set(t, 1e12).length, 24 * 60 * M);
});

test("four rounds of focus lead to a long break, and only finished ones count", () => {
  let p = L.pomodoro.fresh();
  const seen = [];
  for (let i = 0; i < 8; i++) (seen.push(`${p.mode}${p.round}`), (p = L.pomodoro.next(p, 0, "d", true)));
  assert.deepEqual(seen, ["focus1", "short1", "focus2", "short2", "focus3", "short3", "focus4", "long4"]);
  assert.deepEqual([p.mode, p.round, p.log.d], ["focus", 1, { count: 4, minutes: 100 }]);
  assert.deepEqual(L.pomodoro.next(p, 0, "d", false).log.d.count, 4, "skipping does not count");
  assert.equal(p.endsAt, null, "waits to be started");
});
test("the next part starts by itself only when asked to", () => {
  const p = L.pomodoro.plan(L.pomodoro.fresh(), { auto: true });
  assert.equal(L.pomodoro.next(p, 1000, "d", true).endsAt, 1000 + 5 * M);
  assert.equal(L.pomodoro.next(p, 1000, "d", false).endsAt, null);
});
test("changing the plan leaves a part under way alone", () => {
  const on = L.timer.start(L.pomodoro.fresh(), 0);
  assert.equal(L.pomodoro.plan(on, { focus: 50 }).endsAt, 25 * M);
  assert.equal(L.pomodoro.plan(L.pomodoro.fresh(), { focus: 50 }).left, 50 * M);
  assert.deepEqual(L.pomodoro.plan(L.pomodoro.fresh(), { focus: 9999, short: "x", every: 0 }).plan, { ...L.PLAN, focus: 180, every: 2 });
});

test("to-dos are added above done ones, moved, and removed when emptied", () => {
  let l = [{ id: "a", text: "A", done: null }, { id: "z", text: "Z", done: 5 }];
  l = L.todos.add(l, "  B ", "b");
  assert.deepEqual(l.map((t) => t.id), ["a", "b", "z"]);
  assert.equal(L.todos.add(l, "   ", "c"), l);
  assert.deepEqual(L.todos.move(l, "b", "a").map((t) => t.id), ["b", "a", "z"]);
  assert.equal(L.todos.move(l, "b", "nobody"), l);
  assert.deepEqual(L.todos.edit(l, "a", " ").map((t) => t.id), ["b", "z"]);
  assert.deepEqual(L.todos.clear(l).map((t) => t.id), ["a", "b"]);
});

const area = { x: 0, y: 0, width: 1920, height: 1040 };
const box = (x, y, width = 170, height = 170) => ({ x, y, width, height });
test("a panel settles beside its neighbour and at the screen edge", () => {
  assert.deepEqual(L.snap(box(192, 106), [box(6, 100)], area), box(192, 100));
  assert.deepEqual(L.snap(box(1744, 20), [], area), box(1734, 16));
  assert.deepEqual(L.snap(box(600, 500), [box(6, 100)], area), box(600, 500), "nothing near, nothing moves");
});
test("dragging keeps even spaces", () => {
  // Between two that are far apart, it goes to the middle. After two with a wide space, it keeps that space.
  assert.equal(L.snap(box(505, 300), [box(100, 300), box(900, 300)], area).x, 500);
  assert.equal(L.snap(box(745, 300), [box(100, 300), box(320 + 100, 300)], area).x, 740);
  assert.deepEqual(L.settle(box(112, 350), [box(100, 300)], area), box(100, 486), "never left on top of another");
  const tight = L.settle(box(300, 310), [box(100, 300), box(472, 300)], area);
  assert.deepEqual(tight, box(286, 300));
  assert.deepEqual(L.snapEdges(box(100, 300, 265, 170), "e", [box(388, 300)], area), box(100, 300, 272, 170));
  assert.deepEqual(L.snapEdges(box(100, 300, 265, 170), "s", [box(388, 100, 170, 375)], area), box(100, 300, 265, 175));
});
test("new panels do not land on others", () => {
  const put = [];
  for (let i = 0; i < 12; i++) put.push({ ...L.findSpot([356, 170], put, area), width: 356, height: 170 });
  for (const a of put) for (const b of put) if (a !== b) assert.ok(a.x >= b.x + b.width || b.x >= a.x + a.width || a.y >= b.y + b.height || b.y >= a.y + a.height);
});
test("a panel on a screen that was unplugged comes back", () => {
  const b = L.keepOnScreen(box(2500, 300), [area]);
  assert.ok(b.x + b.width <= 1920);
  assert.deepEqual(L.keepOnScreen(box(-1000, 50), [area, { x: -1920, y: 0, width: 1920, height: 1080 }]), box(-1000, 50));
});

test("the wallpaper is placed as Windows places it", () => {
  const s = { width: 1920, height: 1080, scale: 1 }, i = { width: 4000, height: 3000 };
  assert.deepEqual(L.placeWallpaper("10", false, i, s), { x: 0, y: -180, width: 1920, height: 1440, repeat: false });
  assert.deepEqual(L.placeWallpaper("6", false, i, s), { x: 240, y: 0, width: 1440, height: 1080, repeat: false });
  assert.deepEqual(L.placeWallpaper("0", false, { width: 800, height: 600 }, { ...s, scale: 2 }), { x: 760, y: 390, width: 400, height: 300, repeat: false });
  assert.equal(L.placeWallpaper("0", true, i, s).repeat, true);
});

test("every weather code has a picture", () => {
  assert.deepEqual([0, 2, 3, 45, 53, 65, 73, 81, 86, 96].map(L.sky), ["clear", "partly", "cloudy", "fog", "drizzle", "rain", "snow", "rain", "snow", "storm"]);
});
