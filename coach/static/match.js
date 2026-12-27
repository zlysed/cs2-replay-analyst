import { Board } from "./board.js";
import { api, day, glue, h, icon, mapName, num, player, post, result, tell, tone } from "./ui.js";

const AREAS = ["Aim", "Stellung", "Granaten"];
const AREA_INFO = { Aim: "Fadenkreuz und Schießen in Bewegung", Stellung: "Trades, offene Winkel, Re-Peeks, Standzeit", Granaten: "Wirksame Flashes, übrige Granaten" };
const single = { goal: "Halte einen Winkel und stell dich so, dass der Rest zu ist.", why: "Der Gegner kam aus einem Winkel, in den du nicht geschaut hast. Bis du dich gedreht hast, schießt er schon." };
/** Ordnet jede Szene ihrer Anzeigeart zu (s.kind): Ein einzelner Gegner im Rücken heißt anders als mehrere offene Winkel. */
function sortKinds(rep, types) {
  for (const s of rep.scenes) s.kind = s.type !== "multi_angle" || s.facts["Gegner mit Sicht auf dich"] > 1 ? s.type : s.facts["Killer neben Blickrichtung in Grad"] >= 130 ? "behind" : "side";
  const all = { ...types };
  for (const w of rep.weaknesses) if (!rep.scenes.some((s) => s.type === w.type && s.kind !== w.type)) all[w.type] = { ...types[w.type], ...w };
  for (const [k, title] of [["side", "Von der Seite erwischt"], ["behind", "Von hinten erwischt"]]) if (rep.scenes.some((s) => s.kind === k)) all[k] = { ...types.multi_angle, ...single, title };
  return all;
}
const place = (s) => `${s.facts.Ort}, ${s.facts.Lage}`;

/** Match-Ansicht mit Reitern. Gibt eine Aufräumfunktion zurück. */
export async function matchPage(app, match, info, who, tab, alive) {
  const id = player(match, who) ? who : player(match, info.me) ? info.me : null;
  const me = player(match, id), res = result(match, id), other = me && info.me && id !== info.me;
  let ctx = null, keys = null, still = null;
  const boards = [];
  const body = h("div", { class: "pane" });
  const names = { uebersicht: "Übersicht", analyse: other ? "Analyse" : "Deine Analyse", replay: "2D-Replay", coach: "Coach fragen" };
  const panes = {};
  const tabs = h("div", { class: "tabs", role: "tablist" }, Object.entries(names).map(([k, n]) => h("button", { role: "tab", "data-k": k, disabled: !me && k !== "uebersicht", onclick: () => open(k) }, n)));
  const claim = async () => { try { await post(`/matches/${match.id}/me/${id}`); dispatchEvent(new Event("hashchange")); } catch (e) { tell(e); } };
  const head = h("header", { class: "matchbar" },
    h("div", { class: "result" }, h("h1", {}, mapName(match.map)), h("b", { class: "score" }, `${res.mine}:${res.theirs}`), me ? h("span", { class: res.tone }, res.word) : null,
      me && id !== info.me ? h("span", { class: "soft who" }, me.name, " ", h("button", { class: "link", onclick: claim }, "Das bin ich")) : h("span", { class: "soft who date", title: match.file }, day(match))),
    tabs);
  const cleanup = () => { for (const b of boards) b.stopped = true; if (keys) removeEventListener("keydown", keys); };

  function open(k) {
    if (!panes[k]) k = "uebersicht";
    for (const t of tabs.children) t.setAttribute("aria-selected", t.dataset.k === k);
    for (const b of boards) b.playing = false;
    history.replaceState(null, "", `#/m/${match.id}${id ? `/${id}/${k}` : ""}`);
    body.replaceChildren(panes[k]);
    scrollTo(0, 0);
    if (k === "replay" && ctx) ctx.start();
    if (k === "analyse") still?.start();
  }
  app.replaceChildren(head, body);
  panes.uebersicht = overview(match, id, info);
  if (!me) { open("uebersicht"); return cleanup; }

  const text = h("p", { "aria-live": "polite" }, "Dein Match wird ausgewertet"), wait = h("div", { class: "waiting" }, text);
  panes.analyse = panes.replay = panes.coach = wait;
  open(tab ?? "analyse");
  const url = `/matches/${match.id}`;
  const run = async (query = "") => {
    await post(`${url}/analyse/${id}${query}`);
    for (;;) {
      const s = await api(`${url}/status/${id}`);
      if (!alive()) return false;
      if (s.state === "done") return true;
      if (s.state === "error") throw new Error(s.text);
      text.textContent = s.text;
      await new Promise((r) => setTimeout(r, query ? 1000 : 150));
    }
  };
  (async () => {
    try {
      const s = await api(`${url}/status/${id}`);
      if (s.state !== "done" && !(await run())) return;
      const [rep, radar, known] = await Promise.all([api(`${url}/report/${id}`), api(`/radar/${match.map}`), api("/types")]);
      if (!alive()) return;
      const types = sortKinds(rep, known);
      const cache = {}, rounds = (n) => (cache[n] ??= api(`${url}/rounds/${n}`).catch((e) => { delete cache[n]; throw e; }));
      const jump = (scene) => { open("replay"); ctx.show(scene.round, scene, true); };
      const goRound = (n) => { open("replay"); ctx.show(n); };
      const redo = async (query) => { panes.analyse = panes.coach = wait; open("analyse"); try { if (await run(query)) dispatchEvent(new Event("hashchange")); } catch (e) { text.textContent = e.message; } };
      ctx = replay(match, rep, radar, types, id, rounds, (b, k) => { boards.push(b); keys = k; });
      still = freeze(match, rep, radar, types, id, rounds, jump, goRound, (b) => boards.push(b));
      panes.analyse = analysis(match, rep, types, id, still, goRound, () => redo("?ai=true"), info.maps && (() => redo()));
      panes.replay = ctx.el;
      panes.coach = chat(match, rep, id, jump, () => ctx.round());
      open(tabs.querySelector("[aria-selected=true]").dataset.k);
    } catch (e) { if (alive()) text.textContent = e.message; }
  })();
  return cleanup;
}

