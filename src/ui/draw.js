// Small pictures and helpers shared by the widgets.
export const h = (html) => {
  const t = document.createElement("template");
  t.innerHTML = html;
  return t.content.firstElementChild;
};
const icon = (d) => `<svg viewBox="0 0 20 20" aria-hidden="true">${d}</svg>`;
const line = 'fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"';
export const ICON = {
  play: icon('<path d="M6 3.6v12.8c0 .7.8 1.1 1.4.7l9.6-6.4c.5-.3.5-1.1 0-1.4L7.4 2.9C6.8 2.5 6 2.9 6 3.6Z" fill="currentColor"/>'),
  pause: icon('<rect x="4.5" y="3" width="4" height="14" rx="1.4" fill="currentColor"/><rect x="11.5" y="3" width="4" height="14" rx="1.4" fill="currentColor"/>'),
  reset: icon(`<path d="M4 4v4.5h4.5M4.6 8.5a6.3 6.3 0 1 1-.5 3.5" ${line}/>`),
  skip: icon('<path d="M3.5 4v12c0 .6.7 1 1.2.6l8.3-6c.4-.3.4-.9 0-1.2l-8.3-6C4.2 3 3.5 3.4 3.5 4Z" fill="currentColor"/><rect x="14" y="3.2" width="2.8" height="13.6" rx="1.2" fill="currentColor"/>'),
  tick: icon(`<path d="M4 10.5 8.2 15 16 5.5" ${line}/>`),
  bell: icon(`<path d="M10 3a4.6 4.6 0 0 0-4.6 4.600c0 4-1.9 5.4-1.9 5.400h13s-1.9-1.4-1.9-5.400A4.6 4.6 0 0 0 10 3ZM8.3 16.200a2 2 0 0 0 3.4 0" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>`),
  tidy: icon('<g fill="currentColor"><rect x="3" y="3" width="6" height="6" rx="1.8"/><rect x="11" y="3" width="6" height="6" rx="1.8"/><rect x="3" y="11" width="14" height="6" rx="1.8"/></g>'),
  done: `<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21" fill="var(--green)" opacity=".22"/><path d="m15 24.5 6.5 6.500L34 17.5" fill="none" stroke="var(--green)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  mouse: icon(`<rect x="5" y="2.5" width="10" height="15" rx="5" ${line}/><path d="M10 5.500v2.5" ${line}/>`),
  keyboard: icon(`<rect x="1.8" y="5" width="16.4" height="10.5" rx="2.5" ${line}/><path d="M5.5 8.500h.1M8.5 8.500h.1M11.5 8.500h.1M14.5 8.500h.1M7 12h6" ${line}/>`),
  headset: icon(`<path d="M3.5 12V10a6.5 6.5 0 0 1 13 0v2" ${line}/><rect x="2.5" y="11" width="3.8" height="6" rx="1.8" fill="currentColor"/><rect x="13.7" y="11" width="3.8" height="6" rx="1.8" fill="currentColor"/>`),
  pad: icon(`<path d="M6 5.500h8c2.5 0 4 4 4 7 0 2-1 3-2.2 3-1.6 0-2-2.5-3.8-2.500H8c-1.8 0-2.2 2.5-3.8 2.500C3 15.5 2 14.5 2 12.500c0-3 1.5-7 4-7Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M6.8 8v2.400M5.6 9.200H8M13 9.200h.1" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>`),
  pen: icon(`<path d="M13.5 3.500l3 3L7 16l-4 1 1-4Z" ${line}/>`),
  phone: icon(`<rect x="5.5" y="2" width="9" height="16" rx="2.5" ${line}/>`),
  laptop: icon(`<rect x="4" y="4" width="12" height="8.5" rx="1.8" ${line}/><path d="M2 15.800h16" ${line}/>`),
  other: icon(`<rect x="2.5" y="6" width="13" height="8" rx="2.2" ${line}/><path d="M18 9v2" ${line}/>`),
  bolt: icon('<path d="M11.5 1.5 4 11.500h5L8 18.500l8-10.500h-5.200Z" fill="currentColor"/>'),
  video: icon(`<rect x="2" y="5" width="11" height="10" rx="2.6" fill="currentColor"/><path d="m14 9 4-2.600v7.200L14 11Z" fill="currentColor"/>`),
  next: icon(`<path d="m8 4.5 5.5 5.500L8 15.5" ${line}/>`),
  cross: icon(`<path d="M4 4l12 12M16 4 4 16" ${line}/>`),
};
const sun = (cx, cy, r) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#ffcc33"/>${[...Array(8)].map((_, i) => `<path d="M${cx} ${cy - r - 2.6}v-3.2" stroke="#ffcc33" stroke-width="2.6" stroke-linecap="round" transform="rotate(${i * 45} ${cx} ${cy})"/>`).join("")}`;
const moon = (x, y, s) => `<path transform="translate(${x} ${y}) scale(${s})" d="M12 2A10 10 0 1 0 22 14 8.5 8.5 0 0 1 12 2Z" fill="#ffe9a8"/>`;
const cloud = (dy = 0, c = "#fff", dark = "#d5deec") => `<g transform="translate(0 ${dy})"><path d="M11 29a7 7 0 0 1-.6-14A10 10 0 0 1 29.5 12.6 8.3 8.3 0 0 1 30 29Z" fill="${c}"/><path d="M11 29a7 7 0 0 1-6.5-4.5c8 2.5 24 2.5 32.6-1.3A8.3 8.3 0 0 1 30 29Z" fill="${dark}"/></g>`;
const drops = (n, len, colour) => [...Array(n)].map((_, i) => `<path d="M${13 + (i * 17) / (n - 1)} 30l-1.8 ${len}" stroke="${colour}" stroke-width="2.6" stroke-linecap="round"/>`).join("");
/** A coloured picture of the sky. */
export const sky = (name, day = true) => {
  const lamp = day ? sun : (x, y, r) => moon(x - r - 3, y - r - 3, (r + 3) / 12);
  const inside = {
    clear: () => (day ? sun(20, 20, 8.5) : moon(7, 7, 1.08)),
    partly: () => `${lamp(27, 12, 6)}${cloud(4)}`,
    cloudy: () => `<g opacity=".6" transform="translate(9 -4) scale(.8)">${cloud()}</g>${cloud(4)}`,
    fog: () => `${cloud(-3)}${[29, 34].map((y, i) => `<path d="M${8 + i * 4} ${y}h${24 - i * 5}" stroke="#d5deec" stroke-width="2.6" stroke-linecap="round"/>`).join("")}`,
    drizzle: () => `${cloud(-3)}${drops(3, 3.5, "#6cc3ff")}`,
    rain: () => `${cloud(-3, "#eef2f8", "#b9c6da")}${drops(4, 7, "#49b0ff")}`,
    snow: () => `${cloud(-3)}${[13, 20.5, 28].map((x, i) => `<circle cx="${x}" cy="${i % 2 ? 36 : 32}" r="2.2" fill="#fff"/>`).join("")}`,
    storm: () => `${cloud(-3, "#dfe6f1", "#a4b2c8")}<path d="M21 25l-6 8h5l-2 6 8-9h-5l3-5Z" fill="#ffcc33"/>`,
  };
  return `<svg viewBox="0 0 40 40" aria-hidden="true">${(inside[name] ?? inside.cloudy)()}</svg>`;
};
export const ring = `<svg viewBox="0 0 100 100" aria-hidden="true"><circle class="track" cx="50" cy="50" r="46"/><circle class="bar" cx="50" cy="50" r="46" pathLength="100" stroke-dasharray="100 100"/></svg>`;
export const fill = (el, part) => {
  const bar = el.querySelector(".bar");
  bar.style.strokeDashoffset = String(100 - 100 * Math.min(1, Math.max(0, part)));
  bar.style.visibility = part > 0.002 ? "" : "hidden";
};
/** "4:05" or "1:04:05". Rounds up, so a new 10-minute timer says 10:00 and the last second is 0:01. */
export const short = (ms) => {
  const s = Math.ceil(ms / 1000);
  const two = (n) => String(n).padStart(2, "0");
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
};
export const setText = (el, text) => el.textContent !== text && (el.textContent = text);
/** What a computer widget is called when it shows one thing. */
export const partName = (state, key) => (key.startsWith("dev:") ? (state.devices[key.slice(4)]?.name ?? "Device") : state.parts[key]);
export const setFont = (name) => (name ? document.documentElement.style.setProperty("--font", `"${name}"`) : document.documentElement.style.removeProperty("--font"));
