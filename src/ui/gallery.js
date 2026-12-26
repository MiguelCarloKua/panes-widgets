import { h, ICON, sky, setText, setFont, partName } from "./draw.js";
import { paint } from "./glass.js";
import { pip } from "./pip.js";
const { panes } = window;
const act = panes.act;
const $ = (id) => document.getElementById(id);
const first = await panes.start();
let state = first.state;
const redraw = [];

// ---------- pages
const PAGES = { widgets: ["Widgets", ICON.tidy], look: ["Look", '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10 3a7 7 0 0 1 0 14Z" fill="currentColor"/></svg>'], settings: ["Settings", '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 6h7M15 6h2M3 14h2M10 14h7"/><circle cx="12.5" cy="6" r="2.2"/><circle cx="7.5" cy="14" r="2.2"/></svg>'] };
const go = (page) => {
  for (const b of $("nav").children) {
    const on = b.dataset.page === page;
    b.setAttribute("aria-selected", on);
    b.tabIndex = on ? 0 : -1;
    $(b.dataset.page).hidden = !on;
  }
  scrollTo(0, 0);
};
$("nav").append(...Object.entries(PAGES).map(([page, [name, icon]]) => {
  const b = h(`<button role="tab" data-page="${page}" aria-controls="${page}">${icon}<span>${name}</span></button>`);
  b.onclick = () => go(page);
  return b;
}));
$("nav").onkeydown = (e) => {
  const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key], all = [...$("nav").children], i = all.indexOf(document.activeElement);
  if (step && i >= 0) (e.preventDefault(), all[(i + step + all.length) % all.length].focus(), document.activeElement.click());
};

