process.env.TZ = "Asia/Manila";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const C = require("../src/calendar.cjs");
const L = require("../src/logic.cjs");

const at = (d, h, m = 0, mo = 11) => new Date(2026, mo, d, h, m).getTime();
const file = (...events) => ["BEGIN:VCALENDAR", "VERSION:2.0", "X-WR-CALNAME:School", "BEGIN:VTIMEZONE", "TZID:Asia/Manila", "BEGIN:STANDARD", "TZOFFSETFROM:+0800", "TZOFFSETTO:+0800", "TZNAME:PST", "DTSTART:19700101T000000", "END:STANDARD", "END:VTIMEZONE", ...events.flatMap((e) => ["BEGIN:VEVENT", ...e, "END:VEVENT"]), "END:VCALENDAR"].join("\r\n");
const read = (...events) => C.read(file(...events), at(20, 0), at(31, 0)).events;

test("events of every kind land on the right moment", () => {
  const got = read(
    ["UID:a", "SUMMARY:Dentist\\, maybe", "DTSTART;TZID=Asia/Manila:20261228T093000", "DTEND;TZID=Asia/Manila:20261228T103000", "LOCATION:Makati"],
    ["UID:b", "SUMMARY:Call", "DTSTART:20261228T010000Z", "DTEND:20261228T013000Z", "X-GOOGLE-CONFERENCE:https://meet.google.com/abc-defg-hij"],
    ["UID:c", "SUMMARY:Holiday", "DTSTART;VALUE=DATE:20261230", "DTEND;VALUE=DATE:20261231"],
    ["UID:d", "SUMMARY:Far away zone", "DTSTART;TZID=America/New_York:20261227T200000", "DTEND;TZID=America/New_York:20261227T210000"],
    ["UID:e", "SUMMARY:Gone", "STATUS:CANCELLED", "DTSTART:20261228T010000Z", "DTEND:20261228T013000Z"],
    ["UID:f", "DTSTART:20250101T010000Z", "DTEND:20250101T013000Z"],
  );
  assert.deepEqual(got.map((e) => [e.title, e.start, e.allDay]), [["Call", at(28, 9), false], ["Far away zone", at(28, 9), false], ["Dentist, maybe", at(28, 9, 30), false], ["Holiday", at(30, 0), true]]);
  assert.equal(got[0].join, "https://meet.google.com/abc-defg-hij");
  assert.deepEqual([got[2].place, got[2].join, got[3].end], ["Makati", null, at(31, 0)]);
});

test("repeating events, with one skipped, one moved and one far moved", () => {
  const got = read(
    ["UID:r", "SUMMARY:Standup", "DTSTART;TZID=Asia/Manila:20200106T090000", "DTEND;TZID=Asia/Manila:20200106T091500", "RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR", "EXDATE;TZID=Asia/Manila:20261222T090000"],
    ["UID:r", "SUMMARY:Standup late", "RECURRENCE-ID;TZID=Asia/Manila:20261223T090000", "DTSTART;TZID=Asia/Manila:20261223T140000", "DTEND;TZID=Asia/Manila:20261223T141500"],
    ["UID:r", "SUMMARY:Standup from March", "RECURRENCE-ID;TZID=Asia/Manila:20270301T090000", "DTSTART;TZID=Asia/Manila:20261226T100000", "DTEND;TZID=Asia/Manila:20261226T101500"],
    ["UID:y", "SUMMARY:Birthday", "DTSTART;VALUE=DATE:19900129", "RRULE:FREQ=YEARLY"],
  );
  assert.deepEqual(got.map((e) => [e.title, new Date(e.start).getDate(), new Date(e.start).getHours()]), [["Standup", 21, 9], ["Standup late", 23, 14], ["Standup", 24, 9], ["Standup", 25, 9], ["Standup from March", 26, 10], ["Standup", 28, 9], ["Standup", 29, 9], ["Standup", 30, 9]]);
});

test("each event is reminded of once, before it starts", () => {
  const events = [{ id: "a", start: at(26, 10), end: at(26, 11) }, { id: "b", start: at(26, 12), end: at(26, 13) }, { id: "c", start: at(26, 0), end: at(27, 0), allDay: true }];
  assert.deepEqual(C.reminders(events, at(26, 9), 10, []), { now: [], at: at(26, 9, 50) });
  const r = C.reminders(events, at(26, 9, 52), 10, []);
  assert.deepEqual([r.now.map((e) => e.id), r.at], [["a"], at(26, 11, 50)]);
  assert.equal(C.reminders(events, at(26, 9, 53), 10, ["a"]).now.length, 0);
  assert.equal(C.reminders(events, at(26, 10, 1), 10, []).now.length, 0);
  assert.equal(C.reminders(events, at(26, 9, 55), 0, []).now.length, 0);
  assert.equal(C.next(events, at(26, 10, 30)).id, "b");
});

test("only a private calendar address is taken", () => {
  assert.equal(C.address("webcal://p1.icloud.com/x").url, "https://p1.icloud.com/x");
  assert.equal(C.address(" https://calendar.google.com/calendar/ical/me%40x.com/private-1/basic.ics ").url.endsWith("basic.ics"), true);
  assert.equal(C.address("https://calendar.google.com/calendar/u/0/r").problem, "page");
  for (const bad of ["hello", "file:///c:/x.ics", "http://x.com/a.ics"]) assert.equal(C.address(bad).problem, "link");
  assert.throws(() => C.read("<html>", 0, 1));
});

test("Pip minds the clock", () => {
  const data = { widgets: [], pomodoro: L.pomodoro.fresh(), todos: [{ id: "a", text: "A", done: null, when: "today" }] };
  const e = { id: "x", title: "Standup", start: at(26, 10), join: "https://meet.google.com/abc" };
  assert.match(L.buddy(data, at(26, 9, 20), {}, e).note, /40 min before Standup/);
  const soon = L.buddy(data, at(26, 9, 52), {}, e);
  assert.match(soon.say, /Standup starts in 8 min/);
  assert.deepEqual(soon.buttons[0], ["Join", "event:join", "x"]);
  assert.match(L.buddy(data, at(26, 9, 52), { event: "x" }, e).say, /Next up/);
  assert.match(L.buddy(data, at(26, 5), {}, e).note, /left today/);
});
