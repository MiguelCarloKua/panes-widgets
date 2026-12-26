import { glass } from "./glass.js";
import { h, ICON, sky, ring, fill, short, setText, setFont, partName } from "./draw.js";
import { pip } from "./pip.js";

const { panes } = window;
const view = document.getElementById("view");
const panel = document.getElementById("panel");
const act = (name, data) => panes.act(name, data).catch((e) => console.error(e));
let state, weather, health, headlines, agenda, me, shown;

const hour12 = () => (state.settings.hours === "auto" ? new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions().hour12 : state.settings.hours === "12");
const clock = (at) => new Date(at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", hour12: hour12() });
const degrees = (c) => `${Math.round(state.settings.units === "f" ? c * 1.8 + 32 : c)}°`;

// Each widget makes its parts once. `draw` runs when something changes and `tick` keeps the time.
const KINDS = {
  clock() {
    let el, face;
    const build = () => {
      face = me.face;
      if (face === "flip") el = h(`<div class="fit flip" role="timer">${["hr", "mn"].map((c) => `<div class="leaf ${c}"><i class="up"><b></b></i><i class="low"><b></b></i><i class="fall up"><b></b></i><i class="fall low"><b></b></i>${c === "hr" ? "<small></small>" : ""}</div>`).join("")}</div>`);
      else if (face === "digital") el = h(`<div class="fit digital"><p class="day"></p><p class="big" role="timer"></p></div>`);
      else {
        const marks = [...Array(60)].map((_, i) => `<path class="${i % 5 ? "minor" : "major"}" d="M50 2v${i % 5 ? 2.2 : 5}" transform="rotate(${i * 6} 50 50)"/>`).join("");
        const numbers = [...Array(12)].map((_, i) => `<text x="${50 + 35.5 * Math.sin(((i + 1) * Math.PI) / 6)}" y="${50 - 35.5 * Math.cos(((i + 1) * Math.PI) / 6)}">${i + 1}</text>`).join("");
        el = h(`<div class="fit clock"><svg class="face" viewBox="0 0 100 100" role="img">${marks}${numbers}<g class="hand hr"><path d="M50 50V42" stroke-width="1.5"/><path d="M50 41V27" stroke-width="4.2"/></g><g class="hand mn"><path d="M50 50V42" stroke-width="1.5"/><path d="M50 41V11" stroke-width="3.4"/></g><circle class="hub" cx="50" cy="50" r="2.6"/><path class="sec" d="M50 60V7"/><circle class="cap" cx="50" cy="50" r="1.7"/></svg><p class="date"><b></b><span></span></p></div>`);
      }
      view.replaceChildren(el);
    };
    const words = (o) => new Date().toLocaleDateString(undefined, o);
    const turnLeaf = (leaf, text) => {
      const was = leaf.dataset.t;
      if (was === text) return;
      leaf.dataset.t = text;
      const [up, low, fallUp, fallLow] = leaf.querySelectorAll("b");
      // The new number waits behind the top half and arrives on the back of the falling one.
      up.textContent = fallLow.textContent = text;
      low.textContent = fallUp.textContent = was ?? text;
      const settle = () => (low.textContent = text);
      if (!was || matchMedia("(prefers-reduced-motion: reduce)").matches) return settle();
      leaf.classList.remove("go");
      void leaf.offsetWidth;
      leaf.classList.add("go");
      setTimeout(() => leaf.dataset.t === text && (settle(), leaf.classList.remove("go")), 640);
    };
    return {
      draw: () => face !== me.face && build(),
      tick() {
        const d = new Date();
        if (face === "flip") {
          turnLeaf(el.querySelector(".hr"), hour12() ? String(d.getHours() % 12 || 12) : String(d.getHours()).padStart(2, "0"));
          turnLeaf(el.querySelector(".mn"), String(d.getMinutes()).padStart(2, "0"));
          setText(el.querySelector("small"), hour12() ? (d.getHours() < 12 ? "AM" : "PM") : "");
          el.setAttribute("aria-label", clock(d));
          return;
        }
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
      pane.dark(false);
    };
    const SHEEN = { clear: ["28 104 214", "104 186 246"], partly: ["44 104 190", "128 180 226"], cloudy: ["74 90 116", "128 144 170"], fog: ["92 102 120", "150 158 172"], drizzle: ["52 78 118", "102 132 172"], rain: ["34 54 92", "78 108 152"], snow: ["78 112 158", "150 178 212"], storm: ["30 30 58", "82 78 124"], night: ["12 18 48", "48 58 112"] };
    return {
      draw() {
        if (!state.settings.city) return message(sky("partly"), "Where are you?", "Choose a city", () => act("gallery:open", "settings"));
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
        const [above, below] = SHEEN[now.day ? now.sky : "night"];
        panel.style.setProperty("--sheen", `linear-gradient(175deg, rgb(${above} / .86), rgb(${below} / .74))`);
        pane.dark(true);
      },
    };
  },

  todo() {
    const el = h(`<div class="fit todo"><header><span>To do</span><b></b></header><button class="plus" aria-label="Add a to-do">${ICON.cross}</button><ul></ul><form class="new"><input aria-label="New to-do" placeholder="Call Ana tomorrow 3pm" maxlength="300"><button class="drop clear" type="button" hidden>Clear done</button></form><div class="sheet" role="dialog" aria-label="Reminder" hidden></div></div>`);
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
    const sheet = el.querySelector(".sheet");
    const local = (ms) => new Date(ms - new Date(ms).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
    /** Covers the list while a reminder is chosen. */
    const remind = (t) => {
      const on = (days, hour) => new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate() + days, hour).getTime();
      const quick = [["In 1 hour", Date.now() + 3_600_000], ...(new Date().getHours() < 18 ? [["This evening", on(0, 19)]] : []), ["Tomorrow, 9:00", on(1, 9)]];
      sheet.innerHTML = `<h2></h2><div class="quick">${quick.map(([n, at]) => `<button class="drop" data-at="${at}">${n}</button>`).join("")}</div><input type="datetime-local" aria-label="Day and time"><select aria-label="Repeat"><option value="">Once</option>${Object.entries(state.every).map(([k, n]) => `<option value="${k}">${n}</option>`).join("")}</select><div class="row"><button class="drop close">${t.at ? "Remove" : "Cancel"}</button><button class="drop main save">Remind me</button></div>`;
      sheet.querySelector("h2").textContent = t.text;
      const when = sheet.querySelector("input"), every = sheet.querySelector("select");
      when.value = local(t.at ?? Math.ceil((Date.now() + 1_800_000) / 1_800_000) * 1_800_000);
      every.value = t.every ?? "";
      const done = (at) => (act("todo:remind", { id: t.id, at, every: every.value || null }), (sheet.hidden = true));
      for (const b of sheet.querySelectorAll("[data-at]")) b.onclick = () => done(Number(b.dataset.at));
      sheet.querySelector(".save").onclick = () => when.value && done(new Date(when.value).getTime());
      sheet.querySelector(".close").onclick = () => (t.at ? done(null) : (sheet.hidden = true));
      sheet.onkeydown = (e) => e.key === "Escape" && (sheet.hidden = true);
      sheet.hidden = false;
      sheet.querySelector(".quick button").focus();
    };
    const whenText = (t) => {
      const d = new Date(t.at), days = Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86_400_000);
      const day = days === 0 ? "" : days === 1 ? "Tomorrow " : days < 7 ? `${d.toLocaleDateString(undefined, { weekday: "short" })} ` : `${d.toLocaleDateString(undefined, { day: "numeric", month: "short" })} `;
      return `${day}${clock(t.at)}${t.every ? `, ${state.every[t.every].toLowerCase()}` : ""}`;
    };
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
      const li = h(`<li><button class="tick" role="checkbox">${ICON.tick}</button><div><span class="what" tabindex="0"></span>${t.at ? `<button class="when">${ICON.bell}<span></span></button>` : ""}</div><button class="bell">${ICON.bell}</button><button class="gone">${ICON.cross}</button></li>`);
      const what = li.querySelector(".what"), tick = li.querySelector(".tick");
      li.dataset.id = t.id;
      li.draggable = !t.done;
      li.toggleAttribute("data-done", !!t.done);
      what.textContent = t.text;
      if (t.at) setText(li.querySelector(".when span"), whenText(t));
      for (const b of li.querySelectorAll(".bell, .when")) {
        b.setAttribute("aria-label", `Reminder for ${t.text}`);
        b.onclick = () => remind(t);
      }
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
          const open = state.shown.filter((x) => !x.done), i = open.findIndex((x) => x.id === t.id);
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
      const later = state.todos.filter((t) => !t.done && t.when === "later").length;
      const parts = [];
      for (const t of state.shown) {
        if (later && !t.done && t.when === "later" && !parts.some((p) => p.className === "part")) parts.push(h(`<p class="part">Later</p>`));
        parts.push(one(t));
      }
      list.replaceChildren(...(parts.length ? parts : [h(`<div class="empty">${ICON.done}<b>All clear</b><span>Add something below. A time in the text becomes a reminder.</span></div>`)]));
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

  buddy() {
    const el = h(`<div class="fit buddy"><div class="who"></div><div class="talk"><p class="say" aria-live="polite"></p><p class="note"></p><div class="row"></div></div><form class="new"><input aria-label="Tell Pip" placeholder="Milk, call mum at 5, pay rent" maxlength="600"><button class="drop round tidy" type="button" title="Tidy the widgets" aria-label="Tidy the widgets">${ICON.tidy}</button></form></div>`);
    view.replaceChildren(el);
    const input = el.querySelector("input"), who = el.querySelector(".who");
    let mood, cheer = 0;
    const face = (m) => m !== mood && ((mood = m), (who.innerHTML = pip(m)));
    el.querySelector("form").onsubmit = (e) => {
      e.preventDefault();
      if (input.value.trim()) act("buddy:tell", input.value);
      input.value = "";
    };
    const joy = () => {
      cheer = Date.now() + 2200;
      face("cheer");
    };
    el.querySelector(".tidy").onclick = () => (joy(), act("tidy"));
    who.onclick = joy;
    // The eyes follow the mouse.
    document.addEventListener("pointermove", (e) => {
      const b = who.getBoundingClientRect(), x = e.clientX - b.x - b.width / 2, y = e.clientY - b.y - b.height / 2, far = Math.max(60, Math.hypot(x, y));
      who.style.setProperty("--x", `${(4 * x) / far}px`);
      who.style.setProperty("--y", `${(3 * y) / far}px`);
    });
    document.documentElement.addEventListener("pointerleave", () => (who.style.removeProperty("--x"), who.style.removeProperty("--y")));
    let finished = null;
    return {
      draw() {
        const p = state.pip, count = state.todos.filter((t) => t.done).length;
        if (finished !== null && count > finished) joy();
        finished = count;
        if (Date.now() > cheer) face(p.mood);
        setText(el.querySelector(".say"), p.say);
        setText(el.querySelector(".note"), p.note ?? "");
        el.querySelector(".row").replaceChildren(...p.buttons.map(([name, what, data], i) => {
          const b = h(`<button class="drop ${i ? "" : "main"}"></button>`);
          b.textContent = name;
          b.onclick = () => act(what, data);
          return b;
        }));
      },
      tick: () => Date.now() > cheer && face(state.pip.mood),
    };
  },

  computer() {
    const el = h(`<div class="fit computer"></div>`);
    view.replaceChildren(el);
    const past = {};
    let made = "", at = 0;
    const size = (n) => (n >= 1e12 ? `${(n / 1e12).toFixed(1)} TB` : n >= 1e9 ? `${(n / 1e9).toFixed(n < 1e10 ? 1 : 0)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.round(n / 1000)} KB`);
    const cell = (d) => ({ key: `dev:${d.id}`, name: d.name, icon: ICON[d.kind] ?? ICON.other, bolt: d.charging, v: d.percent ?? d.rough, unit: "%", said: d.word, sub: d.word ?? `${d.percent}%`, note: d.charging ? "Charging" : "Battery left", tone: "cell" });
    /** Everything this computer tells, by name. */
    const parts = (x) => {
      const all = {
        cpu: { name: "CPU", v: x.cpu, unit: "%", sub: x.cpuTemp !== null ? degrees(x.cpuTemp) : "", hot: x.cpuTemp > 90 ? 2 : x.cpuTemp > 80 ? 1 : 0, note: x.cpuName.replace(/\((?:R|TM)\)|\bCPU\b|\d+-Core Processor|@.*$/g, "").replace(/\s+/g, " ").trim(), line: true },
        gpu: x.gpu === null && x.gpuTemp === null ? null : { name: "GPU", v: x.gpu, unit: "%", sub: x.gpuTemp !== null ? degrees(x.gpuTemp) : "", hot: x.gpuTemp > 90 ? 2 : x.gpuTemp > 80 ? 1 : 0, note: x.gpuName ?? "", line: true },
        memory: { name: "Memory", v: (100 * x.used) / x.memory, unit: "%", sub: size(x.used), note: `of ${size(x.memory)}`, line: true },
        disk: x.disk && { name: "Disk", v: 100 - (100 * x.disk.free) / x.disk.total, unit: "%", sub: `${size(x.disk.free)} free`, note: `of ${size(x.disk.total)}`, high: [88, 95] },
        network: x.down === null ? null : { name: "Network", v: null, big: `${size(x.down)}/s`, sub: `${size(x.up)}/s up`, note: "down", line: true, raw: x.down },
        battery: x.battery && { name: "This computer", icon: ICON.laptop, bolt: x.battery.charging, v: x.battery.percent, unit: "%", sub: `${x.battery.percent}%`, note: x.battery.charging ? "Plugged in" : "Battery left", tone: "cell" },
      };
      for (const [k, p] of Object.entries(all)) if (p) p.key = k;
      return all;
    };
    const chosen = (x) => {
      const all = parts(x), here = x.devices.map(cell);
      if (!me.show) return [all.cpu, all.gpu, all.memory, all.disk].filter(Boolean);
      const out = me.show.flatMap((k) => {
        if (k === "devices") return here.length ? here : [];
        if (!k.startsWith("dev:")) return all[k] ?? { key: k, name: state.parts[k], v: null, sub: "Not available", off: true };
        const known = state.devices[k.slice(4)];
        return here.find((d) => d.key === k) ?? { key: k, name: known?.name ?? "Device", icon: ICON[known?.kind] ?? ICON.other, v: null, sub: "Not connected", note: "Turn it on to see its battery", off: true, tone: "cell" };
      });
      return [...new Map(out.map((p) => [p.key, p])).values()];
    };
    const level = (p) => (p.tone === "cell" ? (p.v === null ? "" : p.v <= 15 && !p.bolt ? "high" : p.v <= 30 && !p.bolt ? "warm" : "") : p.hot === 2 || p.v > (p.high?.[1] ?? 92) ? "high" : p.hot === 1 || p.v > (p.high?.[0] ?? 78) ? "warm" : "");
    const GRAPH = `<svg class="past" viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true"><path class="area"/><path class="top"/></svg>`;
    const graph = (d, p) => {
      const line = past[p.key], svg = d.querySelector(".past");
      if (!line || !svg) return;
      const most = p.raw === undefined ? 100 : Math.max(50_000, ...line);
      const dots = line.map((y, i) => `${((i + 60 - line.length) * 100) / 59} ${(23 - (y * 22) / most).toFixed(1)}`);
      svg.querySelector(".top").setAttribute("d", `M${dots.join("L")}`);
      svg.querySelector(".area").setAttribute("d", `M${dots.join("L")}L100 24L${dots[0].split(" ")[0]} 24Z`);
    };
    return {
      draw() {
        const x = health;
        if (!x) return;
        const list = chosen(x);
        // Only new numbers move the lines on.
        if (x.at !== at && !x.only) {
          at = x.at;
          for (const p of Object.values(parts(x))) if (p?.line) {
            (past[p.key] ??= []).push(p.raw ?? p.v ?? 0);
            if (past[p.key].length > 60) past[p.key].shift();
          }
        }
        const one = list.length === 1 && me.show;
        const key = `${one ? "one " : ""}${list.map((p) => p.key + p.off).join()}`;
        if (key !== made) {
          made = key;
          el.classList.toggle("single", !!one);
          el.dataset.many = list.length;
          if (!list.length) el.innerHTML = `<div class="nobody">${ICON.mouse}<b>No batteries found</b><span>Bluetooth devices, Xbox controllers and Logitech show up here once they are on.</span></div>`;
          else if (one) el.innerHTML = `<div class="ring">${ring}<div class="in"><i></i><b></b></div></div><div class="facts"><h1></h1><p></p><span></span></div>${GRAPH}`;
          else el.innerHTML = `<div class="dials">${list.map((p) => `<div class="dial" data-n="${p.key}"><div class="ring">${ring}<div class="in"><b></b></div></div><p><b></b><span></span></p>${GRAPH}</div>`).join("")}</div>${me.show ? "" : `<div class="lines"></div><p class="hint" hidden></p>`}`;
        }
        if (!list.length) return;
        const number = (p) => (p.said ? p.said : p.v === null ? (p.big ? "" : "?") : String(Math.round(p.v)));
        if (one) {
          const p = list[0], ringed = p.key !== "network";
          el.dataset.n = p.key;
          el.dataset.tone = p.tone ?? "";
          el.dataset.level = level(p);
          el.toggleAttribute("data-off", !!p.off);
          el.querySelector(".ring").hidden = !ringed;
          el.querySelector(".past").toggleAttribute("data-none", !p.line);
          fill(el, (p.v ?? 0) / 100);
          const icon = p.icon ? (p.bolt ? ICON.bolt : p.icon) : "", i = el.querySelector(".in i");
          if (i.dataset.p !== icon) (i.dataset.p = icon, i.innerHTML = icon);
          el.querySelector(".in b").classList.toggle("word", !!p.said);
          el.querySelector(".in b").innerHTML = p.off ? "" : p.said ? p.said : `${number(p)}<small>%</small>`;
          setText(el.querySelector("h1"), p.name);
          setText(el.querySelector(".facts p"), p.big ? `${p.big} ${p.note}` : p.tone === "cell" && !p.off ? p.note : p.sub);
          setText(el.querySelector(".facts span"), p.big ? p.sub : p.tone === "cell" && !p.off ? "" : p.note ?? "");
          graph(el, p);
          return;
        }
        for (const p of list) {
          const d = el.querySelector(`[data-n="${p.key}"]`), b = d.querySelector(".in b"), icon = p.icon ? (p.bolt ? ICON.bolt : p.icon) : "";
          fill(d, (p.v ?? 0) / 100);
          if (icon) {
            if (b.dataset.p !== icon) (b.dataset.p = icon, b.innerHTML = icon);
          } else setText(b, p.big ? "" : number(p));
          setText(d.querySelector("p b"), p.name);
          setText(d.querySelector("p span"), p.big ?? p.sub);
          d.dataset.level = level(p);
          d.dataset.tone = p.tone ?? "";
          d.toggleAttribute("data-off", !!p.off);
          d.querySelector(".past").toggleAttribute("data-none", !p.line);
          graph(d, p);
        }
        const lines = el.querySelector(".lines"), hint = el.querySelector(".hint");
        if (!lines) return;
        const rows = [x.down !== null && ["Network", `${size(x.down)}/s down, ${size(x.up)}/s up`], x.battery && ["Battery", `${x.battery.percent}%${x.battery.charging ? ", plugged in" : ""}`], ...x.devices.map((d) => [d.name, `${d.word ?? `${d.percent}%`}${d.charging ? ", charging" : ""}`]), Number.isFinite(x.zone) && x.cpuTemp === null && ["Main board", degrees(x.zone)]].filter(Boolean);
        if (lines.children.length !== rows.length) lines.innerHTML = rows.map(() => "<p><span></span><b></b></p>").join("");
        rows.forEach(([a, b], i) => (setText(lines.children[i].firstChild, a), setText(lines.children[i].lastChild, b)));
        hint.hidden = x.cpuTemp !== null || rows.length > 3;
        setText(hint, "For the CPU temperature, keep Core Temp or LibreHardwareMonitor open.");
      },
    };
  },

  calendar() {
    const el = h(`<div class="fit cal"><div class="date"><b></b><strong></strong></div><section class="month"><header><h1></h1><button class="drop round back" aria-label="Month before">${ICON.next}</button><button class="drop round on" aria-label="Month after">${ICON.next}</button></header><div class="grid" role="group"></div></section><section class="list"></section></div>`);
    view.replaceChildren(el);
    const DAY = 86_400_000;
    const midnight = (ms) => new Date(ms).setHours(0, 0, 0, 0);
    const later = (ms, days) => {
      const d = new Date(ms);
      return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime();
    };
    // Which day is looked at. null is today, and moves on by itself at midnight.
    let day = null, month = 0, was = "";
    const colour = (e) => state.calendars.find((c) => c.id === e.calendar)?.colour ?? "#4aa3ff";
    const of = (from) => agenda.events.filter((e) => e.start < later(from, 1) && (e.end > from || e.start === from));
    const wait = (e) => {
      const min = Math.ceil((e.start - Date.now()) / 60_000);
      return min <= 0 ? "Now" : min < 60 ? `In ${min} min` : min < 720 && midnight(e.start) === midnight(Date.now()) ? `In ${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}` : "";
    };
    const time = (e) => (e.allDay ? "All day" : e.end === e.start ? clock(e.start) : midnight(e.start) !== midnight(e.end - 1) ? `${clock(e.start)} to ${new Date(e.end).toLocaleDateString(undefined, { weekday: "short" })} ${clock(e.end)}` : new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", hour12: hour12() }).formatRange(e.start, e.end));
    const one = (e) => {
      const li = h(`<div class="event"><i></i><div><b></b><span></span></div>${e.join && e.end > Date.now() && e.start - Date.now() < DAY ? `<button class="drop join">${ICON.video}<span>Join</span></button>` : ""}</div>`);
      li.style.setProperty("--c", colour(e));
      li.toggleAttribute("data-over", e.end <= Date.now() && !e.allDay);
      setText(li.querySelector("b"), e.title);
      const near = e.start > Date.now() - 1 ? wait(e) : !e.allDay && e.end > Date.now() ? "Now" : "";
      li.querySelector("span").innerHTML = near ? `<em></em> ` : "";
      if (near) setText(li.querySelector("em"), near);
      li.querySelector("span").append(time(e));
      li.title = [e.title, time(e), e.place].filter(Boolean).join("\n");
      li.querySelector("button")?.setAttribute("aria-label", `Join ${e.title}`);
      li.querySelector("button")?.addEventListener("click", () => act("event:join", e.id));
      return li;
    };
    const head = (text) => {
      const p = h("<p class=\"head\"></p>");
      p.textContent = text;
      return p;
    };
    const dayName = (ms) => {
      const n = Math.round((ms - midnight(Date.now())) / DAY);
      return n === 0 ? "Today" : n === 1 ? "Tomorrow" : new Date(ms).toLocaleDateString(undefined, { weekday: innerWidth < 292 ? "short" : "long", day: "numeric", month: "short" });
    };
    const go = (n) => ((month += n), (day = null), draw());
    el.querySelector(".back").onclick = () => go(-1);
    el.querySelector(".on").onclick = () => go(1);
    el.querySelector("h1").onclick = () => ((month = 0), (day = null), draw());
    function draw() {
      const now = Date.now(), today = midnight(now), d = new Date(today);
      setText(el.querySelector(".date b"), d.toLocaleDateString(undefined, { weekday: "long" }));
      setText(el.querySelector(".date strong"), String(d.getDate()));
      // The month, starting on the day the person's country starts a week.
      const first = new Date(d.getFullYear(), d.getMonth() + month, 1), start = new Intl.Locale(navigator.language).getWeekInfo?.().firstDay % 7 || 0;
      setText(el.querySelector("h1"), first.toLocaleDateString(undefined, { month: "long", ...(first.getFullYear() !== d.getFullYear() && { year: "numeric" }) }));
      const from = later(first.getTime(), -((first.getDay() - start + 7) % 7)), weeks = Math.ceil(((first.getDay() - start + 7) % 7 + new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()) / 7);
      const grid = el.querySelector(".grid"), focus = document.activeElement?.dataset?.day;
      grid.replaceChildren(...[...Array(7)].map((_, i) => h(`<span>${new Date(later(from, i)).toLocaleDateString(undefined, { weekday: "narrow" })}</span>`)), ...[...Array(weeks * 7)].map((_, i) => {
        const at = later(from, i), x = new Date(at), colours = [...new Set(of(at).map(colour))].slice(0, 3);
        const b = h(`<button data-day="${at}">${x.getDate()}<i>${colours.map((c) => `<u style="background:${c}"></u>`).join("")}</i></button>`);
        b.toggleAttribute("data-other", x.getMonth() !== first.getMonth());
        b.toggleAttribute("data-today", at === today);
        b.setAttribute("aria-pressed", at === day);
        b.setAttribute("aria-label", `${x.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}, ${of(at).length} events`);
        b.onclick = () => ((day = day === at ? null : at), draw());
        return b;
      }));
      if (focus) grid.querySelector(`[data-day="${focus}"]`)?.focus();
      const list = el.querySelector(".list"), keep = list.scrollTop;
      const nothing = (text, button, job) => {
        const n = h(`<div class="none"><span></span>${button ? `<button class="drop">${button}</button>` : ""}</div>`);
        setText(n.querySelector("span"), text);
        n.querySelector("button")?.addEventListener("click", job);
        return n;
      };
      if (!state.calendars.length) return void list.replaceChildren(nothing("Your events go here.", "Add calendar", () => act("gallery:open", "settings:calendar")));
      if (!agenda.loaded) return void list.replaceChildren(nothing("Loading your calendar"));
      const out = [];
      if (day !== null) {
        const all = of(day);
        out.push(head(dayName(day)), ...(all.length ? all.map(one) : [nothing("Nothing planned.")]));
      } else {
        // What is over today is left out, then the days after are shown until there is enough.
        const rest = of(today).filter((e) => e.allDay || e.end > now);
        out.push(...(rest.length ? rest.map(one) : [nothing(of(today).length ? "Nothing more today." : "Nothing today.")]));
        for (let i = 1, n = rest.length; i < 60 && n < 12; i++) {
          const at = later(today, i), more = of(at).filter((e) => e.start >= at);
          if (more.length) out.push(head(dayName(at)), ...more.map(one));
          n += more.length;
        }
      }
      if (agenda.problem) out.push(nothing("The calendar could not be reached just now, so this may be out of date."));
      list.replaceChildren(...out);
      list.scrollTop = keep;
    }
    return {
      draw,
      tick() {
        const minute = new Date().toDateString() + new Date().getMinutes();
        if (minute !== was) (was = minute, draw());
      },
    };
  },

  news() {
    const el = h(`<div class="fit news"><header><span>News</span><button class="next" aria-label="Next story">${ICON.next}</button></header><div class="stories"></div></div>`);
    view.replaceChildren(el);
    const box = el.querySelector(".stories"), next = el.querySelector(".next");
    let first = 0, turned = Date.now(), shownAt = null;
    const ago = (at) => {
      const m = Math.max(0, Math.round((Date.now() - at) / 60_000));
      return !at ? "" : m < 1 ? "now" : m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`;
    };
    const small = () => innerHeight < 232;
    const message = (text, button, job) => {
      const m = h(`<div class="nothing"><p>${text}</p>${button ? `<button class="drop">${button}</button>` : ""}</div>`);
      m.querySelector("button")?.addEventListener("click", job);
      box.replaceChildren(m);
    };
    const draw = () => {
      next.hidden = !headlines?.stories?.length;
      if (!state.settings.news.on.length && !state.settings.news.own.length) return message("Choose what you like to read.", "Choose news", () => act("gallery:open", "settings:news"));
      if (headlines?.problem) return message("The news could not be loaded. It tries again every 15 minutes.");
      if (!headlines) return message("Loading the news");
      if (headlines.at !== shownAt) (first = 0, shownAt = headlines.at);
      const all = headlines.stories, some = [...all.slice(first), ...all.slice(0, first)];
      const keep = box.scrollTop;
      // The big one is the first that has a picture, so the top never looks empty.
      const lead = small() ? 0 : Math.max(0, some.slice(0, 4).findIndex((s) => s.image));
      box.replaceChildren(...[some[lead], ...some.filter((_, i) => i !== lead)].map((s, i) => {
        const b = h(`<button class="story ${i ? "" : "lead"}">${s.image ? `<img alt="">` : ""}<div><b></b><span></span></div></button>`);
        if (s.image) b.querySelector("img").src = s.image;
        setText(b.querySelector("b"), s.title);
        setText(b.querySelector("span"), [s.from, ago(s.at)].filter(Boolean).join(", "));
        b.title = s.title;
        b.onclick = () => act("news:open", s.link);
        return b;
      }));
      box.scrollTop = keep;
    };
    const turn = () => {
      if (!headlines?.stories?.length) return;
      first = (first + 1) % headlines.stories.length;
      turned = Date.now();
      box.scrollTop = 0;
      draw();
    };
    next.onclick = turn;
    let was = null;
    return {
      draw,
      tick() {
        // A small one shows one story at a time and moves on by itself, unless the mouse is on it.
        if (small() && Date.now() - turned > 15_000 && !document.body.matches(":hover")) turn();
        else if (was !== small()) draw();
        was = small();
      },
    };
  },
};

// ---------- the panel itself
const pane = glass(panel);
const pin = document.getElementById("pin"), away = document.getElementById("away");
pin.onclick = () => act("widget:pin");
away.onclick = () => act("widget:remove");
panel.addEventListener("contextmenu", (e) => (e.preventDefault(), act("widget:menu")));

panel.addEventListener("pointerdown", (e) => {
  if (e.button || e.target.closest("button, input, select, li, .sheet, .who")) return;
  // A click is not a move, so it starts after a few pixels.
  const { screenX: x, screenY: y } = e;
  const wait = (m) => {
    if (Math.hypot(m.screenX - x, m.screenY - y) < 4) return;
    stop();
    follow(e, panel, () => {}, (free) => act("move:step", free), () => act("move:end"));
  };
  const stop = () => (removeEventListener("pointermove", wait), removeEventListener("pointerup", stop));
  act("move:start");
  addEventListener("pointermove", wait);
  addEventListener("pointerup", stop);
});

/** Follows the mouse until the button is let go, asking for one step for each frame. */
function follow(e, el, start, step, end) {
  el.setPointerCapture(e.pointerId);
  start();
  let asked = false;
  el.onpointermove = (m) => {
    if (asked) return;
    asked = true;
    const { altKey } = m;
    requestAnimationFrame(() => ((asked = false), el.onpointermove && step(altKey)));
  };
  el.onpointerup = el.onpointercancel = el.onlostpointercapture = () => {
    el.onpointermove = el.onpointerup = el.onpointercancel = el.onlostpointercapture = null;
    end();
  };
}
for (const side of ["n", "s", "e", "w", "ne", "nw", "se", "sw"]) {
  const edge = document.body.appendChild(h(`<div class="edge ${side}"></div>`));
  edge.onpointerdown = (e) => !e.button && follow(e, edge, () => act("size:start", side), (free) => act("size:move", free), () => act("size:end"));
  edge.ondblclick = () => act("widget:cycle");
}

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
  pane.style(me.style ?? state.settings.style);
  setFont(state.settings.font);
  const kind = me.show?.length === 1 ? partName(state, me.show[0]) : state.types[me.type].name;
  away.setAttribute("aria-label", `Remove ${kind}`);
  shown.draw?.();
  shown.tick?.();
}
panes.on("state", use);
panes.on("place", pane.place);
panes.on("wallpaper", pane.walls);
panes.on("chime", chime);
panes.on("calendar", (a) => ((agenda = a), me?.type === "calendar" && shown.draw()));
panes.on("news", (n) => ((headlines = n), me?.type === "news" && shown.draw()));
panes.on("health", (x) => ((health = x), me?.type === "computer" && shown.draw()));
panes.on("weather", (w) => ((weather = w), me?.type === "weather" && shown.draw()));
const first = await panes.start();
weather = first.weather;
health = first.health;
headlines = first.news;
agenda = first.calendar;
pane.walls(first.walls);
use(first.state);
(function beat() {
  shown?.tick?.();
  // Just after each second starts, so every clock moves together.
  setTimeout(beat, 1005 - (Date.now() % 1000));
})();