// ---------- widgets
const flip = `<svg viewBox="0 0 60 40"><g fill="#2b2e36"><rect x="1" y="4" width="27" height="32" rx="5"/><rect x="32" y="4" width="27" height="32" rx="5"/></g><g fill="#fff" font-family="Inter" font-weight="700" font-size="20" text-anchor="middle"><text x="14.5" y="27">10</text><text x="45.5" y="27">09</text></g><path d="M1 20h27M32 20h27" stroke="#0c0d10" stroke-width="1.4"/></svg>`;
const ADD = [
  ["clock", "analog", "Clock", "Round, digital or flip", "#fdfdff,#c9d3e6", `<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="17" fill="#fff" stroke="#11131a" stroke-width="2"/><path d="M20 20V10M20 20l7 4" stroke="#11131a" stroke-width="2.6" stroke-linecap="round"/><path d="M20 23 14 33" stroke="#ff7a1a" stroke-width="1.6" stroke-linecap="round"/></svg>`],
  ["clock", "flip", "Flip clock", "Leaves that fall over", "#aeb6c9,#5d657a", flip],
  ["weather", null, "Weather", "Now, hours and days", "#2f7df0,#8fd0ff", sky("partly")],
  ["todo", null, "To-do", "A list with reminders", "#ffb340,#ff7a1a", `<svg viewBox="0 0 40 40" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m6 11 3 3 5-6M6 27l3 3 5-6M20 12h14M20 28h14"/></svg>`],
  ["calendar", null, "Calendar", "Your day from Google", "#ffffff,#dfe5f1", `<svg viewBox="0 0 40 40"><rect x="5" y="6" width="30" height="29" rx="6" fill="#fff" stroke="#c9d1e0" stroke-width="1.5"/><path d="M5 14v-2a6 6 0 0 1 6-6h18a6 6 0 0 1 6 6v2Z" fill="#ff5b52"/><text x="20" y="30.5" text-anchor="middle" font-family="Inter" font-weight="650" font-size="14.5" fill="#14161d">26</text></svg>`],
  ["buddy", null, "Pip", "Helps you sort it all", "#d9ceff,#9a86ee", pip("happy")],
  ["news", null, "News", "Headlines you choose", "#f45b69,#b3264a", `<svg viewBox="0 0 40 40"><rect x="5" y="6" width="30" height="28" rx="5" fill="#fff"/><rect x="9.5" y="11" width="12" height="9" rx="2" fill="#f45b69"/><path d="M25 12.500h6M25 18h6M10 24.500h21M10 29h14" stroke="#33384a" stroke-width="2.4" stroke-linecap="round"/></svg>`],
  ["computer", "devices", "Batteries", "Mouse, keyboard, headset", "#c9f2d9,#5cc98d", `<svg viewBox="0 0 40 40"><rect x="4" y="12" width="28" height="16" rx="5" fill="none" stroke="#123b28" stroke-width="2.6"/><path d="M35.5 17.500v5" stroke="#123b28" stroke-width="3" stroke-linecap="round"/><rect x="7.5" y="15.5" width="16" height="9" rx="2.5" fill="#123b28"/></svg>`],
  ["computer", null, "Computer", "How busy and how warm", "#1f2a37,#0f151d", `<svg viewBox="0 0 40 40" fill="none" stroke-width="4" stroke-linecap="round"><circle cx="20" cy="20" r="15" stroke="#33414f"/><path d="M20 5a15 15 0 0 1 14.3 19.5" stroke="#4be08d"/><circle cx="20" cy="20" r="7.5" stroke="#33414f"/><path d="M20 12.500a7.5 7.5 0 1 1-7.5 7.5" stroke="#5cb3ff"/></svg>`],
  ["timer", null, "Timer", "Counts down and rings", "#4b4f62,#1d2030", `<svg viewBox="0 0 40 40" fill="none" stroke-width="4" stroke-linecap="round"><circle cx="20" cy="20" r="15" stroke="#6b7189"/><path d="M20 5a15 15 0 1 1-13 22.5" stroke="#ff9f2e"/><path d="M20 12v8l5 3" stroke="#fff" stroke-width="3"/></svg>`],
  ["pomodoro", null, "Pomodoro", "Focus and breaks in turn", "#ff7a6b,#d92f2f", `<svg viewBox="0 0 40 40"><circle cx="20" cy="23" r="14" fill="#fff"/><path d="M20 11c-3-4-8-4-10-2 3 3 6 4 10 2Zm0 0c3-4 8-4 10-2-3 3-6 4-10 2Zm0 0V4" fill="#2fae62" stroke="#2fae62" stroke-width="2" stroke-linejoin="round"/><path d="M20 23v-6M20 23l4 3" stroke="#d92f2f" stroke-width="2.6" stroke-linecap="round"/></svg>`],
];
const picOf = (w) => ADD.find(([type, face]) => type === w.type && (type === "clock" ? (face === "flip") === (w.face === "flip") : type !== "computer" || (face === "devices") === !!w.show?.every((k) => k === "devices" || k === "battery" || k.startsWith("dev:"))));
/** "Clock 2" when there are more of the same. */
const nameOf = (w) => {
  const plain = (x) => (x.show?.length === 1 && x.show[0] !== "devices" ? partName(state, x.show[0]) : picOf(x)[2]);
  const name = plain(w), same = state.widgets.filter((x) => plain(x) === name);
  return same.length > 1 ? `${name} ${same.indexOf(w) + 1}` : name;
};
const pic = ([, , , , c, svg]) => `<div class="pic" style="--c:linear-gradient(150deg,${c})">${svg}</div>`;
$("types").append(...ADD.map((it) => {
  const [type, face, name, words] = it;
  const li = h(`<li><button>${pic(it)}<div><b>${name}</b><span>${words}</span></div></button></li>`);
  li.firstElementChild.setAttribute("aria-label", `Add ${name}`);
  li.firstElementChild.onclick = () => act("widget:add", type === "computer" ? { type, show: face && [face] } : { type, face: face ?? undefined });
  return li;
}));
$("tidy").onclick = () => act("tidy");
let choosing = null, chip = null;
redraw.push(() => {
  const focus = document.activeElement?.closest?.("#mine li")?.dataset.id;
  const at = [...$("mine").children].findIndex((l) => l.dataset.id === focus);
  $("tidy").hidden = !state.widgets.length;
  $("mine").replaceChildren(...(state.widgets.length ? state.widgets.map((w) => {
    const name = nameOf(w);
    const li = h(`<li data-id="${w.id}">${pic(picOf(w))}<b>${name}</b><button class="go edit">Change look</button><button class="go bin">Remove</button></li>`);
    li.querySelector(".edit").setAttribute("aria-label", `Change the look of ${name}`);
    li.querySelector(".bin").setAttribute("aria-label", `Remove ${name}`);
    li.querySelector(".edit").onclick = () => editLook(w.id);
    li.querySelector(".bin").onclick = () => act("widget:remove", w.id);
    if (w.type === "computer" || w.type === "news" || w.type === "calendar") {
      const b = h(`<button class="go what">${{ news: "Choose news", calendar: "Choose calendars" }[w.type] ?? "Choose what"}</button>`);
      b.setAttribute("aria-label", `Choose what ${name} shows`);
      li.querySelector(".edit").before(b);
      if (w.type !== "computer") b.onclick = () => open(`settings:${w.type}`);
      else {
        b.setAttribute("aria-expanded", choosing === w.id);
        b.onclick = () => ((choosing = choosing === w.id ? null : w.id), use(state), document.querySelector(`#mine [data-id="${w.id}"] .what`)?.focus());
        if (choosing === w.id) {
          const keys = [...Object.keys(state.parts).filter((k) => k !== "battery" || first.health?.battery), ...Object.keys(state.devices).map((id) => `dev:${id}`)];
          const box = li.appendChild(h(`<div class="chips" role="group" aria-label="What it shows"></div>`));
          for (const k of [null, ...keys]) {
            const c = h(`<button data-k="${k ?? ""}"></button>`);
            c.textContent = k ? partName(state, k) : "Everything";
            c.setAttribute("aria-pressed", k ? !!w.show?.includes(k) : !w.show);
            c.onclick = () => ((chip = k ?? ""), act("widget:show", { id: w.id, key: k }));
            box.append(c);
          }
        }
      }
    }
    return li;
  }) : [h(`<li class="none">Nothing here yet. Choose one above.</li>`)]));
  if (chip !== null) return void ($("mine").querySelector(`[data-k="${chip}"]`)?.focus(), (chip = null));
  if (focus) ($("mine").children[Math.min(at, state.widgets.length - 1)]?.querySelector(".bin") ?? $("types").querySelector("button")).focus();
});