function overview(match, id, info) {
  const all = match.info.players, known = !!player(match, id);
  const cols = [
    ["K / D / A", (p) => `${p.kills} / ${p.deaths} / ${p.assists}`, null, null, "Kills, Tode, Assists"],
    ["K/D", (p) => num((p.kills / Math.max(1, p.deaths)).toFixed(2)), (p) => p.kills / Math.max(1, p.deaths), null, "Kills geteilt durch Tode"],
    ["ADR", (p) => num(p.adr), (p) => p.adr, null, "Schaden pro Runde"],
    ["KAST", (p) => num(p.kast, p.kast == null ? "" : " %"), (p) => p.kast, null, "Runden mit Kill, Assist, Überleben oder getradetem Tod"],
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
    const won = list[0].won ?? 0, total = match.info.rounds.length, word = won * 2 === total ? "Unentschieden" : won === top ? "Sieg" : "Niederlage";
    return h("tbody", {}, h("tr", { class: "teamhead" }, h("th", { scope: "rowgroup" }, h("b", {}, String(won)), word), cols.map(([n, , , , tip]) => h("th", { scope: "col", class: "n", title: tip }, n))),
      [...list].sort((a, b) => b.adr - a.adr).map((p) => h("tr", { class: p.steamid === id ? "me" : "", onclick: () => pick(p) },
        h("th", { scope: "row" }, h("button", { class: "name", title: `Analyse für ${p.name} öffnen` }, p.name), p.steamid === info.me ? h("span", { class: "tag" }, "Du") : null),
        cols.map(([, text, v, lim], i) => { const first = best[i] > 0 && v(p) === best[i]; return h("td", { class: `n ${first ? "best" : ""} ${lim ? tone(v(p), ...lim) : ""}`, title: first ? "Bester Wert im Match" : null }, text(p)); }))));
  };
  return h("div", { class: "page" },
    known ? null : h("div", { class: "askme" }, h("h2", {}, "Wer bist du?"), h("p", {}, "Klick auf deinen Namen. Das Programm merkt sich dich für die nächsten Matches.")),
    h("div", { class: "scroll" }, h("table", { class: "board players" }, sides.map(team))),
    h("p", { class: "legend" }, h("span", {}, h("b", {}, "Fett"), " bester Wert im Match"), h("span", {}, "Aim, Stellung und Granaten: Anteil der Runden ohne gemessenen Fehler")));
}

