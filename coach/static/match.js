import { Board } from "./board.js";
import { api, day, h, mapName, num, player, post, result, svg, tell, tone } from "./ui.js";

const AREAS = ["Aim", "Stellung", "Granaten"];
const AREA_INFO = { Aim: "Fadenkreuz und Schießen in Bewegung", Stellung: "Trades, offene Winkel, Re-Peeks, Standzeit", Granaten: "Wirksame Flashes, übrige Granaten" };

/** Match-Ansicht mit Reitern. Gibt eine Aufräumfunktion zurück. */
export async function matchPage(app, match, info, who, tab, alive) {
  const id = player(match, who) ? who : player(match, info.me) ? info.me : null;
  const me = player(match, id), res = result(match, id);
  let ctx = null, keys = null, board = null;
  const body = h("div", { class: "stack big" });
  const names = { uebersicht: "Übersicht", analyse: "Deine Analyse", replay: "2D-Replay", coach: "Coach fragen" };
  const panes = {};
  const tabs = h("div", { class: "tabs", role: "tablist" }, Object.entries(names).map(([k, n]) => h("button", { role: "tab", "data-k": k, disabled: !me && k !== "uebersicht", onclick: () => open(k) }, n)));
  const cover = h("header", { class: "hero" },
    h("div", { class: "row wrap" }, h("div", { class: "score" }, h("span", {}, me ? res.word : "Ergebnis"), h("b", {}, h("span", { class: res.tone }, String(res.mine)), `:${res.theirs}`)),
      h("p", { class: "meta" }, `${day(match)}, ${match.file}`)),
    h("div", { class: "row wrap" }, h("span", { class: "chip" }, mapName(match.map)),
      me ? h("span", { class: "chip" }, `${me.name}: ${me.kills} / ${me.deaths} / ${me.assists}`) : null,
      me && id !== info.me ? h("button", { class: "link", onclick: async () => { try { await post(`/matches/${match.id}/me/${id}`); dispatchEvent(new Event("hashchange")); } catch (e) { tell(e); } } }, "Das bin ich") : null),
    tabs);
  cover.style.setProperty("--map", `url("/api/radar/${encodeURIComponent(match.map)}.png")`);
  const cleanup = () => { if (board) board.stopped = true; if (keys) removeEventListener("keydown", keys); };

  function open(k) {
    if (!panes[k]) k = "uebersicht";
    for (const t of tabs.children) t.setAttribute("aria-selected", t.dataset.k === k);
    if (board && k !== "replay") board.playing = false;
    history.replaceState(null, "", `#/m/${match.id}${id ? `/${id}/${k}` : ""}`);
    body.replaceChildren(panes[k]);
    if (k === "replay" && ctx) { ctx.start(); body.scrollIntoView(); }
  }
  app.replaceChildren(h("div", { class: "page" }, cover, body));
  panes.uebersicht = overview(match, id, info);
  if (!me) { open("uebersicht"); return cleanup; }

  const wait = h("p", { class: "card pad", "aria-live": "polite" }, "Dein Match wird ausgewertet");
  panes.analyse = panes.replay = panes.coach = wait;
  open(tab ?? "uebersicht");
  const url = `/matches/${match.id}`;
  const run = async (query = "") => {
    await post(`${url}/analyse/${id}${query}`);
    for (;;) {
      const s = await api(`${url}/status/${id}`);
      if (!alive()) return false;
      if (s.state === "done") return true;
      if (s.state === "error") throw new Error(s.text);
      wait.textContent = s.text;
      await new Promise((r) => setTimeout(r, query ? 1000 : 150));
    }
  };
  (async () => {
    try {
      const s = await api(`${url}/status/${id}`);
      if (s.state !== "done" && !(await run())) return;
      const [rep, radar, types] = await Promise.all([api(`${url}/report/${id}`), api(`/radar/${match.map}`), api("/types")]);
      if (!alive()) return;
      const jump = (scene) => { open("replay"); ctx.show(scene.round, scene); };
      const goRound = (n) => { open("replay"); ctx.show(n); };
      const redo = async (query) => { panes.analyse = panes.coach = wait; open("analyse"); try { if (await run(query)) dispatchEvent(new Event("hashchange")); } catch (e) { wait.textContent = e.message; } };
      ctx = replay(match, rep, radar, types, id, (b, k) => { board = b; keys = k; });
      panes.analyse = analysis(match, rep, types, id, jump, goRound, () => redo("?ai=true"), info.maps && (() => redo()));
      panes.replay = ctx.el;
      panes.coach = chat(match, rep, id, jump, () => board?.round?.num ?? null);
      open(tabs.querySelector("[aria-selected=true]").dataset.k);
    } catch (e) { if (alive()) wait.textContent = e.message; }
  })();
  return cleanup;
}

