// Liquid glass. The panel shows the desktop picture that is really behind it, bent near the edges
// the way a thick lens bends it, with light catching the rim.

const RADIUS = 30;
const OUT = 70; // The picture reaches this far past the glass, so the edges have something to bend.

/** How far a point is inside a rounded rectangle, and which way is out. */
function inside(x, y, w, h, r) {
  const qx = Math.abs(x - w / 2) - (w / 2 - r), qy = Math.abs(y - h / 2) - (h / 2 - r);
  const ox = Math.max(qx, 0), oy = Math.max(qy, 0);
  const far = Math.hypot(ox, oy);
  const depth = r - far - Math.min(Math.max(qx, qy), 0);
  let nx, ny;
  if (far > 0) [nx, ny] = [ox / far, oy / far];
  else [nx, ny] = qx > qy ? [1, 0] : [0, 1];
  return [depth, nx * Math.sign(x - w / 2), ny * Math.sign(y - h / 2)];
}

/** A picture whose red and green say how far to push each point sideways and down. */
function lens(w, h, radius, rim) {
  const step = 2;
  const c = document.createElement("canvas");
  c.width = Math.ceil((w + 2 * OUT) / step);
  c.height = Math.ceil((h + 2 * OUT) / step);
  const g = c.getContext("2d");
  const img = g.createImageData(c.width, c.height);
  for (let j = 0, k = 0; j < c.height; j++) for (let i = 0; i < c.width; i++, k += 4) {
    const [depth, nx, ny] = inside(i * step - OUT, j * step - OUT, w, h, radius);
    // Nothing in the middle, and more and more towards the edge, like the side of a rounded lens.
    const t = Math.min(1, Math.max(0, 1 - depth / rim));
    const push = 1 - Math.sqrt(1 - t * t);
    img.data[k] = 128 - nx * push * 127;
    img.data[k + 1] = 128 - ny * push * 127;
    img.data[k + 2] = 128;
    img.data[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c.toDataURL();
}

const SVG = "http://www.w3.org/2000/svg";
const make = (tag, props) => {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(props)) el.setAttribute(k, v);
  return el;
};

export function glass(panel) {
  const wall = panel.querySelector(".wall");
  const svg = make("svg", { width: 0, height: 0, "aria-hidden": "true" });
  svg.style.position = "absolute";
  const filter = make("filter", { id: "lens", filterUnits: "userSpaceOnUse", primitiveUnits: "userSpaceOnUse", x: 0, y: 0, "color-interpolation-filters": "sRGB" });
  const image = make("feImage", { result: "map", preserveAspectRatio: "none", x: 0, y: 0 });
  const blur = make("feGaussianBlur", { in: "SourceGraphic", result: "soft" });
  const bend = make("feDisplacementMap", { in: "soft", in2: "map", xChannelSelector: "R", yChannelSelector: "G" });
  filter.append(image, blur, bend);
  svg.append(filter);
  document.body.append(svg);

  let walls = {}, place = null, settings = { look: "auto", glass: "clear" }, shape = "";
  const small = document.createElement("canvas"); // For measuring how bright the desktop is here.
  small.width = small.height = 12;
  const pictures = new Map();

  function reshape() {
    const { clientWidth: w, clientHeight: h } = panel;
    const now = `${w}x${h}${settings.glass}`;
    if (now === shape || !w || !h) return;
    shape = now;
    const frosted = settings.glass === "frosted";
    for (const el of [filter, image]) {
      el.setAttribute("width", w + 2 * OUT);
      el.setAttribute("height", h + 2 * OUT);
    }
    image.setAttribute("href", lens(w, h, RADIUS, Math.min(34, w / 4, h / 4)));
    blur.setAttribute("stdDeviation", frosted ? 16 : 2.2);
    bend.setAttribute("scale", frosted ? 70 : 104);
    wall.style.filter = `url(#lens) saturate(${frosted ? 1.7 : 1.35})`;
  }

  function look(w) {
    if (settings.look !== "auto") return void (document.documentElement.dataset.ink = settings.look === "light" ? "dark" : "light");
    const img = pictures.get(w.url);
    let bright = 0.2;
    if (img?.complete && img.naturalWidth) {
      const k = img.naturalWidth / w.width;
      const g = small.getContext("2d", { willReadFrequently: true });
      g.fillStyle = w.colour;
      g.fillRect(0, 0, 12, 12);
      g.drawImage(img, (place.x - w.x) * k, (place.y - w.y) * k, panel.clientWidth * k, panel.clientHeight * k, 0, 0, 12, 12);
      const d = g.getImageData(0, 0, 12, 12).data;
      bright = 0;
      for (let i = 0; i < d.length; i += 4) bright += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255 / 144;
    } else if (!w.url) {
      const [r, g, b] = w.colour.match(/\d+/g).map(Number);
      bright = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    }
    // A little slack, so the text does not flicker between black and white while a panel is moved.
    const was = document.documentElement.dataset.ink;
    document.documentElement.dataset.ink = bright > (was === "dark" ? 0.54 : 0.62) ? "dark" : "light";
  }

  let queued = false;
  function draw() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      reshape();
      const w = place && (walls[place.screen] ?? Object.values(walls)[0]);
      if (!w) return;
      const at = panel.getBoundingClientRect();
      const x = place.x + at.x, y = place.y + at.y;
      wall.style.backgroundColor = w.colour;
      if (w.url) {
        if (!pictures.has(w.url)) {
          pictures.clear();
          const img = new Image();
          img.onload = draw;
          img.src = w.url;
          pictures.set(w.url, img);
          wall.style.backgroundImage = `url(${w.url})`;
        }
        wall.style.backgroundSize = `${w.width}px ${w.height}px`;
        wall.style.backgroundRepeat = w.repeat ? "repeat" : "no-repeat";
        wall.style.backgroundPosition = `${w.x - x + OUT}px ${w.y - y + OUT}px`;
      } else wall.style.backgroundImage = "none";
      const keep = place;
      place = { ...place, x, y };
      look(w);
      place = keep;
    });
  }
  new ResizeObserver(draw).observe(panel);
  return {
    place: (p) => ((place = p), draw()),
    walls: (w) => ((walls = w), pictures.clear(), draw()),
    settings: (s) => ((settings = s), (document.documentElement.dataset.glass = s.glass), draw()),
  };
}