/** Rundenleiste, gemeinsam für Analyse und 2D-Replay. */
const strip = (rep, go, hint = () => "") => h("div", { class: "strip", role: "group", "aria-label": "Runden" }, rep.rounds.map((r) => {
  const n = rep.scenes.filter((s) => s.round === r.num).length, text = `Runde ${r.num}, ${r.side}-Seite, ${r.won ? "gewonnen" : "verloren"}, ${n} Fehler${hint(n)}`;
  return h("button", { class: r.won ? "won" : "", "data-n": r.num, title: text, "aria-label": text, onclick: () => go(r.num) }, String(r.num), h("span", {}, Array.from({ length: Math.min(n, 3) }, () => h("i"))));
}));
const press = (el, n) => { for (const x of el.children) x.setAttribute("aria-pressed", x.dataset.n == n); };

const beside = matchMedia("(max-width: 1040px) and (max-height: 700px) and (min-width: 700px)"); // Text links neben der Karte
/** Standbild: der größte Fehler fensterfüllend auf der Karte. */
function freeze(match, rep, radar, types, id, rounds, jump, goRound, register) {
  const w0 = rep.weaknesses[0], canvas = h("canvas", { role: "img" });
  const title = h("h2"), line = h("p"), where = h("span", { class: "where" });
  const play = h("button", { class: "btn play", onclick: () => { if (b.playing) { b.playing = false; paint(); } else { b.run(); paint(); } } });
  const step = (d) => h("button", { class: "iconbtn", "aria-label": d < 0 ? "Vorige Szene" : "Nächste Szene", onclick: () => show(set[(at + d + set.length) % set.length]) }, icon(d < 0 ? "prev" : "next"));
  const nav = h("div", { class: "steps" }, step(-1), where, step(1));
  const bar = strip(rep, (n) => { const s = rep.scenes.find((x) => x.round === n); s ? show(s) : goRound(n); }, (n) => (n ? "" : ". Öffnet das 2D-Replay"));
  const more = h("button", { class: "link", onclick: () => jump(set[at]) }, "Im 2D-Replay öffnen");
  const el = h("section", { class: "still" }, canvas, h("div", { class: "say" }, title, line, h("div", { class: "row wrap" }, play, more)), nav);
  let b = null, set = [], at = 0, turn = 0, shown = null;
  const paint = () => { const on = !!b?.playing; if (shown === on) return; shown = on; play.replaceChildren(icon(on ? "pause" : "play"), on ? "Anhalten" : "Szene abspielen"); };
  async function show(s, run = false) {
    const mine = ++turn, t = types[s.kind];
    set = rep.scenes.filter((x) => x.kind === s.kind); at = set.indexOf(s);
    title.textContent = t.title; line.textContent = `${set.length}-mal in diesem Match. ${t.goal ?? t.fix}`;
    where.textContent = `Szene ${at + 1} von ${set.length}: Runde ${s.round}, ${s.facts.Ort}`;
    nav.classList.toggle("one", set.length < 2);
    canvas.setAttribute("aria-label", `Karte, Runde ${s.round}, ${place(s)}: ${s.text}`);
    press(bar, s.round);
    let data; try { data = await rounds(s.round); } catch (e) { return tell(e); }
    if (mine === turn) { b.show(data, s, run); shown = null; paint(); }
  }
  return {
    el, bar, show(s) { scrollTo({ top: 0, behavior: "smooth" }); show(s, true); },
    start() {
      if (b) return;
      b = new Board(canvas, match.map, radar, id, paint, (w, h2) => (w > 820 ? { l: w * 0.4, t: 10, r: 20, b: 40 } : { l: 10, t: 34, r: 10, b: beside.matches ? 34 : 74 }));
      register(b);
      if (w0) return show(rep.scenes.find((s) => s.id === w0.scenes[0]));
      title.textContent = "Kein Fehler gemessen"; line.textContent = "Keine der geprüften Fehlerarten kam vor. Starkes Match.";
      play.hidden = more.hidden = nav.hidden = true;
      rounds(rep.rounds[0].num).then((d) => b.show(d)).catch(tell);
    },
  };
}

