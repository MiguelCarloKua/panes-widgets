import { glass } from "./glass.js";
import { h, ICON, sky, ring, fill, short, setText } from "./draw.js";

const { panes } = window;
const view = document.getElementById("view");
const panel = document.getElementById("panel");
const act = (name, data) => panes.act(name, data).catch((e) => console.error(e));
let state, weather, me, shown;

const hour12 = () => (state.settings.hours === "auto" ? new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions().hour12 : state.settings.hours === "12");
const clock = (at) => new Date(at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", hour12: hour12() });
const degrees = (c) => `${Math.round(state.settings.units === "f" ? c * 1.8 + 32 : c)}°`;

// Each widget makes its parts once. `draw` runs when something changes and `tick` keeps the time.
const KINDS = {
  clock() {
    let el, face;
    const build = () => {
      face = me.face;
      if (face === "digital") el = h(`<div class="fit digital"><p class="day"></p><p class="big" role="timer"></p></div>`);
      else {
        const marks = [...Array(60)].map((_, i) => `<path class="${i % 5 ? "minor" : "major"}" d="M50 3v${i % 5 ? 3 : 5}" transform="rotate(${i * 6} 50 50)"/>`).join("");
        const numbers = [...Array(12)].map((_, i) => `<text x="${50 + 34 * Math.sin(((i + 1) * Math.PI) / 6)}" y="${50 - 34 * Math.cos(((i + 1) * Math.PI) / 6)}">${i + 1}</text>`).join("");
        el = h(`<div class="fit clock"><svg class="face" viewBox="0 0 100 100" role="img">${marks}${numbers}<path class="hand hr" stroke-width="4.6" d="M50 50V29"/><path class="hand mn" stroke-width="3.2" d="M50 50V14"/><path class="sec" d="M50 60V10"/><circle class="cap" cx="50" cy="50" r="2.8"/></svg><p class="date"><b></b><span></span></p></div>`);
      }
      view.replaceChildren(el);
    };
    const words = (o) => new Date().toLocaleDateString(undefined, o);
    return {
      draw: () => face !== me.face && build(),
      tick() {
        const d = new Date();
        if (face === "digital") {
          const hour = hour12() ? d.getHours() % 12 || 12 : String(d.getHours()).padStart(2, "0");
          const time = `${hour}:${String(d.getMinutes()).padStart(2, "0")}`;
          const big = el.querySelector(".big");
          if (big.dataset.t !== time + hour12()) {
            big.dataset.t = time + hour12();
            big.innerHTML = `${time}${hour12() ? `<small>${d.getHours() < 12 ? "AM" : "PM"}</small>` : ""}`;
          }
          setText(el.querySelector(".day"), words(innerWidth < 270 ? { weekday: "short", day: "numeric", month: "short" } : { weekday: "long", day: "numeric", month: "long" }));
          return;
        }
        const s = d.getSeconds() + d.getMilliseconds() / 1000, m = d.getMinutes() + s / 60, hr = (d.getHours() % 12) + m / 60;
        const turn = (c, a) => el.querySelector(c).setAttribute("transform", `rotate(${a} 50 50)`);
        turn(".hr", hr * 30);
        turn(".mn", m * 6);
        turn(".sec", Math.floor(s) * 6);
        el.querySelector("svg").setAttribute("aria-label", d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }));
        setText(el.querySelector(".date b"), words({ weekday: "long" }));
        setText(el.querySelector(".date span"), words({ day: "numeric", month: "long" }));
      },
    };
  },

  weather() {
    const message = (picture, text, button, job) => {
      const el = h(`<div class="fit ask">${picture}<p></p>${button ? `<button class="drop">${button}</button>` : ""}</div>`);
      el.querySelector("p").textContent = text;
      el.querySelector("button")?.addEventListener("click", job);
      view.replaceChildren(el);
      panel.style.removeProperty("--sheen");
    };
    const SHEEN = { clear: "80 160 255", partly: "90 150 235", cloudy: "120 136 165", fog: "140 150 170", drizzle: "80 110 160", rain: "50 80 140", snow: "150 185 225", storm: "60 60 110" };
    return {
      draw() {
        if (!state.settings.city) return message(sky("partly"), "Where are you?", "Choose a city", () => act("gallery:open"));
        if (weather?.problem) return message(sky("cloudy"), "The forecast could not be loaded. It tries again every 15 minutes.");
        if (!weather) return message(sky("cloudy"), "Loading the forecast");
        const { now, hours, days } = weather;
        const el = h(`<div class="fit weather"><section class="now"><h1></h1><p class="temp">${degrees(now.temp)}</p><div class="more"><p></p><span></span></div>${sky(now.sky, now.day)}</section><section class="hours"></section><section class="days"></section></div>`);
        el.querySelector("h1").textContent = weather.city;
        setText(el.querySelector(".more p"), now.word);
        setText(el.querySelector(".more span"), weather.stale ? `From ${clock(weather.at)}` : `High ${degrees(days[0].high)}  Low ${degrees(days[0].low)}`);
        const name = (n) => (hour12() ? `${n % 12 || 12}${n < 12 ? "am" : "pm"}` : String(n).padStart(2, "0"));
        el.querySelector(".hours").innerHTML = hours.slice(0, 6).map((x) => `<div><span>${name(x.hour)}</span>${sky(x.sky, x.day)}${degrees(x.temp)}</div>`).join("");
        const low = Math.min(...days.map((d) => d.low)), high = Math.max(...days.map((d) => d.high)), part = (v) => (100 * v) / (high - low || 1);
        el.querySelector(".days").innerHTML = days.slice(0, 6).map((d, i) => `<div>${i ? new Date(`${d.date}T12:00`).toLocaleDateString(undefined, { weekday: "short" }) : "Today"}${sky(d.sky)}<span>${degrees(d.low)}</span><i style="--a:${part(d.low - low)}%;--b:${part(high - d.high)}%"></i>${degrees(d.high)}</div>`).join("");
        view.replaceChildren(el);
        panel.style.setProperty("--sheen", `linear-gradient(170deg, rgb(${now.day ? SHEEN[now.sky] : "24 32 72"} / .42), transparent 85%)`);
      },
    };
  },

  todo() {
    const el = h(`<div class="fit todo"><header><b></b><span>To do</span></header><button class="plus" aria-label="Add a to-do">${ICON.cross}</button><ul></ul><form class="new"><input aria-label="New to-do" placeholder="Add a to-do" maxlength="300"><button class="drop clear" type="button" hidden>Clear done</button></form></div>`);
    view.replaceChildren(el);
    const list = el.querySelector("ul"), input = el.querySelector("input"), clear = el.querySelector(".clear");
    el.querySelector("form").addEventListener("submit", (e) => {
      e.preventDefault();
      if (input.value.trim()) act("todo:add", input.value);
      input.value = "";
    });
    const adding = (on) => {
      el.classList.toggle("adding", on);
      if (on) input.focus();
    };
    el.querySelector(".plus").onclick = () => adding(!el.classList.contains("adding"));
    input.addEventListener("keydown", (e) => e.key === "Escape" && adding(false));
    input.addEventListener("blur", () => !input.value.trim() && setTimeout(() => !el.contains(document.activeElement) && adding(false), 150));
    clear.addEventListener("click", () => act("todo:clear"));
    let editing = null, waiting = false, dragged = null;
    const edit = (li, what) => {
      editing = li.dataset.id;
      const before = what.textContent;
      what.contentEditable = "plaintext-only";
      li.draggable = false;
      what.focus();
      getSelection().selectAllChildren(what);
      const stop = (save) => {
        if (!editing) return;
        const id = editing;
        editing = null;
        const text = what.textContent;
        what.contentEditable = "false";
        if (save && text !== before) act("todo:edit", { id, text });
        else what.textContent = before;
        if (waiting) draw();
      };
      what.onblur = () => stop(true);
      what.onkeydown = (e) => {
        if (e.key === "Enter" || e.key === "Escape") (e.preventDefault(), stop(e.key === "Enter"), li.querySelector(".what").focus());
        e.stopPropagation();
      };
    };
    const one = (t) => {
      const li = h(`<li><button class="tick" role="checkbox">${ICON.tick}</button><span class="what" tabindex="0"></span><button class="gone">${ICON.cross}</button></li>`);
      const what = li.querySelector(".what"), tick = li.querySelector(".tick");
      li.dataset.id = t.id;
      li.draggable = !t.done;
      li.toggleAttribute("data-done", !!t.done);
      what.textContent = t.text;
      tick.setAttribute("aria-checked", !!t.done);
      tick.setAttribute("aria-label", t.text);
      li.querySelector(".gone").setAttribute("aria-label", `Delete ${t.text}`);
      tick.onclick = () => act("todo:toggle", t.id);
      li.querySelector(".gone").onclick = () => act("todo:remove", t.id);
      what.ondblclick = () => edit(li, what);
      what.onkeydown = (e) => {
        if (e.key === "Enter") (e.preventDefault(), edit(li, what));
        if (e.key === "Delete") act("todo:remove", t.id);
        if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
          e.preventDefault();
          const open = state.todos.filter((x) => !x.done), i = open.findIndex((x) => x.id === t.id);
          const before = e.key === "ArrowUp" ? open[i - 1] : open[i + 2];
          if (i >= 0 && (e.key === "ArrowDown" || before)) act("todo:move", { id: t.id, before: before?.id ?? state.todos.find((x) => x.done)?.id ?? null });
        }
      };
      li.ondragstart = (e) => ((dragged = t.id), (e.dataTransfer.effectAllowed = "move"), e.dataTransfer.setData("text/plain", t.text));
      li.ondragover = (e) => dragged && (e.preventDefault(), li.setAttribute("data-over", ""));
      li.ondragleave = () => li.removeAttribute("data-over");
      li.ondragend = () => (dragged = null);
      li.ondrop = (e) => (e.preventDefault(), li.removeAttribute("data-over"), dragged && act("todo:move", { id: dragged, before: t.id }));
      return li;
    };
    function draw() {
      // Someone typing in a line should not have it replaced under them.
      if (editing) return void (waiting = true);
      waiting = false;
      const left = state.todos.filter((t) => !t.done).length;
      setText(el.querySelector("header b"), String(left));
      const focus = document.activeElement?.closest?.("li")?.dataset.id, part = document.activeElement?.className;
      // Done ones sink to the bottom, the latest first.
      const sorted = [...state.todos.filter((t) => !t.done), ...state.todos.filter((t) => t.done).sort((a, b) => b.done - a.done)];
      list.replaceChildren(...(sorted.length ? sorted.map(one) : [h(`<p class="empty">Nothing to do. Type below to add something.</p>`)]));
      if (focus) [...list.children].find((l) => l.dataset.id === focus)?.querySelector(`.${part}`)?.focus();
      clear.hidden = left === state.todos.length;
    }
    return { draw };
  },

  timer() {
    const el = h(`<div class="fit timer"><div class="ring">${ring}<div class="in"><b class="time" role="timer"></b><span></span></div></div><div class="presets">${[1, 5, 10, 25, 45].map((m) => `<button class="drop" data-m="${m}">${m}m</button>`).join("")}</div><div class="row"><button class="drop round reset" aria-label="Reset">${ICON.reset}</button><button class="drop round main go"></button><button class="drop more" aria-label="One more minute">+1m</button></div></div>`);
    view.replaceChildren(el);
    el.querySelector(".go").onclick = () => act("timer:toggle");
    el.querySelector(".reset").onclick = () => act("timer:reset");
    el.querySelector(".more").onclick = () => act("timer:add");
    for (const b of el.querySelectorAll("[data-m]")) b.onclick = () => act("timer:set", b.dataset.m * 60_000);
    const time = el.querySelector(".time");
    // Turn the wheel over the time to change it.
    el.querySelector(".ring").addEventListener("wheel", (e) => !me.timer.endsAt && act("timer:set", Math.max(60_000, (Math.round(me.timer.length / 60_000) + (e.deltaY < 0 ? 1 : -1)) * 60_000)), { passive: true });
    return {
      draw() {
        const go = el.querySelector(".go"), on = !!me.timer.endsAt;
        go.innerHTML = on ? ICON.pause : ICON.play;
        go.setAttribute("aria-label", on ? "Pause" : "Start");
      },
      tick() {
        const t = me.timer, left = t.endsAt ? Math.max(0, t.endsAt - Date.now()) : t.left;
        const done = !t.endsAt && t.left === 0;
        el.classList.toggle("done", done);
        setText(time, short(left));
        time.parentElement.parentElement.style.setProperty("--t", left >= 3_600_000 ? 0.2 : 0.27);
        setText(el.querySelector(".in span"), done ? "Time is up" : t.endsAt ? clock(t.endsAt) : t.left < t.length ? "Paused" : "Ready");
        fill(el, left / t.length);
      },
    };
  },

  pomodoro() {
    const el = h(`<div class="fit pomo"><div class="ring">${ring}<div class="in"><b class="time" role="timer"></b><span></span><div class="dots"></div></div></div><div class="about"><h1></h1><p></p><select class="task" aria-label="Working on"></select></div><div class="row"><button class="drop round reset" aria-label="Start this part again">${ICON.reset}</button><button class="drop round main go"></button><button class="drop round skip" aria-label="Skip to the next part">${ICON.skip}</button></div></div>`);
    view.replaceChildren(el);
    el.querySelector(".go").onclick = () => act("pomodoro:toggle");
    el.querySelector(".reset").onclick = () => act("pomodoro:reset");
    el.querySelector(".skip").onclick = () => act("pomodoro:skip");
    const task = el.querySelector(".task");
    task.onchange = () => act("pomodoro:task", task.value || null);
    const NAME = { focus: "Focus", short: "Short break", long: "Long break" };
    return {
      draw() {
        const p = state.pomodoro, on = !!p.endsAt, go = el.querySelector(".go");
        el.dataset.mode = p.mode;
        go.innerHTML = on ? ICON.pause : ICON.play;
        go.setAttribute("aria-label", on ? "Pause" : "Start");
        el.querySelector(".ring").style.setProperty("--t", 0.27);
        setText(el.querySelector(".in span"), NAME[p.mode]);
        setText(el.querySelector("h1"), NAME[p.mode]);
        const d = new Date(), today = p.log[`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`];
        el.querySelector(".about p").innerHTML = `<span>Round ${p.round} of ${p.plan.every}</span>${today ? `<span>${today.minutes} min today</span>` : ""}`;
        el.querySelector(".dots").innerHTML = [...Array(p.plan.every)].map((_, i) => `<i class="${i < p.round - (p.mode === "focus" ? 1 : 0) ? "on" : ""}"></i>`).join("");
        const open = state.todos.filter((t) => !t.done || t.id === p.task);
        task.replaceChildren(new Option("Pick a to-do", ""), ...open.map((t) => new Option(t.text, t.id, false, t.id === p.task)));
        task.hidden = !open.length;
      },
      tick() {
        const p = state.pomodoro, left = p.endsAt ? Math.max(0, p.endsAt - Date.now()) : p.left;
        setText(el.querySelector(".time"), short(left));
        fill(el, left / p.length);
      },
    };
  },
};