function overview(match, id, info) {
  const all = match.info.players, known = !!player(match, id);
  const cols = [
    ["K / D / A", (p) => `${p.kills} / ${p.deaths} / ${p.assists}`, null, null, "Kills, Tode, Assists"],
    ["K/D", (p) => num((p.kills / Math.max(1, p.deaths)).toFixed(2)), (p) => p.kills / Math.max(1, p.deaths), [1.1, 0.9], "Kills geteilt durch Tode"],
    ["ADR", (p) => num(p.adr), (p) => p.adr, [85, 65], "Schaden pro Runde"],
    ["KAST", (p) => num(p.kast, p.kast == null ? "" : " %"), (p) => p.kast, [74, 65], "Runden mit Kill, Assist, Überleben oder getradetem Tod"],
    ["HS", (p) => num(p.headshot_pct, p.headshot_pct == null ? "" : " %"), null, null, "Anteil der Kills per Kopfschuss"],
    ...AREAS.map((a) => [a, (p) => num(p.ratings?.[a], p.ratings?.[a] == null ? "" : " %"), (p) => p.ratings?.[a], [75, 50], `Runden ohne gemessenen Fehler: ${AREA_INFO[a]}`]),
  ];
  const best = cols.map(([, , v]) => (v ? Math.max(...all.map((p) => v(p) ?? -1)) : null));
  const pick = async (p) => {
    if (!player(match, info.me)) { try { await post(`/matches/${match.id}/me/${p.steamid}`); } catch (e) { return tell(e); } }
    location.hash = `#/m/${match.id}/${p.steamid}/analyse`;
  };
  const top = Math.max(...all.map((p) => p.won ?? 0));
  const sides = ["T", "CT"].map((s) => all.filter((p) => p.side === s)).filter((t) => t.length).sort((a, b) => (b[0].won ?? 0) - (a[0].won ?? 0));
  const team = (list) => {
    const won = list[0].won ?? 0, total = match.info.rounds.length, word = won * 2 === total ? "Unentschieden" : won === top ? "Sieg" : "Niederlage", t = word === "Sieg" ? "good" : word === "Niederlage" ? "bad" : "";
    return h("tbody", {}, h("tr", { class: "teamhead" }, h("th", { scope: "rowgroup" }, `Team mit ${won} Runden `, h("span", { class: `tag ${t}` }, word)), cols.map(([n, , , , tip]) => h("th", { scope: "col", class: "n", title: tip }, n))),
      [...list].sort((a, b) => b.adr - a.adr).map((p) => h("tr", { class: p.steamid === id ? "me" : "", onclick: () => pick(p) },
        h("th", { scope: "row", class: `edge ${t}` }, h("button", { class: "name", title: `Analyse für ${p.name} öffnen` }, p.name), p.steamid === info.me ? h("span", { class: "tag" }, "Du") : null),
        cols.map(([, text, v, lim], i) => h("td", { class: `n ${lim ? tone(v(p), ...lim) : ""}` }, text(p), best[i] > 0 && v(p) === best[i] ? h("span", { class: "star", title: "Bester Wert im Match" }, "★") : null)))));
  };
  return h("div", { class: "stack big" },
    known ? null : h("section", { class: "card pad callout" }, h("h2", {}, "Wer bist du?"), h("p", { class: "soft" }, "Klicke auf deinen Namen, dann öffnet sich deine Analyse. Das Programm merkt sich dich für die nächsten Matches.")),
    h("section", { class: "card" }, h("div", { class: "scroll" }, h("table", { class: "board" }, sides.map(team)))),
    h("p", { class: "soft small" }, "Aim, Stellung und Granaten zeigen, in wie viel Prozent der Runden das Programm keinen Fehler gemessen hat. Klicke auf einen Spieler, um seine Analyse zu öffnen."));
}

