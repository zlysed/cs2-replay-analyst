// 2D-Karte: spielt eine Runde ab und friert beim Fehler ein, wie ein Standbild in der Taktikanalyse.
import { L } from "./ui.js";
import { glyph, plate } from "./gear.js";

const C = { T: "#ffb84d", CT: "#9fd2ff", mark: "#ffe14a", ink: "#1b1a00", text: "#f3f8f2", dark: "rgba(4,24,18,.85)" };
const SIZE = 1024, FONT = '"Schibsted Grotesk", "Segoe UI", sans-serif';
const LEAD = 3.5; // Sekunden vor dem Fehler
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const images = {};
const RAD = Math.PI / 180, NEAR = 0.5, CLOSE = 6; // kleinster und größter Zoom, gemessen an der ganzen Karte
/** Gilt für alle Karten zugleich, damit Drehung und Ebenen beim Wechsel der Ansicht bleiben. */
export const layers = { turn: 0, cones: true, gear: true };
const NADE = { smoke: "smokegrenade", he: "hegrenade", flashbang: "flashbang", molotov: "molotov", decoy: "decoy" };

/** Radarbild einmal in Rasengrün umfärben: dunkel bleibt dunkel, begehbare Flächen werden heller. */
function radar(src) {
  if (images[src]) return images[src];
  const out = (images[src] = { ready: false });
  const img = new Image();
  img.onload = () => {
    const c = Object.assign(document.createElement("canvas"), { width: SIZE, height: SIZE }), x = c.getContext("2d", { willReadFrequently: true });
    x.drawImage(img, 0, 0, SIZE, SIZE);
    const d = x.getImageData(0, 0, SIZE, SIZE), p = d.data, lo = [20, 74, 56], hi = [168, 232, 198];
    let x0 = SIZE, y0 = SIZE, x1 = 0, y1 = 0; // benutzter Teil des Bildes
    const cols = new Uint16Array(SIZE), rows = new Uint16Array(SIZE);
    for (let i = 0; i < p.length; i += 4) {
      const v = Math.min(1, ((p[i] * 0.3 + p[i + 1] * 0.59 + p[i + 2] * 0.11) / 255) * 1.35);
      if (v * p[i + 3] > 45) { cols[(i / 4) % SIZE]++; rows[(i / 4 / SIZE) | 0]++; }
      for (let k = 0; k < 3; k++) p[i + k] = lo[k] + (hi[k] - lo[k]) * v;
    }
    for (let n = 0; n < SIZE; n++) { if (cols[n] > 8) { x0 = Math.min(x0, n); x1 = n; } if (rows[n] > 8) { y0 = Math.min(y0, n); y1 = n; } }
    x.putImageData(d, 0, 0);
    Object.assign(out, { ready: true, canvas: c, box: x1 - x0 > 200 && y1 - y0 > 200 ? [x0, y0, x1, y1] : null });
  };
  img.src = src;
  return out;
}

function arrow(ctx, x, y, yaw, s, color, ring) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(yaw);
  ctx.beginPath(); ctx.moveTo(s * 1.35, 0); ctx.lineTo(-s * 0.9, s * 0.95); ctx.lineTo(-s * 0.4, 0); ctx.lineTo(-s * 0.9, -s * 0.95); ctx.closePath();
  ctx.lineJoin = "round"; ctx.lineWidth = ring ? 5 : 3; ctx.strokeStyle = ring ? "#fff" : C.dark; ctx.stroke();
  ctx.fillStyle = color; ctx.fill(); ctx.restore();
}