function analysis(match, rep, types, id, still, goRound, withAi, again) {
  const all = match.info.players, mine = rep.ratings ?? player(match, id).ratings ?? {};
  const avg = (a) => Math.round(all.reduce((n, p) => n + (p.ratings?.[a] ?? 0), 0) / all.length);
  const value = (a) => {
    const v = mine[a], m = avg(a), d = v - m, t = v == null || Math.abs(d) < 5 ? "" : d > 0 ? "good" : "bad";
    return h("div", { title: `${AREA_INFO[a]}. Anteil der Runden ohne gemessenen Fehler, Schnitt im Match ${m} %` }, h("dt", {}, a), h("dd", {}, v == null ? "–" : [String(v), h("small", {}, " %")]), h("dd", { class: `diff ${t}` }, v == null ? "nicht messbar" : t ? `${Math.abs(d)} ${d > 0 ? "über" : "unter"} Schnitt` : "im Schnitt"));
  };
  const order = Object.fromEntries(rep.weaknesses.flatMap((w, i) => w.scenes.map((x) => [rep.scenes.find((s) => s.id === x)?.kind, i])));
  const kinds = Object.entries(types).map(([k, t]) => ({ k, t, list: rep.scenes.filter((s) => s.kind === k) }))
    .sort((a, b) => (order[a.k] ?? 9) - (order[b.k] ?? 9) || b.list.length - a.list.length);
  const none = kinds.filter((x) => !x.list.length && !rep.unchecked.includes(x.t.title)).map((x) => x.t.title);
  const fault = ({ t, list }, i) => h("details", { class: "fault", name: "fault", open: i === 0 }, h("summary", {}, h("b", {}, String(list.length)), h("span", {}, h("strong", {}, t.title), h("span", { class: "soft" }, t.goal ?? t.fix)), icon("down")),
    h("div", { class: "more" }, h("div", {}, h("p", {}, t.analysis ?? t.why), h("p", {}, h("b", {}, "Übung: "), t.drill)),
      h("ul", {}, list.map((s) => h("li", {}, h("button", { class: "shot", onclick: () => still.show(s) }, icon("play"), h("b", {}, `Runde ${s.round}`), h("span", {}, place(s))))))));
  const peak = Math.max(100, Math.ceil(Math.max(...rep.rounds.map((r) => r.damage ?? 0)) / 50) * 50);
  const col = (r) => {
    const n = rep.scenes.filter((s) => s.round === r.num).length, bar = h("i"); bar.style.height = `${((r.damage ?? 0) / peak) * 100}%`;
    return h("button", { class: `round ${r.won ? "won" : ""}`, "aria-label": `Runde ${r.num}, ${r.side}-Seite, ${r.won ? "gewonnen" : "verloren"}: ${r.damage} Schaden, ${r.kills} Kills, ${r.died ? "gestorben" : "überlebt"}, ${n} Fehler`, onclick: () => goRound(r.num) },
      h("span", { class: "plot" }, h("em", {}, String(r.damage ?? 0)), bar), h("b", {}, String(r.num)), h("span", { class: `side ${r.side}` }, r.side),
      h("span", { class: "tipbox" }, h("b", {}, `Runde ${r.num}, ${r.won ? "gewonnen" : "verloren"}`), `${r.damage} Schaden, ${r.kills} Kills`, h("br"), `${r.died ? "Gestorben" : "Überlebt"}, ${n} Fehler`));
  };
  const good = rep.ai.used ? rep.summary : rep.summary?.match(/Gut läuft.*/s)?.[0]; // der größte Fehler steht schon im Standbild
  const ai = h("div");
  if (!rep.ai.used) api("/ai").then((a) => a.model && ai.append(h("p", { class: "note" }, "Auf deinem PC ist ein KI-Modell installiert. ", h("button", { class: "link", onclick: withAi }, "Tipps mit KI ausformulieren")))).catch(() => {});
  return h("div", {},
    h("div", { class: "firstview" }, still.el, h("div", { class: "foot" }, still.bar, h("dl", { class: "values" }, AREAS.map(value)))),
    h("div", { class: "page" },
      rep.ai.note ? h("p", { class: "note" }, rep.ai.note) : null,
      rep.unchecked.length ? h("p", { class: "note" }, `Für ${mapName(match.map)} fehlen Kartendaten. Nicht geprüft: ${rep.unchecked.join(", ")}. `, again ? h("button", { class: "link", onclick: again }, "Neu auswerten") : null) : null,
      h("section", {}, h("h2", {}, "Deine Fehler"), good ? h("p", { class: "lead" }, good) : null, h("div", { class: "faults" }, kinds.filter((x) => x.list.length).map(fault)),
        none.length ? h("p", { class: "soft" }, `Nicht vorgekommen: ${none.join(", ")}.`) : null),
      h("section", {}, h("h2", {}, "Schaden pro Runde"), h("p", { class: "legend" }, h("span", {}, h("i", { class: "won" }), "Gewonnen"), h("span", {}, h("i", { class: "lost" }), "Verloren")), h("div", { class: "cols" }, rep.rounds.map(col))),
      h("section", {}, h("h2", {}, "Messwerte"), h("dl", { class: "metrics" }, Object.entries(rep.metrics).filter(([, m]) => m.wert != null).map(([k, m]) => h("div", {}, h("dt", {}, k, h("small", {}, m.basis)), h("dd", {}, num(m.wert, m.einheit === "%" ? " %" : m.einheit === "m" ? " m" : m.einheit)))))),
      ai));
}