function gauge(label, value, avg) {
  const R = 52, at = (v) => { const a = Math.PI * (1 + v / 100); return [70 + R * Math.cos(a), 66 + R * Math.sin(a)]; };
  const arc = (to) => { const [x, y] = at(to); return `M${70 - R} 66A${R} ${R} 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)}`; };
  const s = svg("svg", { viewBox: "0 0 140 78", role: "img", "aria-label": `${label}: ${value ?? "nicht messbar"} Prozent, Schnitt im Match ${avg} Prozent` });
  s.append(svg("path", { d: arc(100), class: "rail" }));
  if (value) s.append(svg("path", { d: arc(value), class: "fill" }));
  const a = Math.PI * (1 + avg / 100), p = (r) => `${(70 + r * Math.cos(a)).toFixed(1)} ${(66 + r * Math.sin(a)).toFixed(1)}`;
  s.append(svg("path", { d: `M${p(R - 8)}L${p(R + 8)}`, class: "tick" }));
  const diff = value - avg, text = value == null ? "Nicht messbar" : Math.abs(diff) < 5 ? "Im Schnitt" : diff > 0 ? "Über dem Schnitt" : "Unter dem Schnitt";
  return h("div", { class: `gauge ${value == null || Math.abs(diff) < 5 ? "" : diff > 0 ? "good" : "bad"}`, title: `${AREA_INFO[label]}. Strich: Schnitt aller Spieler (${avg} %)` }, h("h3", {}, label), s, h("b", {}, num(value, value == null ? "" : " %")), h("span", {}, text));
}