// Eigener Grundriss für die Startseite, falls CS2 fehlt und es kein Radarbild gibt.
const PLAN = "M270 380H370V560L400 590 560 560 600 590 760 520 800 560V640L680 700 650 820 520 860 500 900 310 820 270 700ZM130 440H270V520L150 560ZM410 690 440 760 400 800 340 760 330 700Z";
/** Standbild auf der Startseite: echter Kartenausschnitt mit derselben Zeichensprache wie die Analyse. */
export function scenery(canvas, hasRadar) {
  const map = hasRadar ? radar("/api/radar/de_mirage.png") : null, ctx = canvas.getContext("2d");
  const me = [320, 560], mate = [520, 720], foe = [322, 500];
  const draw = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight, dpr = devicePixelRatio;
    if (!w || !h) return;
    canvas.width = w * dpr; canvas.height = h * dpr;
    const s = Math.min(w / 330, h / 310), at = ([x, y]) => [w / 2 + (x - 420) * s, h / 2 + (y - 608) * s];
    ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * (w / 2 - 420 * s), dpr * (h / 2 - 608 * s));
    if (map?.ready) ctx.drawImage(map.canvas, 0, 0, SIZE, SIZE);
    else if (!map) {
      ctx.fillStyle = "#3a7a63"; ctx.fill(new Path2D(PLAN), "evenodd"); ctx.fillStyle = "#6fae93";
      for (const [x, y, r] of [[300, 420, 0], [346, 640, 0.3], [560, 760, 0.5], [588, 742, 0.2], [480, 610, -0.2], [720, 600, 0.4], [200, 490, 0]]) { ctx.save(); ctx.translate(x, y); ctx.rotate(r); ctx.fillRect(-10, -8, 20, 16); ctx.restore(); }
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = "source-atop"; ctx.fillStyle = "rgba(4,30,22,.5)"; ctx.fillRect(0, 0, w, h);
    const fade = ctx.createLinearGradient(0, 0, w * 0.22, 0); fade.addColorStop(0, "#000"); fade.addColorStop(1, "transparent");
    ctx.globalCompositeOperation = "destination-out"; ctx.fillStyle = fade; ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = "source-over";
    const k = Math.min(1.25, Math.max(0.75, s / 1.4)), [a, b, c] = [at(me), at(mate), at(foe)];
    ctx.strokeStyle = C.mark; ctx.lineWidth = 2.5; ctx.setLineDash([9, 7]); ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke(); ctx.setLineDash([]);
    for (const [[x, y], r] of [[a, 36 * k], [b, 28 * k]]) { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = "rgba(143,240,181,.22)"; ctx.fill(); ctx.strokeStyle = "#fff"; ctx.stroke(); }
    arrow(ctx, ...c, Math.PI / 2, 11 * k, C.T); arrow(ctx, ...b, -2.4, 11 * k, C.CT); arrow(ctx, ...a, -Math.PI / 2, 14 * k, C.CT, true);
    if (map && !map.ready) setTimeout(draw, 60);
  };
  new ResizeObserver(draw).observe(canvas);
}

export class Board {
  /** inset(w, h): freier Rand für Text über der Karte. Mit inset fährt die Kamera an die Szene heran, ohne zeigt sie die ganze Karte. */
  constructor(canvas, map, info, me, onTick, inset = null) {
    Object.assign(this, { canvas, map, info, me, onTick, inset, tick: 0, playing: false, speed: 1, round: null, scene: null, halt: false, dim: 0, cam: null, view: null, stopped: false });
    this.ctx = canvas.getContext("2d");
    this.top = info.scale ? radar(`/api/radar/${map}.png`) : null;
    this.low = info.lower != null ? radar(`/api/radar/${map}_lower.png`) : null;
    this.hands();
    let last = performance.now();
    const loop = (now) => {
      if (this.stopped) return;
      const dt = Math.min(now - last, 200) / 1000;
      last = now;
      if (this.playing && this.round) {
        this.tick += dt * this.round.rate * this.speed;
        if (this.halt && this.tick >= this.scene.tick) { this.tick = this.scene.tick; this.playing = this.halt = false; }
        if (this.tick >= this.round.end) { this.tick = this.round.end; this.playing = false; }
        this.onTick();
      }
      this.draw(dt);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
  /** Ziehen verschiebt, rechte Maustaste oder Umschalt dreht, Mausrad zoomt zum Zeiger. */
  hands() {
    const c = this.canvas, spot = (e) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    let from = null;
    c.addEventListener("contextmenu", (e) => e.preventDefault());
    c.addEventListener("pointerdown", (e) => {
      if (!this.cam || e.button === 1) return;
      const [x, y] = spot(e);
      from = { x, y, cx: this.cam.cx, cy: this.cam.cy, s: this.cam.s, turn: layers.turn, spin: e.button === 2 || e.shiftKey, angle: Math.atan2(y - this.cam.ay, x - this.cam.ax) };
      c.setPointerCapture(e.pointerId);
    });
    c.addEventListener("pointermove", (e) => {
      if (!from) return;
      const [x, y] = spot(e);
      if (!this.held && Math.hypot(x - from.x, y - from.y) < 4) return;
      this.held = true; c.classList.add("held");
      if (from.spin) { layers.turn = from.turn + Math.atan2(y - this.cam.ay, x - this.cam.ax) - from.angle; return; }
      const [dx, dy] = this.back(x - from.x, y - from.y, from.s);
      this.look(from.cx - dx, from.cy - dy, from.s);
    });
    const drop = () => { from = null; this.held = false; c.classList.remove("held"); };
    c.addEventListener("pointerup", drop); c.addEventListener("pointercancel", drop);
    c.addEventListener("dblclick", (e) => this.zoom(1.8, ...spot(e)));
    c.addEventListener("wheel", (e) => {
      if (this.inset && !e.ctrlKey) return; // über dem Standbild scrollt das Rad die Seite, mit Strg zoomt es
      if (e.deltaY > 0 && !this.view) return; // ganz herausgezoomt: Seite scrollen lassen
      e.preventDefault();
      this.zoom(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0016)), ...spot(e));
    }, { passive: false });
  }
  /** Bildschirmstrecke -> Strecke auf dem Kartenbild. */
  back(dx, dy, s) { const c = Math.cos(this.cam.r), n = Math.sin(this.cam.r); return [(dx * c + dy * n) / s, (dy * c - dx * n) / s]; }
  look(cx, cy, s) { const lim = (v) => Math.min(SIZE, Math.max(0, v)); this.view = { cx: lim(cx), cy: lim(cy), s }; }
  zoom(factor, x = this.cam?.ax, y = this.cam?.ay) {
    if (!this.cam) return;
    const now = this.view ?? { cx: this.goal.cx, cy: this.goal.cy, s: this.goal.s };
    const s = Math.min(this.whole * CLOSE, Math.max(this.whole * NEAR, now.s * factor));
    if (!this.inset && s <= this.whole * 1.02 && factor < 1) { this.view = null; return; }
    const [ax, ay] = this.back(x - this.cam.ax, y - this.cam.ay, now.s), [bx, by] = this.back(x - this.cam.ax, y - this.cam.ay, s);
    this.look(now.cx + ax - bx, now.cy + ay - by, s);
  }
  turn(deg) { layers.turn = Math.round((layers.turn / RAD + deg) / 45) * 45 * RAD; }
  reset() { this.view = null; layers.turn = Math.round(layers.turn / (2 * Math.PI)) * 2 * Math.PI; }

