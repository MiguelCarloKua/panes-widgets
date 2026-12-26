// Finds the desktop picture, so the glass can show what is really behind it.
// Windows' own blur turns off whenever a window is not selected, and a widget almost never is.
const { nativeImage } = require("electron");
const { execFile } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { placeWallpaper } = require("./logic.cjs");

const ask = (key, name) =>
  new Promise((done) => execFile("reg", ["query", key, "/v", name], { windowsHide: true }, (e, out) => done(e ? "" : (out.match(/REG_\w+\s+(.*)/)?.[1].trim() ?? ""))));

const themes = () => path.join(process.env.APPDATA ?? "", "Microsoft/Windows/Themes");

async function settings() {
  if (process.env.PANES_WALLPAPER) return { files: [process.env.PANES_WALLPAPER], style: "10", tile: false, colour: "rgb(20,24,40)" };
  if (process.platform !== "win32") return { files: [], style: "10", tile: false, colour: "rgb(38,52,92)" };
  const desk = "HKCU\\Control Panel\\Desktop";
  const [style, tile, chosen, colour] = await Promise.all([ask(desk, "WallpaperStyle"), ask(desk, "TileWallpaper"), ask(desk, "WallPaper"), ask("HKCU\\Control Panel\\Colors", "Background")]);
  // Windows keeps its own copy of the picture in use, and one for each screen when they differ.
  const own = [0, 1, 2, 3].map((n) => path.join(themes(), `Transcoded_00${n}`));
  const files = chosen ? [...(own.some(fs.existsSync) ? own : []), path.join(themes(), "TranscodedWallpaper"), chosen] : [];
  return { files, style: style || "10", tile: tile === "1", colour: /^\d+ \d+ \d+$/.test(colour) ? `rgb(${colour.replaceAll(" ", ",")})` : "rgb(0,0,0)" };
}

/** One entry for each screen: the picture, where it sits, and the colour around it. */
async function read(displays) {
  const { files, style, tile, colour } = await settings();
  const own = files.filter((f) => /Transcoded_00\d$/.test(f));
  const rest = files.filter((f) => !own.includes(f));
  const seen = new Map();
  const load = (file) => {
    if (!seen.has(file)) {
      const img = fs.existsSync(file) ? nativeImage.createFromBuffer(fs.readFileSync(file)) : nativeImage.createEmpty();
      seen.set(file, img.isEmpty() ? null : img);
    }
    return seen.get(file);
  };
  const out = {};
  displays.forEach((d, i) => {
    const img = [own[i], ...rest].filter(Boolean).map(load).find(Boolean);
    const size = img?.getSize();
    if (!size) return void (out[d.id] = { colour, url: null });
    const at = placeWallpaper(style, tile, size, { ...d.size, scale: d.scaleFactor });
    // The glass blurs it anyway, so half the detail is plenty and keeps every widget light.
    const width = Math.min(size.width, Math.round(tile ? size.width : Math.max(960, at.width * 0.75)));
    out[d.id] = { colour, url: `data:image/jpeg;base64,${img.resize({ width, quality: "good" }).toJPEG(86).toString("base64")}`, ...at };
  });
  return out;
}

/** Calls back when the picture changes, including slideshows. */
function watch(changed) {
  let wait;
  const soon = () => {
    clearTimeout(wait);
    wait = setTimeout(changed, 900);
  };
  try {
    if (process.platform === "win32") fs.watch(themes(), soon);
  } catch {
    // It is read again when the screens change or the app starts.
  }
}
module.exports = { read, watch };