function analysis(match, rep, types, id, jump, goRound, withAi, again) {
  const byId = Object.fromEntries(rep.scenes.map((s) => [s.id, s]));
  const all = match.info.players, mine = rep.ratings ?? player(match, id).ratings ?? {};
  const avg = (a) => Math.round(all.reduce((n, p) => n + (p.ratings?.[a] ?? 0), 0) / all.length);
  const counts = Object.entries(types).map(([k, t]) => [k, t.title, rep.scenes.filter((s) => s.type === k).length]).sort((a, b) => b[2] - a[2]);
  const most = Math.max(1, ...counts.map((c) => c[2]));
  const peak = Math.max(100, Math.ceil(Math.max(...rep.rounds.map((r) => r.damage ?? 0)) / 50) * 50);
  const lines = Array.from({ length: Math.floor(peak / 100) + 1 }, (_, n) => n * 100);
  const col = (r) => {
    const bad = rep.scenes.filter((s) => s.round === r.num), text = `Runde ${r.num}, ${r.side}-Seite, ${r.won ? "gewonnen" : "verloren"}: ${r.damage} Schaden, ${r.kills} Kills, ${r.died ? "gestorben" : "überlebt"}, ${bad.length} Fehler`;
    const bar = h("i", { class: `bar2 ${r.won ? "good" : "bad"}` }); bar.style.height = `${((r.damage ?? 0) / peak) * 100}%`;
    return h("button", { class: "round", "aria-label": text, onclick: () => goRound(r.num) }, h("span", { class: "plot" }, bar), h("b", {}, String(r.num)), h("span", { class: r.won ? "good" : "bad" }, r.won ? "S" : "N"), h("span", { class: `side ${r.side}` }, r.side),
      h("span", { class: "dots" }, bad.slice(0, 5).map(() => h("i"))), h("span", { class: "tipbox" }, h("b", {}, `Runde ${r.num}, ${r.won ? "gewonnen" : "verloren"}`), `${r.damage} Schaden, ${r.kills} Kills`, h("br"), `${r.died ? "Gestorben" : "Überlebt"}, ${bad.length} Fehler`));
  };
  const axis = h("div", { class: "axis", "aria-hidden": "true" }, lines.map((v) => { const e = h("span", {}, String(v)); e.style.bottom = `${(v / peak) * 100}%`; return e; }));
  const row = (s) => h("button", { class: "scene", onclick: () => jump(s) }, h("b", {}, `Runde ${s.round}`), h("span", {}, s.text, h("br"), h("span", { class: "soft" }, `${s.facts.Ort}, ${s.facts.Lage}`)), h("span", { class: "tip" }, rep.tips[s.id] ?? types[s.type]?.fix ?? ""));
  const ai = h("div");
  if (!rep.ai.used) api("/ai").then((a) => a.model && ai.append(h("p", { class: "note" }, "Auf deinem PC ist ein KI-Modell installiert. ", h("button", { class: "link", onclick: withAi }, "Tipps mit KI ausformulieren")))).catch(() => {});
  return h("div", { class: "stack big" },
    rep.ai.note ? h("p", { class: "note" }, rep.ai.note) : null,
    rep.unchecked.length ? h("p", { class: "note" }, `Für ${mapName(match.map)} fehlen Kartendaten. Nicht geprüft: ${rep.unchecked.join(", ")}. `, again ? h("button", { class: "link", onclick: again }, "Neu auswerten") : null) : null,
    rep.summary ? h("p", { class: "lead" }, rep.summary) : null,
    h("div", { class: "grid two" },
      h("section", { class: "card" }, h("header", {}, h("h2", {}, "Runden ohne Fehler"), h("span", { class: "soft small" }, "Strich: Schnitt im Match")), h("div", { class: "gauges" }, AREAS.map((a) => gauge(a, mine[a], avg(a))))),
      h("section", { class: "card" }, h("header", {}, h("h2", {}, "Fehler nach Art")), h("ul", { class: "hbars" }, counts.map(([, t, n]) => { const f = h("i"); f.style.width = `${(n / most) * 100}%`; return h("li", {}, h("span", {}, t), h("span", { class: "rail" }, f), h("b", {}, String(n))); })))),
    h("section", { class: "card" }, h("header", {}, h("h2", {}, "Schaden pro Runde"), h("span", { class: "soft small" }, "S gewonnen, N verloren, roter Punkt: Fehler. Klick öffnet die Runde.")), h("div", { class: "chart" }, axis, h("div", { class: "cols" }, rep.rounds.map(col)))),
    rep.weaknesses.length ? [h("h2", { class: "title" }, "Daran solltest du arbeiten"), rep.weaknesses.map((w) => h("section", { class: "card" }, h("header", {}, h("h2", {}, w.title), h("span", { class: "tag bad" }, `${w.count}-mal`)),
      h("div", { class: "pad stack" }, h("p", {}, w.analysis ?? w.why), h("p", { class: "goal" }, w.goal ?? w.fix), h("div", { class: "scenes" }, w.scenes.map((s) => row(byId[s]))), h("p", {}, h("b", {}, "Übung: "), w.drill))))] : h("p", { class: "lead" }, "Keine der geprüften Fehlerarten kam vor. Starkes Match."),
    h("section", { class: "card" }, h("header", {}, h("h2", {}, "Messwerte")), h("dl", { class: "metrics" }, Object.entries(rep.metrics).filter(([, m]) => m.wert != null).map(([k, m]) => h("div", {}, h("dt", {}, k), h("dd", {}, num(m.wert, m.einheit === "%" ? " %" : m.einheit === "m" ? " m" : m.einheit)), h("dd", { class: "soft small" }, m.basis))))),
    ai);
}

