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