// ---------- look
let who = "";
const target = () => state.widgets.find((w) => w.id === who);
const current = () => target()?.style ?? state.settings.style;
const setLook = (what) => act("style:set", { id: who || null, style: { ...current(), ...what } });
const editLook = (id) => {
  who = id;
  go("look");
  drawLook();
};
const PAINTS = [["Midnight", "#2a3560", "#0b0f22"], ["Ocean", "#1f6fe0", "#13b6b0"], ["Aurora", "#12b981", "#4338ca"], ["Grape", "#8b5cf6", "#d14ad6"], ["Sunset", "#ff8a3d", "#e02f6b"], ["Rose", "#ff6f91", "#ffb3a0"], ["Peach", "#ffd1a8", "#ff9e9e"], ["Sky", "#a9d8ff", "#eaf6ff"], ["Mint", "#b9f3d8", "#7fdcc0"], ["Forest", "#2f8f5b", "#0f3d2e"], ["Graphite", "#4a4e5a", "#1d1f26"], ["Snow", "#ffffff", "#e6e9f0"]];
const DOTS = [["Orange", "#ff9f2e"], ["Red", "#ff5b52"], ["Pink", "#ff6fb0"], ["Violet", "#a07bff"], ["Blue", "#3d9bff"], ["Teal", "#2cc5bd"], ["Green", "#3ddc84"], ["Yellow", "#ffd23f"]];
const styles = $("styles");
const group = (name, el) => styles.appendChild(h(`<fieldset><legend>${name}</legend></fieldset>`)).appendChild(el);
const looks = [];
const segments = (key, options) => {
  const el = h(`<div class="pick">${Object.entries(options).map(([v, t]) => `<button data-v="${v}">${t}</button>`).join("")}</div>`);
  for (const b of el.children) {
    b.onclick = () => setLook({ [key]: b.dataset.v });
    looks.push((s) => b.setAttribute("aria-pressed", s[key] === b.dataset.v));
  }
  return el;
};
group("Material", segments("surface", { liquid: "Liquid glass", frosted: "Frosted glass", solid: "Solid" }));
{
  const el = h(`<div><div class="paints"><button data-i="" title="No colour"><i class="off"></i><span>None</span></button>${PAINTS.map(([n, a, b], i) => `<button data-i="${i}"><i style="background:linear-gradient(160deg,${a},${b})"></i><span>${n}</span></button>`).join("")}</div>
<div class="own"><label>Colour <input type="color" id="from"></label><label class="two">To <input type="color" id="to"></label><label class="mix"><input type="checkbox" role="switch" id="mix"> Gradient</label><label class="two turn">Direction <input type="range" id="angle" min="0" max="360" step="5"></label></div></div>`);
  group("Colour", el);
  for (const b of el.querySelectorAll(".paints button")) {
    const it = PAINTS[b.dataset.i];
    b.onclick = () => setLook({ paint: it ? { from: it[1], to: it[2], angle: 160 } : null });
    looks.push(({ paint: p }) => b.setAttribute("aria-pressed", it ? p?.from === it[1] && p?.to === it[2] : !p));
  }
  const [from, to, mix, angle] = ["from", "to", "mix", "angle"].map((id) => el.querySelector(`#${id}`));
  const send = () => setLook({ paint: { from: from.value, to: mix.checked ? to.value : null, angle: Number(angle.value) } });
  for (const i of [from, to, angle]) i.oninput = send;
  mix.onchange = send;
  looks.push(({ paint: p }) => {
    from.value = p?.from ?? "#3b4a7a";
    if (p?.to || !p) to.value = p?.to ?? "#8b5cf6";
    mix.checked = !!p?.to;
    angle.value = p?.angle ?? 160;
    for (const l of el.querySelectorAll(".two")) l.hidden = !p?.to;
  });
}
{
  const el = h(`<div class="dots"><button data-c="" class="auto">Automatic</button>${DOTS.map(([n, c]) => `<button data-c="${c}" aria-label="${n}" title="${n}" style="--d:${c}"></button>`).join("")}<input type="color" aria-label="Another accent colour" title="Another colour"></div>`);
  group("Accent", el);
  for (const b of el.querySelectorAll("button")) {
    b.onclick = () => setLook({ accent: b.dataset.c || null });
    looks.push((s) => b.setAttribute("aria-pressed", (s.accent ?? "") === b.dataset.c));
  }
  const own = el.querySelector("input");
  own.oninput = () => setLook({ accent: own.value });
  looks.push((s) => (own.value = s.accent ?? "#ff9f2e"));
}
group("Text", segments("ink", { auto: "Automatic", light: "White", dark: "Dark" }));
{
  const OWN = [[null, "Inter"], ["Nunito", "Rounded"], ["Fraunces", "Classic"], ["JetBrains Mono", "Code"], ["Segoe UI Variable Display", "Windows"], ["Bahnschrift", "Road sign"]];
  const el = h(`<div><div class="fonts">${OWN.map(([f, n]) => `<button data-f="${f ?? ""}" style="font-family:'${f ?? "Inter"}'"><b>10:09</b><span>${n}</span></button>`).join("")}</div><div class="more"><button class="go">More fonts on this computer</button><select aria-label="Fonts on this computer" hidden></select></div></div>`);
  group("Font, for every widget", el);
  const pickFont = (font) => act("settings", { font: font || null });
  const select = el.querySelector("select"), more = el.querySelector(".more button");
  for (const b of el.querySelectorAll("[data-f]")) {
    b.onclick = () => pickFont(b.dataset.f);
    redraw.push(() => b.setAttribute("aria-pressed", (state.settings.font ?? "") === b.dataset.f));
  }
  more.onclick = async () => {
    const all = await window.queryLocalFonts().catch(() => []);
    const names = [...new Set(all.map((f) => f.family))].sort((a, b) => a.localeCompare(b));
    if (!names.length) return setText(more, "No other fonts could be read");
    select.replaceChildren(new Option("Choose a font", ""), ...names.map((n) => Object.assign(new Option(n, n), { style: `font-family:"${CSS.escape(n)}"` })));
    more.hidden = true;
    select.hidden = false;
    select.value = names.includes(state.settings.font) ? state.settings.font : "";
    select.focus();
  };
  select.onchange = () => select.value && pickFont(select.value);
  redraw.push(() => {
    const own = state.settings.font;
    if (own && !OWN.some(([f]) => f === own) && select.hidden) setText(more, `Now: ${own}. Choose another`);
    $("preview").style.fontFamily = own ? `"${CSS.escape(own)}", Inter` : "";
  });
}
function drawLook() {
  if (who && !target()) who = "";
  const s = current(), own = state.widgets.filter((w) => w.style);
  $("who").replaceChildren(new Option("All widgets", "", false, !who), ...state.widgets.map((w) => new Option(nameOf(w), w.id, false, w.id === who)));
  const same = $("same");
  same.hidden = who ? !target().style : !own.length;
  setText(same, who ? "Match the others" : `Also the ${own.length} with ${own.length === 1 ? "its" : "their"} own look`);
  for (const l of looks) l(s);
  const p = $("preview");
  p.dataset.surface = s.surface;
  p.toggleAttribute("data-paint", !!s.paint);
  if (s.paint) p.style.setProperty("--paint", paint(s.paint));
  const light = (c) => (0.2126 * parseInt(c.slice(1, 3), 16) + 0.7152 * parseInt(c.slice(3, 5), 16) + 0.0722 * parseInt(c.slice(5), 16)) / 255;
  p.dataset.ink = s.ink !== "auto" ? s.ink : s.paint && (light(s.paint.from) + light(s.paint.to ?? s.paint.from)) / 2 > 0.62 ? "dark" : "light";
  p.style.setProperty("--tone", s.accent ?? "#ff9f2e");
}
$("who").onchange = () => ((who = $("who").value), drawLook());
$("same").onclick = () => (who ? act("style:set", { id: who, style: null }) : act("style:same"));
redraw.push(drawLook);

