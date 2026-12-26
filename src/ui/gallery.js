import { h, ICON, sky, setText } from "./draw.js";
const { panes } = window;
const act = panes.act;
let state;

const PIC = {
  clock: ["linear-gradient(140deg,#fdfdff,#c9d3e6)", `<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="17" fill="#fff" stroke="#11131a" stroke-width="2"/><path d="M20 20V10M20 20l7 4" stroke="#11131a" stroke-width="2.6" stroke-linecap="round"/><path d="M20 23 14 33" stroke="#ff7a1a" stroke-width="1.6" stroke-linecap="round"/></svg>`, "Clock face or digital"],
  weather: ["linear-gradient(160deg,#2f7df0,#8fd0ff)", sky("partly"), "Now, hours and days"],
  todo: ["linear-gradient(160deg,#ffb340,#ff7a1a)", `<svg viewBox="0 0 40 40" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m6 11 3 3 5-6M6 27l3 3 5-6M20 12h14M20 28h14"/></svg>`, "A list to tick off"],
  timer: ["linear-gradient(160deg,#4b4f62,#1d2030)", `<svg viewBox="0 0 40 40" fill="none" stroke-width="4" stroke-linecap="round"><circle cx="20" cy="20" r="15" stroke="#6b7189"/><path d="M20 5a15 15 0 1 1-13 22.500" stroke="#ff9f2e"/><path d="M20 12v8l5 3" stroke="#fff" stroke-width="3"/></svg>`, "Counts down and rings"],
  pomodoro: ["linear-gradient(160deg,#ff7a6b,#d92f2f)", `<svg viewBox="0 0 40 40"><circle cx="20" cy="23" r="14" fill="#fff"/><path d="M20 11c-3-4-8-4-10-2 3 3 6 4 10 2Zm0 0c3-4 8-4 10-2-3 3-6 4-10 2Zm0 0V4" fill="#2fae62" stroke="#2fae62" stroke-width="2" stroke-linejoin="round"/><path d="M20 23v-6M20 23l4 3" stroke="#d92f2f" stroke-width="2.600" stroke-linecap="round"/></svg>`, "Focus and breaks in turn"],
};
const types = document.getElementById("types");
function gallery() {
  types.replaceChildren(...Object.entries(state.types).map(([type, { name }]) => {
    const [c, pic, words] = PIC[type], n = state.widgets.filter((w) => w.type === type).length;
    const li = h(`<li><button><div class="pic" style="--c:${c}">${pic}</div><div><b>${name}</b><span>${words}${n ? `. ${n} on your desktop` : ""}</span></div></button></li>`);
    li.firstElementChild.setAttribute("aria-label", `Add ${name}`);
    li.firstElementChild.onclick = () => act("widget:add", type);
    return li;
  }));
}

const box = document.getElementById("fields");
const redraw = [];
const row = (html) => box.appendChild(h(`<div class="field">${html}</div>`));
function pick(key, label, options, note = "") {
  const el = row(`<span>${label}</span><div class="pick" role="group" aria-label="${label}">${Object.entries(options).map(([v, t]) => `<button data-v="${v}">${t}</button>`).join("")}</div>${note && `<small>${note}</small>`}`);
  for (const b of el.querySelectorAll("button")) {
    b.onclick = () => act("settings", { [key]: b.dataset.v });
    redraw.push(() => b.setAttribute("aria-pressed", state.settings[key] === b.dataset.v));
  }
}
function flip(id, label, get, set, note = "") {
  const el = row(`<label for="${id}">${label}</label><input type="checkbox" role="switch" id="${id}">${note && `<small>${note}</small>`}`);
  const i = el.querySelector("input");
  i.onchange = () => set(i.checked);
  redraw.push(() => (i.checked = get()));
}
function number(key, label, lo, hi) {
  const el = row(`<label for="p-${key}">${label}</label><input type="number" id="p-${key}" min="${lo}" max="${hi}">`);
  const i = el.querySelector("input");
  i.onchange = () => act("pomodoro:plan", { [key]: Math.min(hi, Math.max(lo, Number(i.value) || lo)) });
  redraw.push(() => document.activeElement !== i && (i.value = state.pomodoro.plan[key]));
  i.onblur = () => (i.value = state.pomodoro.plan[key]);
}