function replay(match, rep, radar, types, id, rounds, register) {
  const canvas = h("canvas", { role: "img", "aria-label": "2D-Karte der Runde" });
  const slider = h("input", { type: "range", "aria-label": "Zeit in der Runde", oninput: () => { b.halt = false; b.tick = +slider.value; paint(); } });
  const marks = h("div"), clock = h("span", { class: "nums" });
  const playBtn = h("button", { class: "btn round-btn", onclick: () => toggle() });
  const speed = h("button", { class: "btn quiet speed", title: "Tempo ändern", onclick: () => { b.speed = { 1: 2, 2: 4, 4: 0.5, 0.5: 1 }[b.speed]; speed.textContent = `${num(b.speed)}x`; } }, "1x");
  const bar = strip(rep, (n) => show(n));
  let b = null, turn = 0, shown = null;
  const paint = () => {
    if (!b?.round) return;
    slider.value = b.tick;
    slider.style.setProperty("--done", `${((b.tick - b.round.live) / (b.round.end - b.round.live)) * 100}%`);
    const s = Math.max(0, Math.floor((b.tick - b.round.live) / b.round.rate));
    clock.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    if (shown !== b.playing) { shown = b.playing; playBtn.replaceChildren(icon(shown ? "pause" : "play")); playBtn.setAttribute("aria-label", shown ? "Pause" : "Abspielen"); }
  };
  const toggle = () => { if (!b?.round) return; if (b.tick >= b.round.end) b.tick = b.round.live; b.playing = !b.playing; paint(); };
  async function show(n, scene = null, run = !!scene) {
    const mine = ++turn;
    b.playing = false;
    let data;
    try { data = await rounds(n); } catch (e) { return tell(e); }
    if (mine !== turn) return;
    slider.min = data.live; slider.max = data.end;
    marks.replaceChildren(...rep.scenes.filter((s) => s.round === n).map((s) => { const m = h("button", { title: s.text, "aria-label": `Fehler: ${s.text}`, onclick: () => show(n, s) }); m.style.left = `${((s.tick - data.live) / (data.end - data.live)) * 100}%`; return m; }));
    press(bar, n);
    for (const x of list.children) { const on = x.dataset.id === scene?.id; x.setAttribute("aria-current", on); if (on) list.scrollTop = x.offsetTop - list.offsetTop - 60; }
    b.show(data, scene, run);
  }
  const list = h("div", { class: "scenes" }), stacked = matchMedia("(max-width: 1180px)");
  const sel = h("select", { "aria-label": "Fehlerart", onchange: () => fill() }, h("option", { value: "" }, `Alle Fehler (${rep.scenes.length})`),
    Object.entries(types).map(([k, t]) => [k, t, rep.scenes.filter((s) => s.kind === k).length]).filter((x) => x[2]).map(([k, t, n]) => h("option", { value: k }, `${t.title} (${n})`)));
  const fill = () => list.replaceChildren(...rep.scenes.filter((s) => !sel.value || s.kind === sel.value).map((s) => h("button", { class: "scene", "data-id": s.id, "aria-current": b?.scene === s, onclick: () => { show(s.round, s); if (stacked.matches) stage.scrollIntoView({ behavior: "smooth" }); } },
    h("b", {}, String(s.round)), h("span", {}, h("strong", {}, types[s.kind].title), h("span", { class: "soft" }, place(s)), h("span", { class: "tip" }, glue(`${s.text} ${rep.tips[s.id] ?? ""}`))))));
  fill();
  const stage = h("div", { class: "stage" }, canvas, h("div", { class: "controls play" }, playBtn, clock, h("div", { class: "track" }, slider, marks), speed), bar);
  const keys = (e) => {
    if (!canvas.isConnected || !b?.round || (/INPUT|SELECT|BUTTON/.test(e.target.tagName) && e.target !== slider)) return;
    if (e.code === "Space") { e.preventDefault(); toggle(); }
    if (e.code === "ArrowLeft" || e.code === "ArrowRight") { e.preventDefault(); b.halt = false; b.tick = Math.min(b.round.end, Math.max(b.round.live, b.tick + (e.code === "ArrowLeft" ? -2 : 2) * b.round.rate)); paint(); }
  };
  return {
    el: h("div", { class: "replay" }, stage, h("aside", { class: "side-list", "aria-label": "Fehlerszenen" }, sel, list)),
    round: () => b?.round?.num ?? null,
    start() {
      if (b) return;
      b = new Board(canvas, match.map, radar, id, paint);
      addEventListener("keydown", keys);
      register(b, keys);
      const first = rep.scenes.find((s) => s.id === rep.weaknesses[0]?.scenes[0]);
      show(first?.round ?? rep.rounds[0].num, first, false);
    },
    show,
  };
}

function chat(match, rep, id, jump, round) {
  const byId = Object.fromEntries(rep.scenes.map((s) => [s.id, s])), talk = [];
  const log = h("div", { class: "chat", "aria-live": "polite" });
  const linked = (text) => glue(text).split("\n").filter((l) => l.trim()).map((l) => {
    const [, id, rest] = l.match(/^\W*\[(S\d+)\]\s*(.*)$/) ?? [];
    return byId[id] ? h("div", { class: "ref" }, inline(`[${id}]`), h("p", {}, inline(rest))) : h("p", {}, inline(l));
  });
  const inline = (text) => text.split(/(\[S\d+\])/).map((p) => { const s = byId[p.slice(1, -1)]; return /^\[S\d+\]$/.test(p) ? (s ? h("button", { onclick: () => jump(s) }, icon("play"), `Runde ${s.round}`) : "") : p; });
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
    go.disabled = false; input.focus(); out.scrollIntoView({ block: "nearest" });
  } }, input, go);
  return h("div", { class: "page coach" }, h("h2", {}, "Frag nach einer Runde, deinem Aim oder einer Übung"), quick, log, form);
}