// ---------- settings
const fields = $("fields");
const title = (name) => fields.appendChild(h(`<h2>${name}</h2>`));
const row = (html) => fields.appendChild(h(`<div class="field">${html}</div>`));
function pick(key, label, options, note = "") {
  const el = row(`<span>${label}</span><div class="pick" role="group" aria-label="${label}">${Object.entries(options).map(([v, t]) => `<button data-v="${v}">${t}</button>`).join("")}</div>${note && `<small>${note}</small>`}`);
  for (const b of el.querySelectorAll("button")) {
    b.onclick = () => act("settings", { [key]: b.dataset.v });
    redraw.push(() => b.setAttribute("aria-pressed", String(state.settings[key]) === b.dataset.v));
  }
}
function toggle(id, label, get, set, note = "") {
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
title("Reminders");
toggle("notify", "Desktop notifications", () => state.settings.notify, (notify) => act("settings", { notify }), "For reminders, timers and breaks. Give a to-do a time with its bell, or type it, like Pay rent Friday 9am.");
{
  const el = row(`<span>Try it</span><button class="go">Send one now</button><small role="status"></small>`);
  el.querySelector("button").onclick = async () => setText(el.querySelector("small"), (await act("note:test")) ? "Sent. If nothing appeared, allow Panes under Notifications in the Windows settings and turn off Do not disturb." : "Turn on desktop notifications first.");
}
toggle("sound", "Play a sound", () => state.settings.sound, (sound) => act("settings", { sound }));
toggle("lowBattery", "Tell me when a battery runs low", () => state.settings.lowBattery, (lowBattery) => act("settings", { lowBattery }), "Once, at 15%, for wireless devices. It needs a Batteries or Computer widget.");
title("Calendar").id = "calendar";
{
  const el = fields.appendChild(h(`<div class="field calendars"><ul></ul><form><input type="password" aria-label="Secret address in iCal format" placeholder="Paste the secret address in iCal format" autocomplete="off" spellcheck="false"><button class="go">Add</button></form><small role="status"></small>
<details><summary>Where to find it in Google Calendar</summary><ol><li>Open <a href="https://calendar.google.com/calendar/u/0/r/settings" target="_blank">Google Calendar's settings</a> on a computer</li><li>On the left, under <b>Settings for my calendars</b>, choose a calendar</li><li>Scroll to <b>Integrate calendar</b> and copy the <b>Secret address in iCal format</b></li></ol><p>Anyone with this address can read that calendar, so treat it like a password. Panes keeps it encrypted on this computer. If it gets out, reset it on the same page. Work and school accounts may not show it. Addresses from Outlook and iCloud work too.</p></details></div>`));
  const list = el.querySelector("ul"), input = el.querySelector("input"), note = el.querySelector("small");
  let last = null;
  redraw.push(() => {
    const key = JSON.stringify(state.calendars);
    if (key === last) return;
    last = key;
    list.replaceChildren(...state.calendars.map((c) => {
      const li = h(`<li><input type="color"><b></b><button class="go bin" type="button">Remove</button></li>`);
      setText(li.querySelector("b"), c.name);
      const pick = li.querySelector("input");
      pick.value = c.colour;
      pick.setAttribute("aria-label", `Colour of ${c.name}`);
      pick.onchange = () => act("calendar:colour", { id: c.id, colour: pick.value });
      li.querySelector("button").setAttribute("aria-label", `Remove ${c.name}`);
      li.querySelector("button").onclick = () => act("calendar:remove", c.id);
      return li;
    }));
  });
  const WHY = {
    link: "That is not a calendar address. It starts with https:// and ends with basic.ics.",
    page: "That is the page, not the secret address. Follow the steps below to find it.",
    calendar: "That address did not give a calendar. Copy the Secret address in iCal format again.",
    refused: "Google refused that address. Use the secret one, because the public one only works for public calendars.",
    reach: "The calendar could not be reached. Check your internet connection, then try again.",
    keep: "Windows could not encrypt the address, so it was not kept. Restart the computer, then try again.",
    many: "Ten calendars is the most Panes can show.",
  };
  el.querySelector("form").onsubmit = async (e) => {
    e.preventDefault();
    if (!input.value.trim()) return;
    setText(note, "Trying it");
    const got = await act("calendar:add", input.value).catch(() => ({ problem: "reach" }));
    setText(note, got.name ? `Added ${got.name}.` : WHY[got.problem]);
    if (got.name) input.value = "";
  };
}
pick("eventLead", "Remind me before an event", { 0: "Off", 5: "5 min", 10: "10 min", 15: "15 min", 30: "30 min", 60: "1 hour" });
title("News").id = "news";
{
  const el = fields.appendChild(h(`<div class="field news"><div class="chips" role="group" aria-label="News from"></div><form><input type="text" aria-label="Address of another news feed" placeholder="Add a feed, such as example.com/rss" autocomplete="off"><button class="go">Add</button></form><small role="status"></small></div>`));
  const box = el.querySelector(".chips"), input = el.querySelector("input"), note = el.querySelector("small");
  const choose = (what) => act("news:choose", { ...state.settings.news, ...what });
  let last = null;
  redraw.push(() => {
    const n = state.settings.news, key = JSON.stringify(n);
    if (key === last) return;
    last = key;
    const had = box.contains(document.activeElement) ? document.activeElement.dataset.k : null;
    box.replaceChildren(...Object.entries(state.feeds).map(([k, name]) => {
      const b = h(`<button data-k="${k}" aria-pressed="${n.on.includes(k)}"></button>`);
      b.textContent = name;
      b.onclick = () => choose({ on: n.on.includes(k) ? n.on.filter((x) => x !== k) : [...n.on, k] });
      return b;
    }), ...n.own.map((u) => {
      const b = h(`<button data-k="own" aria-pressed="true" title="Remove this feed"></button>`);
      b.textContent = u.replace(/^https?:\/\/(www\.)?/, "").slice(0, 44);
      b.onclick = () => choose({ own: n.own.filter((x) => x !== u) });
      return b;
    }));
    if (had) [...box.children].find((b) => b.dataset.k === had)?.focus();
  });
  el.querySelector("form").onsubmit = async (e) => {
    e.preventDefault();
    if (!input.value.trim()) return;
    setText(note, "Trying it");
    const name = await act("news:add", input.value).catch(() => null);
    setText(note, name ? `Added ${name}.` : "That address is not a news feed. Look for a link called RSS on the site.");
    if (name) input.value = "";
  };
}
title("Weather and time");
{
  const el = fields.appendChild(h(`<div class="field city"><label for="city">City for the weather</label><span></span><form class="city"><input type="text" id="city" placeholder="Search for a city" autocomplete="off"><button>Search</button></form><div class="city" id="cities" role="status"></div></div>`));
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
pick("units", "Temperature", { c: "°C", f: "°F" });
pick("hours", "Clock", { auto: "As Windows", 12: "12-hour", 24: "24-hour" });
title("Pomodoro");
number("focus", "Focus minutes", 1, 180);
number("short", "Short break minutes", 1, 60);
number("long", "Long break minutes", 1, 90);
number("every", "Rounds before a long break", 2, 10);
toggle("auto", "Start the next part by itself", () => state.pomodoro.plan.auto, (auto) => act("pomodoro:plan", { auto }));
title("Panes");
pick("behind", "Behind the glass", { auto: "Automatic", screen: "Copy the screen", plain: "Plain dark" }, " ");
{
  // What was compared is told too, so a picture of this window is enough to find out why a wallpaper is missed.
  const note = fields.lastElementChild.querySelector("small"), USE = { still: "the Windows wallpaper", window: "a moving wallpaper", screen: "a copy of the screen" };
  redraw.push(() => setText(note, state.settings.behind === "plain" ? "No wallpaper shows through." : state.settings.behind === "screen" ? "For wallpapers that Automatic misses. Now and then a widget may be missing from a screenshot." : state.behind.length ? state.behind.map((b) => `Showing ${USE[b.use]}${b.name ? ` from ${b.name}` : ""} (${b.about}).`).join(" ") : "Finds moving wallpapers too."));
}
toggle("snap", "Space widgets evenly", () => state.settings.snap, (snap) => act("settings", { snap }), "While you drag, they line up and keep the same gap. Hold Alt to place one freely.");
toggle("startup", "Open when Windows starts", () => state.settings.startup, (startup) => act("settings", { startup }));
toggle("updates", "Update by itself", () => state.settings.updates, (updates) => act("settings", { updates }), "Looks for a new version a few times a day and installs it when Panes next closes.");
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
  const ready = $("ready");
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

const open = (part) => {
  if (part?.startsWith("look:")) return editLook(part.slice(5));
  const [page, spot] = (part ?? "").split(":");
  go(PAGES[page] ? page : "widgets");
  if (spot === "news" || spot === "calendar") $(spot).scrollIntoView();
};
const use = (s) => {
  state = s;
  redraw.forEach((r) => r());
};
panes.on("state", use);
panes.on("part", open);
use(state);
open(new URLSearchParams(location.search).get("part"));