function replay(match, rep, radar, types, id, register) {
  const canvas = h("canvas", { role: "img", "aria-label": "2D-Karte der Runde" });
  const slider = h("input", { type: "range", "aria-label": "Zeit in der Runde", oninput: () => { b.tick = +slider.value; paint(); } });
  const marks = h("div"), clock = h("span", { class: "nums" });
  const playBtn = h("button", { class: "btn", onclick: () => toggle() }, "Abspielen");
  const speed = h("button", { class: "link", title: "Tempo ändern", onclick: () => { b.speed = { 1: 2, 2: 4, 4: 0.5, 0.5: 1 }[b.speed]; speed.textContent = `${num(b.speed)}x`; } }, "1x");
  const strip = h("div", { class: "strip" }, rep.rounds.map((r) => h("button", { class: r.won ? "won" : "lost", "data-n": r.num, title: `Runde ${r.num}, ${r.side}, ${r.won ? "gewonnen" : "verloren"}`, onclick: () => show(r.num) }, String(r.num), rep.scenes.some((s) => s.round === r.num) ? h("i") : null)));
  const cache = {};
  let b = null, turn = 0;
  const paint = () => {
    if (!b.round) return;
    slider.value = b.tick;
    const s = Math.max(0, Math.floor((b.tick - b.round.live) / b.round.rate));
    clock.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    playBtn.textContent = b.playing ? "Pause" : "Abspielen";
  };
  const toggle = () => { if (!b?.round) return; if (b.tick >= b.round.end) b.tick = b.round.live; b.playing = !b.playing; paint(); };
  async function show(n, scene = null) {
    const mine = ++turn;
    b.playing = false;
    let data;
    try { data = cache[n] ??= await api(`/matches/${match.id}/rounds/${n}`); } catch (e) { return tell(e); }
    if (mine !== turn) return;
    b.setRound(data); b.scene = scene;
    slider.min = data.live; slider.max = data.end;
    marks.replaceChildren(...rep.scenes.filter((s) => s.round === n).map((s) => { const m = h("button", { title: s.text, "aria-label": `Fehler: ${s.text}`, onclick: () => show(n, s) }); m.style.left = `${((s.tick - data.live) / (data.end - data.live)) * 100}%`; return m; }));
    for (const x of strip.children) x.setAttribute("aria-pressed", x.dataset.n == n);
    for (const x of list.children) { const on = x.dataset.id === scene?.id; x.setAttribute("aria-current", on); if (on) list.scrollTop = x.offsetTop - list.offsetTop - 60; }
    if (scene) { b.tick = Math.max(data.live, scene.tick - data.rate * 3.5); b.playing = true; }
    paint();
  }
  const list = h("div", { class: "scenes long" });
  const sel = h("select", { "aria-label": "Fehlerart", onchange: () => fill() }, h("option", { value: "" }, `Alle Fehler (${rep.scenes.length})`),
    Object.entries(types).map(([k, t]) => [k, t, rep.scenes.filter((s) => s.type === k).length]).filter((x) => x[2]).map(([k, t, n]) => h("option", { value: k }, `${t.title} (${n})`)));
  const fill = () => list.replaceChildren(...rep.scenes.filter((s) => !sel.value || s.type === sel.value).map((s) => h("button", { class: "scene", "data-id": s.id, onclick: () => show(s.round, s) }, h("b", {}, `Runde ${s.round}`), h("span", {}, s.text, h("br"), h("span", { class: "soft" }, `${s.facts.Ort}, ${s.facts.Lage}`)), h("span", { class: "tip" }, rep.tips[s.id] ?? ""))));
  fill();
  const keys = (e) => {
    if (!canvas.isConnected || !b?.round || (/INPUT|SELECT|BUTTON/.test(e.target.tagName) && e.target !== slider)) return;
    if (e.code === "Space") { e.preventDefault(); toggle(); }
    if (e.code === "ArrowLeft" || e.code === "ArrowRight") { e.preventDefault(); b.tick = Math.min(b.round.end, Math.max(b.round.live, b.tick + (e.code === "ArrowLeft" ? -2 : 2) * b.round.rate)); paint(); }
  };
  return {
    el: h("div", { class: "table" }, h("section", { class: "card pad boardcol" }, canvas, h("div", { class: "play" }, playBtn, h("div", { class: "track" }, slider, marks), clock, speed), strip), h("section", { class: "card" }, h("header", {}, h("h2", {}, "Fehlerszenen"), sel), list)),
    start() {
      if (b) return;
      b = new Board(canvas, match.map, radar, id, paint);
      addEventListener("keydown", keys);
      register(b, keys);
      const first = rep.scenes.find((s) => s.id === rep.weaknesses[0]?.scenes[0]);
      const n = turn;
      show(first?.round ?? rep.rounds[0].num, first).then(() => { if (first && turn === n + 1) { b.playing = false; b.tick = first.tick; paint(); } });
    },
    show,
  };
}

