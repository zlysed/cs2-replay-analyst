// 2D-Karte: spielt eine Runde ab und kreist Fehler ein.
const C = { T: "#e6b655", CT: "#7bb8ea", chalk: "#ff7a66", text: "#f1eff6" };
const SIZE = 1024;
const images = {};
const image = (src) => (images[src] ??= Object.assign(new Image(), { src }));

export class Board {
  constructor(canvas, map, info, me, onTick) {
    Object.assign(this, { canvas, map, info, me, onTick, tick: 0, playing: false, speed: 1, round: null, scene: null });
    this.ctx = canvas.getContext("2d");
    this.top = info.scale ? image(`/api/radar/${map}.png`) : null;
    this.low = info.lower != null ? image(`/api/radar/${map}_lower.png`) : null;
    this.stopped = false;
    let last = performance.now();
    const loop = (now) => {
      if (this.stopped) return;
      const dt = Math.min(now - last, 200) / 1000;
      last = now;
      if (this.playing && this.round) {
        this.tick += dt * this.round.rate * this.speed;
        if (this.tick >= this.round.end) { this.tick = this.round.end; this.playing = false; }
        this.onTick();
      }
      this.draw();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
  setRound(round) {
    this.round = round;
    this.tick = round.live;
    if (!this.info.scale) this.fit();
  }
  fit() { // Karte ohne Radarbild: Ausschnitt aus den Laufwegen
    const xs = this.round.players.flatMap((p) => p.x.filter(Boolean)), ys = this.round.players.flatMap((p) => p.y.filter(Boolean));
    const x0 = Math.min(...xs), y1 = Math.max(...ys), span = Math.max(Math.max(...xs) - x0, y1 - Math.min(...ys)) * 1.1 || 1;
    this.auto = { x: x0 - span * 0.04, y: y1 + span * 0.04, scale: span / SIZE };
  }
  px(x, y) {
    const i = this.info.scale ? this.info : this.auto;
    return [(x - i.x) / i.scale, (i.y - y) / i.scale];
  }
  frame() { // Position zwischen zwei Bildern
    const t = this.round.ticks;
    let lo = 0, hi = t.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; t[m] <= this.tick ? (lo = m) : (hi = m - 1); }
    const n = Math.min(lo + 1, t.length - 1);
    return [lo, n, n === lo ? 0 : (this.tick - t[lo]) / (t[n] - t[lo])];
  }
  draw() {
    const { ctx, canvas, round } = this;
    const w = Math.round(canvas.clientWidth * devicePixelRatio);
    if (!w) return;
    if (canvas.width !== w) canvas.width = canvas.height = w;
    ctx.setTransform(w / SIZE, 0, 0, w / SIZE, 0, 0);
    ctx.clearRect(0, 0, SIZE, SIZE);
    if (!round) return;
    const [a, b, f] = this.frame();
    const mix = (v) => v[a] + (v[b] - v[a]) * f;
    const mine = round.players.find((p) => p.steamid === this.me);
    const isLow = (z) => this.low && z < this.info.lower;
    const low = isLow(mine.z[a]);
    const img = low ? this.low : this.top;
    if (img?.complete && img.naturalWidth) { ctx.filter = "brightness(1.4) saturate(.75)"; ctx.drawImage(img, 0, 0, SIZE, SIZE); ctx.filter = "none"; }
    const unit = 1 / (this.info.scale ?? this.auto.scale);

    for (const s of round.areas) if (this.tick >= s.from && this.tick <= s.to && isLow(s.z) == low) {
      const [x, y] = this.px(s.x, s.y);
      ctx.beginPath(); ctx.arc(x, y, (s.kind === "smokes" ? 144 : 130) * unit, 0, 7);
      ctx.fillStyle = s.kind === "smokes" ? "rgba(214,224,226,.55)" : "rgba(240,120,50,.5)"; ctx.fill();
    }
    for (const s of round.flashes) { const d = (this.tick - s.tick) / round.rate; if (d >= 0 && d < 0.5) {
      const [x, y] = this.px(s.x, s.y);
      ctx.beginPath(); ctx.arc(x, y, 10 + d * 60, 0, 7); ctx.fillStyle = `rgba(255,255,255,${0.9 - d * 1.8})`; ctx.fill();
    } }
    for (const k of round.kills) if (k.tick <= this.tick) {
      const v = round.players.find((p) => p.steamid === k.v);
      if (!v) continue;
      const i = Math.max(0, round.ticks.findIndex((t) => t >= k.tick) - 1);
      const [x, y] = this.px(v.x[i], v.y[i]);
      ctx.strokeStyle = C[v.side]; ctx.globalAlpha = 0.65; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(x - 6, y - 6); ctx.lineTo(x + 6, y + 6); ctx.moveTo(x + 6, y - 6); ctx.lineTo(x - 6, y + 6); ctx.stroke(); ctx.globalAlpha = 1;
    }
    ctx.textAlign = "center"; ctx.font = "600 15px Bahnschrift, sans-serif";
    for (const p of round.players) {
      if (p.hp[a] <= 0 || !p.side) continue;
      const [x, y] = this.px(mix(p.x), mix(p.y));
      const yaw = (-p.yaw[a] * Math.PI) / 180, me = p === mine;
      ctx.globalAlpha = isLow(p.z[a]) === low || !this.low ? 1 : 0.35;
      if (round.shots.some((s) => s.p === p.steamid && this.tick - s.tick >= 0 && this.tick - s.tick < 6)) {
        ctx.strokeStyle = "rgba(255,255,255,.8)"; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(yaw) * 220, y + Math.sin(yaw) * 220); ctx.stroke();
      }
      ctx.fillStyle = C[p.side];
      ctx.beginPath(); ctx.moveTo(x + Math.cos(yaw) * 20, y + Math.sin(yaw) * 20);
      ctx.arc(x, y, me ? 11 : 9, yaw + 0.7, yaw - 0.7 + Math.PI * 2); ctx.closePath(); ctx.fill();
      if (me) { ctx.strokeStyle = "#fff"; ctx.lineWidth = 3; ctx.stroke(); }
      ctx.lineWidth = 4; ctx.strokeStyle = "rgba(20,18,28,.85)"; ctx.fillStyle = me ? "#fff" : C.text;
      const name = me ? "Du" : p.name.slice(0, 14);
      ctx.strokeText(name, x, y - 17); ctx.fillText(name, x, y - 17);
      ctx.globalAlpha = 1;
    }
    this.mark(mine, a);
  }
  mark(mine, a) { // Kreidekreis um die Fehlerstelle
    const s = this.scene;
    if (!s || s.round !== this.round.num || Math.abs(this.tick - s.tick) > this.round.rate * 4) return;
    const i = Math.max(0, this.round.ticks.findIndex((t) => t >= s.tick) - 1);
    const { ctx } = this, [x, y] = this.px(mine.x[i], mine.y[i]);
    ctx.strokeStyle = C.chalk; ctx.lineCap = "round"; ctx.lineWidth = 4;
    ctx.beginPath();
    for (let n = 0; n <= 44; n++) {
      const w = (n / 40) * Math.PI * 2 - 1.2, r = 38 + Math.sin(n * 0.9) * 1.4 + n * 0.12;
      ctx.lineTo(x + Math.cos(w) * r * 1.08, y + Math.sin(w) * r);
    }
    ctx.stroke();
    ctx.lineWidth = 2.5; ctx.setLineDash([9, 8]);
    for (const n of s.others) {
      const q = this.round.players.find((p) => p.name === n && p.side !== mine.side);
      if (!q) continue;
      const [qx, qy] = this.px(q.x[i], q.y[i]), d = Math.hypot(qx - x, qy - y);
      if (d > 60) { ctx.beginPath(); ctx.moveTo(x + ((qx - x) / d) * 44, y + ((qy - y) / d) * 44); ctx.lineTo(qx - ((qx - x) / d) * 16, qy - ((qy - y) / d) * 16); ctx.stroke(); }
    }
    ctx.setLineDash([]);
  }
}
