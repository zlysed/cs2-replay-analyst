// Waffen- und Granatensymbole aus der CS2-Installation. Ohne CS2 stehen dort kurze Namen.
import { api } from "./ui.js";

const FONT = '"Schibsted Grotesk", "Segoe UI", sans-serif', H = 72; // Höhe der vorgezeichneten Symbole
const UTIL = new Set(["flashbang", "smokegrenade", "hegrenade", "molotov", "incendiary", "decoy", "c4", "defuser", "taser"]);
const SHORT = { ak47: "AK-47", m4a1: "M4A4", m4a1_silencer: "M4A1-S", awp: "AWP", ssg08: "Scout", deagle: "Deagle", usp_silencer: "USP-S", hkp2000: "P2000", glock: "Glock", famas: "FAMAS", galilar: "Galil",
  p250: "P250", fiveseven: "Five-7", tec9: "Tec-9", cz75a: "CZ75", elite: "Dualies", revolver: "R8", aug: "AUG", sg556: "SG 553", scar20: "SCAR", g3sg1: "G3SG1", mac10: "MAC-10", mp9: "MP9", mp7: "MP7", mp5sd: "MP5", ump45: "UMP",
  p90: "P90", bizon: "Bizon", nova: "Nova", xm1014: "XM", mag7: "MAG-7", sawedoff: "Sawed", m249: "M249", negev: "Negev", taser: "Zeus", knife: "Knife", knife_t: "Knife",
  flashbang: "F", smokegrenade: "S", hegrenade: "H", molotov: "M", incendiary: "M", decoy: "D", c4: "C4", defuser: "Kit", inferno: "M" };
const art = {}; // Name -> { white, ink, ratio }

/** Zeichnet jedes Symbol einmal vor, ohne leeren Rand. */
function prepare(name, text) {
  const img = new Image();
  img.onload = () => {
    const w = Math.max(1, Math.round((img.naturalWidth / img.naturalHeight) * H)), c = Object.assign(document.createElement("canvas"), { width: w, height: H }), x = c.getContext("2d", { willReadFrequently: true });
    x.drawImage(img, 0, 0, w, H);
    const p = x.getImageData(0, 0, w, H).data;
    let l = w, r = 0, top = H, low = 0;
    for (let i = 3; i < p.length; i += 4) if (p[i] > 40) { const n = (i - 3) / 4, at = n % w, row = (n - at) / w; l = Math.min(l, at); r = Math.max(r, at); top = Math.min(top, row); low = Math.max(low, row); }
    if (r <= l) return;
    if (!UTIL.has(name)) { top = 0; low = H - 1; } // Waffen behalten ihr Größenverhältnis, Granaten füllen die Zeile
    const tall = low - top + 1;
    const tint = (color) => {
      const t = Object.assign(document.createElement("canvas"), { width: r - l + 1, height: tall }), y = t.getContext("2d");
      y.drawImage(c, -l, -top); y.globalCompositeOperation = "source-in"; y.fillStyle = color; y.fillRect(0, 0, t.width, tall);
      return t;
    };
    art[name] = { white: tint("#fff"), ink: tint("#12362a"), ratio: (r - l + 1) / tall };
  };
  img.src = `data:image/svg+xml,${encodeURIComponent(text)}`;
}
const load = (left) => api("/icons").then((all) => { for (const [name, text] of Object.entries(all)) prepare(name, text); }, () => { if (left) setTimeout(load, 3000, left - 1); });
load(5);

const width = (ctx, name, h) => { if (art[name]) return art[name].ratio * h; ctx.font = `700 ${Math.round(h * 0.78)}px ${FONT}`; return ctx.measureText(SHORT[name] ?? name).width; };
/** Ein Symbol, mittig auf x und y. */
export function glyph(ctx, name, x, y, h, color = "white") {
  const w = width(ctx, name, h);
  if (art[name]) { ctx.drawImage(art[name][color], x - w / 2, y - h / 2, w, h); return; }
  ctx.fillStyle = color === "ink" ? "#12362a" : "#fff"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(SHORT[name] ?? name, x, y + 1); ctx.textBaseline = "alphabetic";
}

/** Schild eines Spielers: Name, darunter Waffen, darunter Granaten und Ausrüstung. Was er hält, leuchtet voll. */
export function plate(ctx, name, items, held, q, me) {
  const rows = [items.filter((i) => !UTIL.has(i)), items.filter((i) => UTIL.has(i))].filter((r) => r.length), h = 13 * q, gap = 5 * q, font = `${me ? 800 : 600} ${Math.round(12 * q)}px ${FONT}`;
  ctx.font = font;
  const title = ctx.measureText(name).width, sizes = rows.map((r) => r.map((i) => width(ctx, i, h))), wide = sizes.map((r) => r.reduce((n, v) => n + v, 0) + gap * (r.length - 1));
  const w = Math.max(title, ...wide) + 12 * q, tall = 17 * q + rows.length * (h + 3 * q) + (rows.length ? 2 * q : 0);
  return {
    w, h: tall,
    draw(x, y) {
      const base = ctx.globalAlpha;
      ctx.fillStyle = "rgba(4,24,18,.8)"; ctx.beginPath(); ctx.roundRect(x, y, w, tall, 4); ctx.fill();
      if (me) { ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.5; ctx.stroke(); }
      ctx.font = font; ctx.textAlign = "center"; ctx.fillStyle = "#f3f8f2"; ctx.fillText(name, x + w / 2, y + 12.5 * q);
      rows.forEach((row, n) => {
        let at = x + (w - wide[n]) / 2;
        const mid = y + 17 * q + n * (h + 3 * q) + h / 2;
        let lit = false;
        row.forEach((i, k) => {
          const on = i === held && !lit; lit ||= on; // von zwei gleichen Flashes hält er nur eine
          ctx.globalAlpha = base * (on ? 1 : 0.65); glyph(ctx, i, at + sizes[n][k] / 2, mid, h); at += sizes[n][k] + gap;
        });
      });
      ctx.globalAlpha = base;
    },
  };
}