// ---------- the panel itself
const pane = glass(panel);
const pin = document.getElementById("pin");
const grip = document.getElementById("grip");
pin.onclick = () => act("widget:pin");
panel.addEventListener("contextmenu", (e) => (e.preventDefault(), act("widget:menu")));
grip.ondblclick = () => act("widget:cycle");
grip.onpointerdown = (e) => {
  if (e.button) return;
  grip.setPointerCapture(e.pointerId);
  act("size:start");
  let asked = false;
  grip.onpointermove = () => {
    if (asked) return;
    asked = true;
    requestAnimationFrame(() => ((asked = false), act("size:move")));
  };
  grip.onpointerup = grip.onpointercancel = () => {
    grip.onpointermove = grip.onpointerup = grip.onpointercancel = null;
    act("size:end");
  };
};

function chime() {
  // Only one panel plays it, however many are open.
  const speaker = state.widgets.find((w) => w.type === "timer" || w.type === "pomodoro") ?? state.widgets[0];
  if (!state.settings.sound || speaker?.id !== panes.id) return;
  const a = new AudioContext();
  [659.3, 880, 1318.5].forEach((f, i) => {
    const o = a.createOscillator(), g = a.createGain(), at = a.currentTime + i * 0.17;
    o.frequency.value = f;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(0.16, at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 1.4);
    o.connect(g).connect(a.destination);
    o.start(at);
    o.stop(at + 1.5);
  });
  setTimeout(() => a.close(), 2500);
}

function use(next) {
  state = next;
  me = state.widgets.find((w) => w.id === panes.id);
  if (!me) return;
  shown ??= KINDS[me.type]();
  pin.setAttribute("aria-pressed", me.pinned);
  pin.title = me.pinned ? "Let other windows cover it" : "Keep on top of other windows";
  pane.settings(state.settings);
  shown.draw?.();
  shown.tick?.();
}
panes.on("state", use);
panes.on("place", pane.place);
panes.on("wallpaper", pane.walls);
panes.on("chime", chime);
panes.on("weather", (w) => ((weather = w), me?.type === "weather" && shown.draw()));
const first = await panes.start();
weather = first.weather;
pane.walls(first.walls);
use(first.state);
(function beat() {
  shown?.tick?.();
  // Just after each second starts, so every clock moves together.
  setTimeout(beat, 1005 - (Date.now() % 1000));
})();
