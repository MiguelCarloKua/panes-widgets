// Everything the person has set or written, in one file on this computer.
const fs = require("node:fs");
const path = require("node:path");
const { pomodoro, style, showList, font } = require("./logic.cjs");
const { choice } = require("./news.cjs");

const START = () => ({
  widgets: [],
  todos: [],
  /** Wireless things seen before: id -> { name, kind }. */
  devices: {},
  /** Calendars: { id, name, colour, secret }. The secret is the address, encrypted by Windows for this person. */
  calendars: [],
  /** Events that were reminded of. */
  told: [],
  pomodoro: pomodoro.fresh(),
  settings: { style: style(), font: null, behind: "auto", news: choice(), eventLead: 10, notify: true, lowBattery: true, units: "c", hours: "auto", sound: true, startup: false, snap: true, updates: true, city: null },
});

function open(folder) {
  const file = path.join(folder, "panes.json");
  let data = START();
  const read = (f) => {
    const got = JSON.parse(fs.readFileSync(f, "utf8"));
    if (!got || !Array.isArray(got.widgets) || !Array.isArray(got.todos)) throw new Error("shape");
    const { look, glass, ...settings } = got.settings ?? {};
    // Before 0.3 there were two switches instead of a style.
    settings.style = style(settings.style ?? { surface: glass === "frosted" ? "frosted" : "liquid", ink: { light: "dark", dark: "light" }[look] });
    settings.font = font(settings.font);
    settings.news = choice(settings.news);
    const widgets = got.widgets.map((w) => ({ ...w, ...(w.style && { style: style(w.style) }), ...(w.show && { show: showList(w.show) }) }));
    return { ...START(), ...got, widgets, settings: { ...START().settings, ...settings }, pomodoro: { ...START().pomodoro, ...got.pomodoro } };
  };
  let isNew = false;
  try {
    data = read(file);
  } catch {
    try {
      // The last good copy, for when the computer went off in the middle of saving.
      data = read(`${file}.old`);
    } catch {
      isNew = !fs.existsSync(file);
      // Never throw away a file that could not be read. The person may want what is in it.
      if (!isNew) fs.copyFileSync(file, `${file}.unreadable`);
    }
  }
  let due = null;
  const write = () => {
    clearTimeout(due);
    due = null;
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(`${file}.new`, JSON.stringify(data));
    if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.old`);
    fs.renameSync(`${file}.new`, file);
  };
  return {
    isNew,
    get data() {
      return data;
    },
    set(change) {
      data = { ...data, ...change };
      due ??= setTimeout(() => {
        try {
          write();
        } catch (e) {
          console.error("[save]", e.message);
        }
      }, 300);
    },
    flush: () => due && write(),
  };
}
module.exports = { open };