  /** Runde zeigen. Mit Szene steht das Bild auf dem Fehler, mit run läuft es dorthin. */
  show(round, scene = null, run = false) {
    this.round = round; this.scene = scene; this.playing = false; this.halt = false;
    this.tick = scene ? scene.tick : round.live;
    for (const p of round.players) p.cone ??= p.sight ? Uint8Array.from(atob(p.sight), (c) => c.charCodeAt(0)) : null;
    if (!this.info.scale) this.fit();
    if (scene) this.note = this.explain(scene);
    if (this.inset) this.view = null;
    else if (scene && this.view) { const [x, y] = this.px(this.note.me.x, this.note.me.y); this.look(x, y, this.view.s); }
    if (run) this.run();
    this.onTick();
  }
  run() {
    if (this.scene) { this.tick = Math.max(this.round.live, this.scene.tick - this.round.rate * LEAD); this.halt = true; }
    this.playing = true;
  }
  get frozen() { return !!this.scene && !this.playing && Math.abs(this.tick - this.scene.tick) < this.round.rate * 0.3; }
  fit() { // Karte ohne Radarbild: Ausschnitt aus den Laufwegen
    const xs = this.round.players.flatMap((p) => p.x.filter(Boolean)), ys = this.round.players.flatMap((p) => p.y.filter(Boolean));
    const x0 = Math.min(...xs), y1 = Math.max(...ys), span = Math.max(Math.max(...xs) - x0, y1 - Math.min(...ys)) * 1.1 || 1;
    this.auto = { x: x0 - span * 0.04, y: y1 + span * 0.04, scale: span / SIZE };
  }
  px(x, y) { // Spielwelt -> Kartenbild
    const i = this.info.scale ? this.info : this.auto;
    return [(x - i.x) / i.scale, (i.y - y) / i.scale];
  }
  at(x, y) { // Spielwelt -> Bildschirm
    const [a, b] = this.px(x, y), c = this.cam, dx = (a - c.cx) * c.s, dy = (b - c.cy) * c.s;
    return [c.ax + dx * c.cos - dy * c.sin, c.ay + dx * c.sin + dy * c.cos];
  }
  /** Blickrichtung im Spiel -> Winkel auf dem Bildschirm. */
  aim(yaw) { return -yaw * RAD + this.cam.r; }
  frame() { // Position zwischen zwei Bildern
    const t = this.round.ticks;
    let lo = 0, hi = t.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; t[m] <= this.tick ? (lo = m) : (hi = m - 1); }
    const n = Math.min(lo + 1, t.length - 1);
    return [lo, n, n === lo ? 0 : (this.tick - t[lo]) / (t[n] - t[lo])];
  }
  index(tick) { return Math.max(0, this.round.ticks.findIndex((t) => t >= tick) - 1); }

  /** Was auf dem Standbild eingezeichnet wird, je nach Fehlerart. Punkte in Spielkoordinaten. */
  explain(s) {
    const R = this.round, f = s.facts, i = this.index(s.tick), mine = R.players.find((p) => p.steamid === this.me);
    const spot = (p) => ({ x: p.x[i], y: p.y[i], id: p.steamid });
    const foes = s.others.map((n) => R.players.find((p) => p.name === n && p.side !== mine.side)).filter(Boolean).map(spot);
    const n = { me: spot(mine), yaw: mine.yaw[i], to: foes, lines: [], tag: "" };
    if (s.type === "isolated") {
      const mate = R.players.find((p) => p.name === f.Mitspieler && p.side === mine.side);
      if (mate) { n.to = [spot(mate)]; n.lines = [[n.to[0], `${f["Nächster Mitspieler in Metern"]} m`]]; }
    } else if (s.type === "crosshair") {
      n.wedge = foes[0];
      n.tag = f["Höhe entscheidend"] === "ja" ? `${f["Höhenfehler in cm"]} cm ${f["Höhe"]}` : L(`${f["Fadenkreuz-Fehler in Grad"]}° daneben`, `${f["Fadenkreuz-Fehler in Grad"]}° off`);
    } else if (s.type === "moving_shot") {
      n.lines = foes.map((q) => [q, ""]);
      n.tag = f["Im Sprung"] === "ja" ? L("Im Sprung", "In mid-air") : L(`${f["Tempo beim Schuss in Prozent"]} % Tempo`, `${f["Tempo beim Schuss in Prozent"]}% speed`);
    } else if (s.type === "multi_angle") {
      const between = f["Winkel zwischen ihnen in Grad"], off = f["Killer neben Blickrichtung in Grad"];
      if (foes.length > 1) n.lines = foes.map((q) => [q, ""]); else n.wedge = foes[0];
      n.tag = foes.length > 1 ? L(`${between}° auseinander`, `${between}° apart`) : L(`${off}° neben deinem Blick`, `${off}° off your view`);
    } else if (s.type === "repeek") {
      n.lines = foes.map((q) => [q, ""]); n.tag = L(`Nach ${f["Sekunden nach erstem Kontakt"]} s nochmal`, `Again after ${f["Sekunden nach erstem Kontakt"]} s`);
    } else if (s.type === "static") {
      n.lines = foes.map((q) => [q, ""]); n.tag = L(`${f["Sekunden am selben Platz"]} s am selben Platz`, `${f["Sekunden am selben Platz"]} s in the same spot`);
    } else if (s.type === "bad_flash") {
      const b = [...R.flashes].sort((a, c) => Math.abs(a.tick - s.tick) - Math.abs(c.tick - s.tick))[0];
      if (b) { n.to = [{ x: b.x, y: b.y }]; n.lines = [[n.to[0], "Flash"]]; }
    } else if (s.type === "unused_util") { const left = f["Übrige Granaten"]; n.tag = left === 1 ? L("1 Granate übrig", "1 grenade left") : L(`${left} Granaten übrig`, `${left} grenades left`); }
    return n;
  }

  camera(w, h, dt) {
    const pad = this.inset ? this.inset(w, h) : { l: 0, t: 0, r: 0, b: 0 }, W = w - pad.l - pad.r, H = h - pad.t - pad.b;
    const r = layers.turn, cos = Math.cos(r), sin = Math.sin(r);
    // Ausmaße der Punkte, so wie sie gedreht auf dem Bildschirm liegen
    const span = (pts) => {
      const xs = pts.map(([x, y]) => x * cos - y * sin), ys = pts.map(([x, y]) => x * sin + y * cos);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
      return { w: x1 - x0, h: y1 - y0, cx: mx * cos + my * sin, cy: my * cos - mx * sin };
    };
    const [x0, y0, x1, y1] = (this.top?.ready && !this.low && this.top.box) || [0, 0, SIZE, SIZE], all = span([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
    this.whole = Math.min((W - 40) / all.w, (H - (this.inset ? 20 : Math.min(100, h * 0.22))) / all.h);
    let goal = { s: this.whole, cx: all.cx, cy: all.cy };
    if (this.inset && this.scene) {
      const q = span([this.note.me, ...this.note.to].map((p) => this.px(p.x, p.y))), m = Math.min(layers.gear ? 230 : 150, H * 0.42); // Platz für Ringe und Schilder
      goal = { s: Math.max(Math.min((W - 170) / Math.max(1, q.w), (H - m) / Math.max(1, q.h), 2.1), Math.min(W, H) / SIZE), cx: q.cx, cy: q.cy };
    }
    this.goal = goal;
    this.k = Math.min(1, Math.max(0.62, Math.min(w, h) / 460)); // Ringe auf kleinen Karten kleiner
    const to = { ...(this.view ?? goal), r, ax: pad.l + W / 2, ay: pad.t + H / 2 };
    const k = !this.cam || this.held || calm.matches || this.size !== `${w}x${h}` ? 1 : 1 - Math.exp(-dt * 9);
    this.size = `${w}x${h}`;
    this.cam ??= { ...to };
    for (const a of ["s", "cx", "cy", "r", "ax", "ay"]) this.cam[a] += (to[a] - this.cam[a]) * k;
    this.cam.cos = Math.cos(this.cam.r); this.cam.sin = Math.sin(this.cam.r);
  }

  draw(dt) {
    const { ctx, canvas, round } = this, w = canvas.clientWidth, h = canvas.clientHeight, r = devicePixelRatio;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * r) || canvas.height !== Math.round(h * r)) { canvas.width = Math.round(w * r); canvas.height = Math.round(h * r); }
    ctx.setTransform(r, 0, 0, r, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!round) return;
    this.camera(w, h, dt);
    this.dim += ((this.frozen ? 1 : 0) - this.dim) * (calm.matches ? 1 : 1 - Math.exp(-dt * 9));
    const [a, b, f] = this.frame(), mix = (v) => v[a] + (v[b] - v[a]) * f, cam = this.cam;
    const mine = round.players.find((p) => p.steamid === this.me);
    const isLow = (z) => this.low && z < this.info.lower, low = isLow(mine.z[a]), img = low ? this.low : this.top;
    if (img?.ready) { ctx.save(); ctx.translate(cam.ax, cam.ay); ctx.rotate(cam.r); ctx.scale(cam.s, cam.s); ctx.drawImage(img.canvas, -cam.cx, -cam.cy, SIZE, SIZE); ctx.restore(); }
    const unit = cam.s / (this.info.scale ?? this.auto.scale), size = Math.max(0.8, Math.min(1.5, cam.s));

    for (const s of this.info.sites ?? []) this.site(s, !this.low || s.z == null || !!isLow(s.z) === !!low, unit);
    const clouds = round.areas.filter((s) => this.tick >= s.from && this.tick <= s.to);
    const men = round.players.filter((p) => p.side).map((p) => {
      const [x, y] = this.at(mix(p.x), mix(p.y)), swing = ((p.yaw[b] - p.yaw[a] + 540) % 360) - 180;
      return { p, x, y, wx: mix(p.x), wy: mix(p.y), me: p === mine, dead: p.hp[a] <= 0, deg: p.yaw[a] + swing * f, level: !this.low || !!isLow(p.z[a]) === !!low };
    });
    if (layers.cones) for (const m of men) if (!m.dead && m.level) this.cone(m, a, b, f, clouds, unit);
    for (const s of clouds) if (!!isLow(s.z) == !!low) this.cloud(s, unit);
    for (const k of round.kills) if (k.tick <= this.tick) {
      const v = round.players.find((p) => p.steamid === k.v);
      if (!v) continue;
      const i = this.index(k.tick), [x, y] = this.at(v.x[i], v.y[i]);
      ctx.strokeStyle = C[v.side]; ctx.globalAlpha = 0.7; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(x - 5, y - 5); ctx.lineTo(x + 5, y + 5); ctx.moveTo(x + 5, y - 5); ctx.lineTo(x - 5, y + 5); ctx.stroke(); ctx.globalAlpha = 1;
    }
    for (const g of round.nades) this.nade(g, unit, size);
    if (this.dim > 0.01 && this.scene) this.light(w, h);
    const lit = new Set(this.scene ? [this.me, ...this.note.to.map((q) => q.id), ...this.scene.others.map((n) => round.players.find((p) => p.name === n)?.steamid)] : []);
    if (this.scene) { const q = this.note.to[0]; this.above = !!q && this.at(q.x, q.y)[1] > this.at(this.note.me.x, this.note.me.y)[1]; } // Ziel liegt unter dir
    const shown = men.filter((m) => !m.dead || (m.me && this.dim > 0.5));
    for (const m of shown) {
      const { p, x, y, me } = m, yaw = this.aim(m.deg);
      m.alpha = (m.level ? 1 : 0.4) * (lit.has(p.steamid) ? 1 : 1 - this.dim * 0.6);
      ctx.globalAlpha = m.alpha;
      if (round.shots.some((s) => s.p === p.steamid && this.tick - s.tick >= 0 && this.tick - s.tick < 6)) {
        ctx.strokeStyle = "rgba(255,255,255,.8)"; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(yaw) * 170, y + Math.sin(yaw) * 170); ctx.stroke();
      }
      arrow(ctx, x, y, yaw, (me ? 12 : 10) * size, C[p.side], me);
      ctx.globalAlpha = 1;
    }
    this.plates(shown, lit, a, w, h, size, dt);
    if (this.dim > 0.5 && this.scene) this.label();
  }

  /** Bombenplatz mit genauer Fläche und Buchstabe. */
  site(s, here, unit) {
    const { ctx } = this, [x, y] = this.at(s.x, s.y);
    ctx.save(); ctx.globalAlpha = here ? 1 : 0.35; ctx.lineJoin = "round";
    const area = new Path2D();
    for (const poly of s.polys) { poly.forEach((q, i) => { const [a, b] = this.at(...q); i ? area.lineTo(a, b) : area.moveTo(a, b); }); area.closePath(); }
    ctx.lineWidth = 4; ctx.strokeStyle = "rgba(243,248,242,.75)"; ctx.stroke(area); // Teilflächen verschmelzen: erst Rand, dann Innenfläche
    ctx.globalCompositeOperation = "source-over"; ctx.fillStyle = "#3d7a62"; ctx.fill(area);
    ctx.font = `900 ${Math.round(Math.min(110, Math.max(26, 230 * unit)))}px ${FONT}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.lineWidth = 5; ctx.strokeStyle = "rgba(4,24,18,.55)"; ctx.strokeText(s.name, x, y); ctx.fillStyle = C.text; ctx.fillText(s.name, x, y);
    ctx.restore();
  }
  /** Sichtfeld bis zur nächsten Wand oder Smoke. Ohne Kartendaten ein einfacher Kegel. */
  cone(m, a, b, f, clouds, unit) {
    const { ctx } = this, { rays, fov, far } = this.round.cone, data = m.p.cone, smokes = clouds.filter((s) => s.kind === "smokes");
    ctx.beginPath(); ctx.moveTo(m.x, m.y);
    for (let i = 0; i < rays; i++) {
      const deg = m.deg + fov / 2 - (i * fov) / (rays - 1), va = data ? data[a * rays + i] : 80, vb = data ? data[b * rays + i] || va : 80;
      let d = ((va + (vb - va) * f) / 255) * far;
      const ux = Math.cos(deg * RAD), uy = Math.sin(deg * RAD);
      for (const s of smokes) {
        const sx = s.x - m.wx, sy = s.y - m.wy, along = sx * ux + sy * uy, off = sx * sx + sy * sy - along * along, R = 144 * 144;
        if (sx * sx + sy * sy < R) d = Math.min(d, 70); else if (along > 0 && off < R) d = Math.min(d, along - Math.sqrt(R - off) + 20);
      }
      const t = this.aim(deg); ctx.lineTo(m.x + Math.cos(t) * d * unit, m.y + Math.sin(t) * d * unit);
    }
    ctx.closePath();
    const rgb = m.p.side === "T" ? "255,184,77" : "159,210,255", glow = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, 1700 * unit);
    glow.addColorStop(0, `rgba(${rgb},${m.me ? 0.55 : 0.36})`); glow.addColorStop(0.5, `rgba(${rgb},${m.me ? 0.24 : 0.13})`); glow.addColorStop(1, `rgba(${rgb},.03)`);
    ctx.fillStyle = glow; ctx.fill();
  }
  /** Smoke oder Feuer am Boden, der Rand läuft mit der Restzeit ab. */
  cloud(s, unit) {
    const { ctx } = this, smoke = s.kind === "smokes", [x, y] = this.at(s.x, s.y), R = (smoke ? 144 : 130) * unit, left = (s.to - this.tick) / (s.to - s.from);
    const grow = Math.min(1, (this.tick - s.from) / this.round.rate / 0.4 + 0.3);
    ctx.beginPath(); ctx.arc(x, y, R * grow, 0, 7); ctx.fillStyle = smoke ? "rgba(214,226,220,.72)" : "rgba(240,92,40,.55)"; ctx.fill();
    ctx.beginPath(); ctx.arc(x, y, R * grow, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left); ctx.lineWidth = 3; ctx.strokeStyle = smoke ? "#fff" : "#ffcf6b"; ctx.stroke();
    glyph(ctx, smoke ? "smokegrenade" : "inferno", x, y, Math.min(30, Math.max(13, R * 0.8)), smoke ? "ink" : "white");
  }
  /** Granate im Flug mit Bahn, danach Blitz oder Explosion. */
  nade(g, unit, size) {
    const { ctx } = this, end = g.t.at(-1), age = (this.tick - end) / this.round.rate;
    if (this.tick < g.t[0] || age > 0.8) return;
    let n = 0; while (n < g.t.length - 1 && g.t[n + 1] <= this.tick) n++;
    const m = Math.min(n + 1, g.t.length - 1), f = m === n ? 0 : (this.tick - g.t[n]) / (g.t[m] - g.t[n]);
    const [x, y] = this.at(g.x[n] + (g.x[m] - g.x[n]) * f, g.y[n] + (g.y[m] - g.y[n]) * f);
    ctx.save();
    ctx.globalAlpha = age > 0 ? Math.max(0, 1 - age / 0.8) : 1;
    ctx.beginPath(); for (let i = 0; i <= n; i++) { const q = this.at(g.x[i], g.y[i]); i ? ctx.lineTo(...q) : ctx.moveTo(...q); } ctx.lineTo(x, y);
    ctx.lineJoin = "round"; ctx.lineWidth = 4.5; ctx.strokeStyle = "rgba(4,24,18,.55)"; ctx.stroke(); ctx.lineWidth = 2; ctx.strokeStyle = C[g.side] ?? C.text; ctx.stroke();
    if (age <= 0) {
      ctx.beginPath(); ctx.arc(x, y, 10 * size, 0, 7); ctx.fillStyle = C.dark; ctx.fill(); ctx.lineWidth = 1.5; ctx.stroke();
      glyph(ctx, g.kind === "molotov" && g.side === "CT" ? "incendiary" : NADE[g.kind] ?? "decoy", x, y, 14 * size);
    } else if (g.kind === "flashbang" || g.kind === "he") {
      const R = (g.kind === "he" ? 220 : 130) * unit * Math.min(1, 0.35 + age * 2.4);
      ctx.beginPath(); ctx.arc(x, y, R, 0, 7); ctx.fillStyle = g.kind === "he" ? "rgba(255,170,60,.6)" : "rgba(255,255,255,.85)"; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = g.kind === "he" ? "#ffe0a0" : "#fff"; ctx.stroke();
      glyph(ctx, NADE[g.kind], x, y, 18 * size, "ink");
    }
    ctx.restore();
  }

  /** Was schon belegt ist: Knöpfe, Szenen-Leiste und Messwerte auf den Linien. */
  taken() {
    const c = this.canvas, box = [...c.parentElement.querySelectorAll(".tools, .steps")].map((e) => ({ l: e.offsetLeft - c.offsetLeft, t: e.offsetTop - c.offsetTop, w: e.offsetWidth, h: e.offsetHeight }));
    this.pills = [];
    if (this.dim > 0.5 && this.scene) {
      const [mx, my] = this.at(this.note.me.x, this.note.me.y);
      for (const [q, text] of this.note.lines) if (text) { const [x, y] = this.at(q.x, q.y); this.pills.push(Math.hypot(x - mx, y - my) > 150 ? this.pill(text, (x + mx) / 2, (y + my) / 2) : this.pill(text, mx, (y + my) / 2, true)); }
    }
    return [...box, ...this.pills];
  }
  /** Platz eines gelben Schilds, mit beside neben deinem Ring. */
  pill(text, x, y, beside) {
    this.ctx.font = `800 16px ${FONT}`;
    const w = this.ctx.measureText(text).width + 22, wide = this.canvas.clientWidth;
    if (beside) { const gap = 42 * this.k + 12; x = x - gap - w > 8 ? x - gap - w / 2 : x + gap + w / 2; }
    x = Math.min(wide - w / 2 - 8, Math.max(w / 2 + 8, x));
    return { text, l: x - w / 2, t: Math.max(22, y) - 14, w, h: 28 };
  }
  /** Name, Waffen und Granaten über jedem Spieler. Schilder weichen einander aus. */
  plates(men, lit, a, w, h, size, dt) {
    const { ctx } = this, frozen = this.dim > 0.5 && this.scene, put = this.taken(), q = Math.min(1.35, Math.max(0.92, size));
    for (const m of [...men].sort((x, y) => y.me - x.me || lit.has(y.p.steamid) - lit.has(x.p.steamid) || x.p.steamid.localeCompare(y.p.steamid))) {
      const { p, x, y, me } = m;
      if (x < -8 || y < -8 || x > w + 8 || y > h + 8) continue; // nicht im Ausschnitt
      if (this.inset && (frozen ? !lit.has(p.steamid) : !this.scene)) continue; // im großen Standbild nur die Beteiligten
      const kit = layers.gear ? p.gear.findLast((g) => g[0] <= a) : null, box = plate(ctx, me ? L("Du", "You") : p.name.slice(0, 14), kit?.[1] ?? [], kit?.[2], q, me);
      const ring = frozen && (me || this.note.to.some((t) => t.id === p.steamid)) ? (me ? 42 : 32) * this.k : 0, gap = ring ? ring + 7 : 15 * size + 3;
      const up = -(gap + box.h / 2), side = gap + box.w / 2;
      let spots = [[0, up], [side, 0], [-side, 0], [0, -up], [side, up], [-side, up], [side, -up], [-side, -up], [0, up - box.h - 4], [0, 4 + box.h - up], [side, up - box.h], [-side, up - box.h], ...[1.15, 2.2, 3.2].flatMap((n) => [-2, -1, 0, 1, 2].flatMap((v) => [[n * (box.w + 6), v * (box.h + 4)], [-n * (box.w + 6), v * (box.h + 4)]])), [0, 2 * up - box.h], [0, box.h - 2 * up]];
      if (ring) { const top = this.above === me; const y0 = top ? up : -up; spots = [[0, y0], [side, 0], [-side, 0], [side * 0.8, y0 * 0.8], [-side * 0.8, y0 * 0.8], [0, -y0]]; }
      const crash = ([dx, dy], air) => { // wie viel Fläche schon belegt oder außerhalb ist
        const l = x + dx - box.w / 2, t = y + dy - box.h / 2; let sum = 0;
        for (const o of put) sum += Math.max(0, Math.min(l + box.w, o.l + o.w) - Math.max(l, o.l) + air) * Math.max(0, Math.min(t + box.h, o.t + o.h) - Math.max(t, o.t) + air);
        for (const o of men) if (o !== m && Math.abs(o.x - x - dx) < box.w / 2 + 8 && Math.abs(o.y - y - dy) < box.h / 2 + 8) sum += 260;
        return sum * 2 + (t < 2 ? 900 : 0) + (t + box.h > h - 2 ? 900 : 0) + (l < 2 || l + box.w > w - 2 ? 900 : 0);
      };
      const keep = this.spot?.[p.steamid]; // Platz behalten, solange er frei ist, sonst springen die Schilder
      let best = null;
      for (const i of spots.keys()) { const c = spots[i] ? crash(spots[i], keep?.i === i ? 1 : 7) + (i < 12 ? i * 25 : 240 + i * 5) : Infinity; if (!best || c < best.c) best = { i, c }; }
      const [dx, dy] = spots[best.i], old = keep ?? { dx, dy }, k = calm.matches || this.held ? 1 : 1 - Math.exp(-dt * 12);
      const at = { i: best.i, ring: !!ring, dx: old.dx + (dx - old.dx) * k, dy: old.dy + (dy - old.dy) * k };
      (this.spot ??= {})[p.steamid] = at;
      const l = Math.min(w - box.w - 2, Math.max(2, x + at.dx - box.w / 2)), t = Math.min(h - box.h - 2, Math.max(2, y + at.dy - box.h / 2));
      put.push({ l, t, w: box.w, h: box.h });
      if (me) this.mine = { t, h: box.h };
      ctx.globalAlpha = m.alpha;
      if (best.i > 7 && !ring) { ctx.strokeStyle = C.dark; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(l + box.w / 2, t + box.h / 2); ctx.stroke(); }
      box.draw(l, t);
      ctx.globalAlpha = 1;
    }
  }
  /** Bild abdunkeln, Beteiligte anleuchten, Messlinien ziehen. */
  light(w, h) {
    const { ctx, note, dim } = this, look = this.aim(note.yaw), [mx, my] = this.at(note.me.x, note.me.y), rings = [[mx, my, 42 * this.k], ...note.to.map((q) => [...this.at(q.x, q.y), 32 * this.k])];
    const veil = (this.veil ??= document.createElement("canvas")), v = veil.getContext("2d");
    veil.width = w; veil.height = h; // leert die Fläche
    v.fillStyle = "rgba(4,30,22,.56)"; v.fillRect(0, 0, w, h);
    v.globalCompositeOperation = "destination-out";
    for (const [x, y, r] of rings) { v.beginPath(); v.arc(x, y, r, 0, 7); v.fillStyle = "#000"; v.fill(); }
    ctx.save();
    ctx.globalAlpha = dim;
    ctx.drawImage(veil, 0, 0, w, h);
    if (note.wedge) {
      const [qx, qy] = this.at(note.wedge.x, note.wedge.y), to = Math.atan2(qy - my, qx - mx), R = Math.max(70, Math.hypot(qx - mx, qy - my) * 0.8);
      const turn = Math.atan2(Math.sin(to - look), Math.cos(to - look));
      ctx.beginPath(); ctx.moveTo(mx, my); ctx.arc(mx, my, R, look, to, turn < 0); ctx.closePath(); ctx.fillStyle = "rgba(255,225,74,.28)"; ctx.fill();
      ctx.strokeStyle = "#fff"; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(mx + Math.cos(look) * R * 1.1, my + Math.sin(look) * R * 1.1); ctx.stroke();
      ctx.strokeStyle = C.mark; ctx.setLineDash([9, 7]); ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(qx, qy); ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.strokeStyle = C.mark; ctx.lineWidth = 2.5; ctx.setLineDash([9, 7]);
    for (const [q] of note.lines) { const [x, y] = this.at(q.x, q.y); ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(x, y); ctx.stroke(); }
    ctx.setLineDash([]); ctx.strokeStyle = "#fff"; ctx.lineWidth = 2.5;
    for (const [x, y, r] of rings) { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke(); }
    ctx.restore();
  }
  label() { // Messwert auf der Linie, sonst über dir
    const { ctx, note } = this, [mx, my] = this.at(note.me.x, note.me.y);
    const up = this.above && this.mine ? this.mine.t - 20 : my - 42 * this.k - 22;
    const all = [...this.pills];
    if (note.tag) all.push(up < 22 ? this.pill(note.tag, mx, my, true) : this.pill(note.tag, mx, up));
    ctx.globalAlpha = (this.dim - 0.5) * 2; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = `800 16px ${FONT}`;
    for (const p of all) {
      ctx.fillStyle = C.mark; ctx.beginPath(); ctx.roundRect(p.l, p.t, p.w, p.h, 5); ctx.fill();
      ctx.fillStyle = C.ink; ctx.fillText(p.text, p.l + p.w / 2, p.t + 15);
    }
    ctx.textBaseline = "alphabetic";
    ctx.globalAlpha = 1;
  }
}