state = (await panes.start()).state;
{
  const el = box.appendChild(h(`<div class="field city"><label for="city">City for the weather</label><span></span><form class="city"><input type="text" id="city" placeholder="Search for a city" autocomplete="off"><button>Search</button></form><div class="city" id="cities" role="status"></div></div>`));
  const input = el.querySelector("input"), found = el.querySelector("#cities");
  redraw.push(() => setText(el.querySelector("span"), state.settings.city ? [state.settings.city.name, state.settings.city.area].filter(Boolean).join(", ") : "Not chosen yet"));
  el.querySelector("form").onsubmit = async (e) => {
    e.preventDefault();
    found.textContent = "Searching";
    try {
      const got = await act("city:find", input.value);
      found.replaceChildren(...(got.length ? got.map((c) => {
        const b = h(`<button><b></b> <span></span></button>`);
        b.firstElementChild.textContent = c.name;
        b.lastElementChild.textContent = c.area;
        b.onclick = () => (act("settings", { city: c }), (input.value = ""), (found.textContent = `Weather is now for ${c.name}.`));
        return b;
      }) : ["No city by that name. Check the spelling."]));
    } catch {
      found.textContent = "The search could not be reached. Check your internet connection.";
    }
  };
}
pick("glass", "Glass", { clear: "Clear", frosted: "Frosted" });
pick("look", "Text", { auto: "Automatic", light: "Dark", dark: "White" }, "Automatic picks whichever reads better on your wallpaper.");
pick("units", "Temperature", { c: "°C", f: "°F" });
pick("hours", "Clock", { auto: "As Windows", 12: "12-hour", 24: "24-hour" });
flip("snap", "Line widgets up", () => state.settings.snap, (snap) => act("settings", { snap }), "They settle beside each other and along the screen edge.");
flip("sound", "Play a sound when time is up", () => state.settings.sound, (sound) => act("settings", { sound }));
flip("startup", "Open when Windows starts", () => state.settings.startup, (startup) => act("settings", { startup }));
number("focus", "Focus minutes", 1, 180);
number("short", "Short break minutes", 1, 60);
number("long", "Long break minutes", 1, 90);
number("every", "Rounds before a long break", 2, 10);
flip("auto", "Start the next part by itself", () => state.pomodoro.plan.auto, (auto) => act("pomodoro:plan", { auto }));
flip("updates", "Update by itself", () => state.settings.updates, (updates) => act("settings", { updates }), "Looks for a new version a few times a day and installs it when Panes next closes.");
{
  const el = row(`<span></span><button class="go">Check now</button><small role="status"></small>`);
  const [name, button, note] = el.children;
  button.onclick = () => act("update:check");
  redraw.push(() => {
    const u = state.update;
    setText(name, `Version ${state.version}`);
    setText(note, { off: "Updates work in the installed Windows app.", idle: "", checking: "Looking for a new version", current: "This is the newest version.", getting: `Getting version ${u.version}: ${u.percent}%`, ready: `Version ${u.version} is ready.`, problem: "Could not get an update. Try again later." }[u.state]);
    button.disabled = ["off", "checking", "getting", "ready"].includes(u.state);
  });
  const ready = document.getElementById("ready");
  let shown;
  redraw.push(() => {
    const v = state.update.state === "ready" ? state.update.version : "";
    if (v === shown) return;
    shown = v;
    ready.replaceChildren(...(v ? [h(`<p><b></b> Restarting takes a few seconds. Your widgets and to-dos stay as they are.</p>`), h(`<button>Restart and update</button>`)] : []));
    if (!v) return;
    ready.querySelector("b").textContent = `Panes ${v} is ready.`;
    ready.querySelector("button").onclick = () => act("update:install");
  });
}
if (state.shortcut) row(`<span>Bring widgets to the front</span><kbd>${state.shortcut}</kbd>`);

const use = (s) => {
  state = s;
  gallery();
  redraw.forEach((r) => r());
};
panes.on("state", use);
use(state);