function chat(match, rep, id, jump, round) {
  const byId = Object.fromEntries(rep.scenes.map((s) => [s.id, s])), talk = [];
  const log = h("div", { class: "chat", "aria-live": "polite" });
  const linked = (text) => text.split(/(\[S\d+\])/).map((p) => { const s = byId[p.slice(1, -1)]; return /^\[S\d+\]$/.test(p) ? (s ? h("button", { onclick: () => jump(s) }, `Runde ${s.round}`) : "") : p; });
  const add = (m) => { const el = h("div", { class: `msg ${m.role}` }, linked(m.content)); log.append(el); return el; };
  const ideas = [`Was war in Runde ${rep.scenes[0]?.round ?? 1} mein Fehler?`, "Wie ist mein Aim?", "Was lief gut?", "Welche Übungen soll ich machen?"];
  const input = h("input", { placeholder: "Deine Frage zum Match", maxlength: 1000, "aria-label": "Deine Frage" }), go = h("button", { class: "btn" }, "Fragen");
  const quick = h("div", { class: "row wrap" }, ideas.map((t) => h("button", { class: "chip", onclick: () => { input.value = t; form.requestSubmit(); } }, t)));
  const form = h("form", { class: "ask", onsubmit: async (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text || go.disabled) return;
    const history = talk.slice(-6);
    add({ role: "user", content: text });
    input.value = ""; go.disabled = true;
    const out = add({ role: "assistant", content: "Der Coach denkt nach" });
    let full = "", failed = "";
    try {
      const r = await fetch(`/api/matches/${match.id}/chat/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, history, round: round() }) });
      if (!r.ok) throw new Error("Die Frage konnte nicht gesendet werden.");
      const read = r.body.pipeThrough(new TextDecoderStream()).getReader();
      for (let buf = ""; ; ) {
        const { done, value } = await read.read();
        if (done) break;
        const lines = (buf += value).split("\n"); buf = lines.pop();
        for (const l of lines) { const m = JSON.parse(l); if (m.error) failed = m.error; else full += m.t; }
        out.replaceChildren(...linked(full));
      }
    } catch (err) { failed = err.message; }
    if (failed || !full) out.append(h("p", { class: "err" }, failed || "Keine Antwort erhalten. Versuch es noch einmal."));
    else talk.push({ role: "user", content: text }, { role: "assistant", content: full.slice(0, 6000) });
    go.disabled = false; input.focus();
  } }, input, go);
  return h("section", { class: "card" }, h("header", {}, h("h2", {}, "Coach fragen")), h("div", { class: "pad stack" }, quick, log, form));
}
