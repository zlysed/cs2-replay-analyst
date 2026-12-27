// 2D-Karte: spielt eine Runde ab und friert beim Fehler ein, wie ein Standbild in der Taktikanalyse.
const C = { T: "#ffb84d", CT: "#9fd2ff", mark: "#ffe14a", ink: "#1b1a00", text: "#f3f8f2", dark: "rgba(4,24,18,.85)" };
const SIZE = 1024, FONT = '"Schibsted Grotesk", "Segoe UI", sans-serif';
const LEAD = 3.5; // Sekunden vor dem Fehler
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const images = {};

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
    Object.assign(this, { canvas, map, info, me, onTick, inset, tick: 0, playing: false, speed: 1, round: null, scene: null, halt: false, dim: 0, cam: null, stopped: false });
    this.ctx = canvas.getContext("2d");
    this.top = info.scale ? radar(`/api/radar/${map}.png`) : null;
    this.low = info.lower != null ? radar(`/api/radar/${map}_lower.png`) : null;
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
  /** Runde zeigen. Mit Szene steht das Bild auf dem Fehler, mit run läuft es dorthin. */
  show(round, scene = null, run = false) {
    this.round = round; this.scene = scene; this.playing = false; this.halt = false;
    this.tick = scene ? scene.tick : round.live;
    if (!this.info.scale) this.fit();
    if (scene) this.note = this.explain(scene);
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
    const [a, b] = this.px(x, y), c = this.cam;
    return [a * c.s + c.x, b * c.s + c.y];
  }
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
    const n = { me: spot(mine), yaw: (-mine.yaw[i] * Math.PI) / 180, to: foes, lines: [], tag: "" };
    if (s.type === "isolated") {
      const mate = R.players.find((p) => p.name === f.Mitspieler && p.side === mine.side);
      if (mate) { n.to = [spot(mate)]; n.lines = [[n.to[0], `${f["Nächster Mitspieler in Metern"]} m`]]; }
    } else if (s.type === "crosshair") {
      n.wedge = foes[0];
      n.tag = /cm zu/.test(s.text) ? `${f["Höhenfehler in cm"]} cm ${f["Höhe"]}` : `${f["Fadenkreuz-Fehler in Grad"]}° daneben`;
    } else if (s.type === "moving_shot") {
      n.lines = foes.map((q) => [q, ""]);
      n.tag = f["Im Sprung"] === "ja" ? "Im Sprung" : `${f["Tempo beim Schuss in Prozent"]} % Tempo`;
    } else if (s.type === "multi_angle") {
      if (foes.length > 1) n.lines = foes.map((q) => [q, ""]); else n.wedge = foes[0];
      n.tag = foes.length > 1 ? `${f["Winkel zwischen ihnen in Grad"]}° auseinander` : `${f["Killer neben Blickrichtung in Grad"]}° neben deinem Blick`;
    } else if (s.type === "repeek") {
      n.lines = foes.map((q) => [q, ""]); n.tag = `Nach ${f["Sekunden nach erstem Kontakt"]} s nochmal`;
    } else if (s.type === "static") {
      n.lines = foes.map((q) => [q, ""]); n.tag = `${f["Sekunden am selben Platz"]} s am selben Platz`;
    } else if (s.type === "bad_flash") {
      const b = [...R.flashes].sort((a, c) => Math.abs(a.tick - s.tick) - Math.abs(c.tick - s.tick))[0];
      if (b) { n.to = [{ x: b.x, y: b.y }]; n.lines = [[n.to[0], "Flash"]]; }
    } else if (s.type === "unused_util") n.tag = f["Übrige Granaten"] === 1 ? "1 Granate übrig" : `${f["Übrige Granaten"]} Granaten übrig`;
    return n;
  }

  camera(w, h, dt) {
    let s, cx = SIZE / 2, cy = SIZE / 2, pad = { l: 0, t: 0, r: 0, b: 0 };
    if (this.inset) pad = this.inset(w, h);
    if (this.inset && this.scene) {
      const pts = [this.note.me, ...this.note.to].map((p) => this.px(p.x, p.y)), xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      const W = w - pad.l - pad.r, H = h - pad.t - pad.b;
      const m = Math.min(150, H * 0.34); // Platz für Ringe und Namen
      s = Math.min((W - 150) / Math.max(1, Math.max(...xs) - Math.min(...xs)), (H - m) / Math.max(1, Math.max(...ys) - Math.min(...ys)), 2.1);
      s = Math.max(s, Math.min(W, H) / SIZE);
      cx = (Math.max(...xs) + Math.min(...xs)) / 2; cy = (Math.max(...ys) + Math.min(...ys)) / 2;
    } else {
      const [x0, y0, x1, y1] = (this.top?.ready && !this.low && this.top.box) || [0, 0, SIZE, SIZE];
      s = Math.min((w - pad.l - pad.r - 40) / (x1 - x0), (h - pad.t - pad.b - (this.inset ? 20 : Math.min(110, h * 0.32))) / (y1 - y0)); cx = (x0 + x1) / 2; cy = (y0 + y1) / 2;
    }
    this.k = Math.min(1, Math.max(0.62, Math.min(w, h) / 460)); // Ringe auf kleinen Karten kleiner
    const goal = { s, x: pad.l + (w - pad.l - pad.r) / 2 - cx * s, y: pad.t + (h - pad.t - pad.b) / 2 - cy * s };
    const k = !this.cam || calm.matches || this.size !== `${w}x${h}` ? 1 : 1 - Math.exp(-dt * 7);
    this.size = `${w}x${h}`;
    this.cam ??= { ...goal };
    for (const a of ["s", "x", "y"]) this.cam[a] += (goal[a] - this.cam[a]) * k;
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
    const isLow = (z) => this.low && z < this.info.lower, low = isLow(mine.z[a]);
    const img = low ? this.low : this.top;
    if (img?.ready) ctx.drawImage(img.canvas, cam.x, cam.y, SIZE * cam.s, SIZE * cam.s);
    const unit = cam.s / (this.info.scale ?? this.auto.scale), size = Math.max(0.8, Math.min(1.25, cam.s));

    for (const s of round.areas) if (this.tick >= s.from && this.tick <= s.to && isLow(s.z) == low) {
      const [x, y] = this.at(s.x, s.y);
      ctx.beginPath(); ctx.arc(x, y, (s.kind === "smokes" ? 144 : 130) * unit, 0, 7);
      ctx.fillStyle = s.kind === "smokes" ? "rgba(226,238,230,.5)" : "rgba(255,120,60,.5)"; ctx.fill();
    }
    for (const s of round.flashes) { const d = (this.tick - s.tick) / round.rate; if (d >= 0 && d < 0.5) {
      const [x, y] = this.at(s.x, s.y);
      ctx.beginPath(); ctx.arc(x, y, 10 + d * 60, 0, 7); ctx.fillStyle = `rgba(255,255,255,${0.9 - d * 1.8})`; ctx.fill();
    } }
    for (const k of round.kills) if (k.tick <= this.tick) {
      const v = round.players.find((p) => p.steamid === k.v);
      if (!v) continue;
      const i = this.index(k.tick), [x, y] = this.at(v.x[i], v.y[i]);
      ctx.strokeStyle = C[v.side]; ctx.globalAlpha = 0.7; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(x - 5, y - 5); ctx.lineTo(x + 5, y + 5); ctx.moveTo(x + 5, y - 5); ctx.lineTo(x - 5, y + 5); ctx.stroke(); ctx.globalAlpha = 1;
    }
    if (this.dim > 0.01 && this.scene) this.light(w, h);
    const lit = new Set(this.scene ? [this.me, ...this.note.to.map((q) => q.id), ...this.scene.others.map((n) => round.players.find((p) => p.name === n)?.steamid)] : []);
    if (this.scene) { const q = this.note.to[0]; this.above = !!q && this.at(q.x, q.y)[1] > this.at(this.note.me.x, this.note.me.y)[1]; } // Ziel liegt unter dir
    for (const p of round.players) {
      const me = p === mine, dead = p.hp[a] <= 0;
      if (!p.side || (dead && !(me && this.dim > 0.5))) continue;
      const [x, y] = this.at(mix(p.x), mix(p.y)), yaw = (-p.yaw[a] * Math.PI) / 180;
      ctx.globalAlpha = (isLow(p.z[a]) === low || !this.low ? 1 : 0.4) * (lit.has(p.steamid) ? 1 : 1 - this.dim * 0.6);
      if (round.shots.some((s) => s.p === p.steamid && this.tick - s.tick >= 0 && this.tick - s.tick < 6)) {
        ctx.strokeStyle = "rgba(255,255,255,.8)"; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(yaw) * 170, y + Math.sin(yaw) * 170); ctx.stroke();
      }
      arrow(ctx, x, y, yaw, (me ? 12 : 10) * size, C[p.side], me);
      const label = me ? "Du" : p.name.slice(0, 14);
      if (this.dim < 0.5) { if (this.scene || !this.inset) this.name(label, x, y + 27 * size, me); }
      else if (lit.has(p.steamid)) { // außerhalb der Ringe, auf der Seite ohne Messlinie
        const ring = me || this.note.to.some((q) => q.id === p.steamid), up = this.above === me;
        ring ? this.name(label, x, y + (up ? (me ? -42 : -32) * this.k - 8 : (me ? 42 : 32) * this.k + 18), me) : this.name(label, x + 18, y + 5, false, "left");
      }
      ctx.globalAlpha = 1;
    }
    if (this.dim > 0.5 && this.scene) this.label();
  }
  name(text, x, y, me, align = "center") {
    const { ctx } = this;
    ctx.textAlign = align;
    ctx.font = `${me ? 700 : 600} 13px ${FONT}`; ctx.lineJoin = "round"; ctx.lineWidth = 4; ctx.strokeStyle = C.dark; ctx.fillStyle = C.text;
    ctx.strokeText(text, x, y); ctx.fillText(text, x, y);
  }
  /** Bild abdunkeln, Beteiligte anleuchten, Messlinien ziehen. */
  light(w, h) {
    const { ctx, note, dim } = this, [mx, my] = this.at(note.me.x, note.me.y), rings = [[mx, my, 42 * this.k], ...note.to.map((q) => [...this.at(q.x, q.y), 32 * this.k])];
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
      const turn = Math.atan2(Math.sin(to - note.yaw), Math.cos(to - note.yaw));
      ctx.beginPath(); ctx.moveTo(mx, my); ctx.arc(mx, my, R, note.yaw, to, turn < 0); ctx.closePath(); ctx.fillStyle = "rgba(255,225,74,.28)"; ctx.fill();
      ctx.strokeStyle = "#fff"; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(mx + Math.cos(note.yaw) * R * 1.1, my + Math.sin(note.yaw) * R * 1.1); ctx.stroke();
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
    const up = my - 42 * this.k - (this.above ? 42 : 22);
    const side = (y) => [mx, y, true]; // neben dem Ring, damit kein Name verdeckt wird
    ctx.textAlign = "center";
    const pill = (text, x, y, beside) => {
      ctx.font = `800 16px ${FONT}`; const w = ctx.measureText(text).width + 22;
      if (beside) { const gap = 42 * this.k + 12; x = x - gap - w > 8 ? x - gap - w / 2 : x + gap + w / 2; }
      x = Math.min(this.canvas.clientWidth - w / 2 - 8, Math.max(w / 2 + 8, x)); y = Math.max(22, y);
      ctx.fillStyle = C.mark; ctx.beginPath(); ctx.roundRect(x - w / 2, y - 14, w, 28, 5); ctx.fill();
      ctx.fillStyle = C.ink; ctx.textBaseline = "middle"; ctx.fillText(text, x, y + 1); ctx.textBaseline = "alphabetic";
    };
    ctx.globalAlpha = (this.dim - 0.5) * 2;
    for (const [q, text] of note.lines) if (text) { const [x, y] = this.at(q.x, q.y); Math.hypot(x - mx, y - my) > 150 ? pill(text, (x + mx) / 2, (y + my) / 2) : pill(text, ...side((y + my) / 2)); }
    if (note.tag) up < 22 ? pill(note.tag, ...side(my)) : pill(note.tag, mx, up);
    ctx.globalAlpha = 1;
  }
}
