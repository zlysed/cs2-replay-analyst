import { Board, layers } from "./board.js";
import { L, api, areaName, day, glue, h, icon, lang, mapName, num, player, post, result, tell, tone } from "./ui.js";

const AREAS = ["Aim", "Stellung", "Granaten"];
const areaInfo = (a) => ({ Aim: L("Fadenkreuz und Schießen in Bewegung", "Crosshair and shooting while moving"), Stellung: L("Trades, offene Winkel, Re-Peeks, Standzeit", "Trades, open angles, re-peeks, time in one spot"), Granaten: L("Wirksame Flashes, übrige Granaten", "Effective flashes, unused grenades") })[a];
const single = () => ({ goal: L("Halte einen Winkel und stell dich so, dass der Rest zu ist.", "Hold one angle and stand so that everything else is closed."), why: L("Der Gegner kam aus einem Winkel, in den du nicht geschaut hast. Bis du dich gedreht hast, schießt er schon.", "The enemy came from an angle you were not watching. By the time you turn around, they are already shooting.") });
const METRICS = { "Saubere erste Schüsse": "Clean first shots", "Fadenkreuz-Abstand beim Kontakt": "Crosshair distance at first contact", "Höhenfehler beim Kontakt": "Height error at first contact", "Getradete Tode": "Traded deaths",
  "Abstand zum nächsten Mitspieler beim Tod": "Distance to the nearest teammate at death", "Wirksame Flashes": "Effective flashes", "Granaten übrig beim Tod": "Grenades left at death" };
const roundName = (n) => L(`Runde ${n}`, `Round ${n}`), sideName = (s) => L(`${s}-Seite`, `${s} side`), times = (n) => L(`${n}-mal`, n === 1 ? "Once" : `${n} times`), faults = (n) => L(`${n} Fehler`, `${n} ${n === 1 ? "mistake" : "mistakes"}`);
const wonName = (w) => (w ? L("gewonnen", "won") : L("verloren", "lost"));
/** Ordnet jede Szene ihrer Anzeigeart zu (s.kind): Ein einzelner Gegner im Rücken heißt anders als mehrere offene Winkel. */
function sortKinds(rep, types) {
  for (const s of rep.scenes) s.kind = s.type !== "multi_angle" || s.facts["Gegner mit Sicht auf dich"] > 1 ? s.type : s.facts["Killer neben Blickrichtung in Grad"] >= 130 ? "behind" : "side";
  const all = { ...types };
  for (const w of rep.weaknesses) if (!rep.scenes.some((s) => s.type === w.type && s.kind !== w.type)) all[w.type] = { ...types[w.type], ...w };
  for (const [k, title] of [["side", L("Von der Seite erwischt", "Caught from the side")], ["behind", L("Von hinten erwischt", "Caught from behind")]]) if (rep.scenes.some((s) => s.kind === k)) all[k] = { ...types.multi_angle, ...single(), title };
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
  const names = { uebersicht: L("Übersicht", "Overview"), analyse: other ? L("Analyse", "Analysis") : L("Deine Analyse", "Your analysis"), replay: L("2D-Replay", "2D replay"), coach: L("Coach fragen", "Ask the coach") };
  const panes = {};
  const tabs = h("div", { class: "tabs", role: "tablist" }, Object.entries(names).map(([k, n]) => h("button", { role: "tab", "data-k": k, disabled: !me && k !== "uebersicht", onclick: () => open(k) }, n)));
  const claim = async () => { try { await post(`/matches/${match.id}/me/${id}`); dispatchEvent(new Event("hashchange")); } catch (e) { tell(e); } };
  const head = h("header", { class: "matchbar" },
    h("div", { class: "result" }, h("h1", {}, mapName(match.map)), h("b", { class: "score" }, `${res.mine}:${res.theirs}`), me ? h("span", { class: res.tone }, res.word) : null,
      me && id !== info.me ? h("span", { class: "soft who" }, me.name, " ", h("button", { class: "link", onclick: claim }, L("Das bin ich", "This is me"))) : h("span", { class: "soft who date", title: match.file }, day(match))),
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

  const text = h("p", { "aria-live": "polite" }, L("Dein Match wird ausgewertet", "Analysing your match")), wait = h("div", { class: "waiting" }, text);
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
    ["K / D / A", (p) => `${p.kills} / ${p.deaths} / ${p.assists}`, null, null, L("Kills, Tode, Assists", "Kills, deaths, assists")],
    ["K/D", (p) => num((p.kills / Math.max(1, p.deaths)).toFixed(2)), (p) => p.kills / Math.max(1, p.deaths), null, L("Kills geteilt durch Tode", "Kills divided by deaths")],
    ["ADR", (p) => num(p.adr), (p) => p.adr, null, L("Schaden pro Runde", "Damage per round")],
    ["KAST", (p) => num(p.kast, p.kast == null ? "" : " %"), (p) => p.kast, null, L("Runden mit Kill, Assist, Überleben oder getradetem Tod", "Rounds with a kill, an assist, survival or a traded death")],
    ["HS", (p) => num(p.headshot_pct, p.headshot_pct == null ? "" : " %"), null, null, L("Anteil der Kills per Kopfschuss", "Share of kills by headshot")],
    ...AREAS.map((a) => [areaName(a), (p) => num(p.ratings?.[a], p.ratings?.[a] == null ? "" : " %"), (p) => p.ratings?.[a], [75, 50], `${L("Runden ohne gemessenen Fehler", "Rounds without a measured mistake")}: ${areaInfo(a)}`]),
  ];
  const best = cols.map(([, , v]) => (v ? Math.max(...all.map((p) => v(p) ?? -1)) : null));
  const pick = async (p) => {
    if (!player(match, info.me)) { try { await post(`/matches/${match.id}/me/${p.steamid}`); } catch (e) { return tell(e); } }
    location.hash = `#/m/${match.id}/${p.steamid}/analyse`;
  };
  const top = Math.max(...all.map((p) => p.won ?? 0));
  const sides = ["T", "CT"].map((s) => all.filter((p) => p.side === s)).filter((t) => t.length).sort((a, b) => (b[0].won ?? 0) - (a[0].won ?? 0));
  const team = (list) => {
    const won = list[0].won ?? 0, total = match.info.rounds.length, word = won * 2 === total ? L("Unentschieden", "Draw") : won === top ? L("Sieg", "Win") : L("Niederlage", "Loss");
    return h("tbody", {}, h("tr", { class: "teamhead" }, h("th", { scope: "rowgroup" }, h("b", {}, String(won)), word), cols.map(([n, , , , tip]) => h("th", { scope: "col", class: "n", title: tip }, n))),
      [...list].sort((a, b) => b.adr - a.adr).map((p) => h("tr", { class: p.steamid === id ? "me" : "", onclick: () => pick(p) },
        h("th", { scope: "row" }, h("button", { class: "name", title: L(`Analyse für ${p.name} öffnen`, `Open the analysis of ${p.name}`) }, p.name), p.steamid === info.me ? h("span", { class: "tag" }, L("Du", "You")) : null),
        cols.map(([, text, v, lim], i) => { const first = best[i] > 0 && v(p) === best[i]; return h("td", { class: `n ${first ? "best" : ""} ${lim ? tone(v(p), ...lim) : ""}`, title: first ? L("Bester Wert im Match", "Best value in the match") : null }, text(p)); }))));
  };
  return h("div", { class: "page" },
    known ? null : h("div", { class: "askme" }, h("h2", {}, L("Wer bist du?", "Who are you?")), h("p", {}, L("Klick auf deinen Namen. Das Programm merkt sich dich für die nächsten Matches.", "Click your name. The program will remember you for the next matches."))),
    h("div", { class: "scroll" }, h("table", { class: "board players" }, sides.map(team))),
    h("p", { class: "legend" }, h("span", {}, h("b", {}, L("Fett", "Bold")), L(" bester Wert im Match", " best value in the match")), h("span", {}, L("Aim, Stellung und Granaten: Anteil der Runden ohne gemessenen Fehler", "Aim, positioning and grenades: share of rounds without a measured mistake"))));
}

/** Rundenleiste, gemeinsam für Analyse und 2D-Replay. */
const strip = (rep, go, hint = () => "") => h("div", { class: "strip", role: "group", "aria-label": L("Runden", "Rounds") }, rep.rounds.map((r) => {
  const n = rep.scenes.filter((s) => s.round === r.num).length, text = `${roundName(r.num)}, ${sideName(r.side)}, ${wonName(r.won)}, ${faults(n)}${hint(n)}`;
  return h("button", { class: r.won ? "won" : "", "data-n": r.num, title: text, "aria-label": text, onclick: () => go(r.num) }, String(r.num), h("span", {}, Array.from({ length: Math.min(n, 3) }, () => h("i"))));
}));
const press = (el, n) => { for (const x of el.children) x.setAttribute("aria-pressed", x.dataset.n == n); };

/** Knöpfe über der Karte: Zoom, Drehung und was eingezeichnet wird. */
function tools(board) {
  const b = (name, title, run) => h("button", { title, "aria-label": title, onclick: run }, icon(name));
  const flip = (name, title, key) => { const el = b(name, title, () => { layers[key] = !layers[key]; el.setAttribute("aria-pressed", layers[key]); }); el.dataset.layer = key; el.setAttribute("aria-pressed", layers[key]); return el; };
  return h("div", { class: "tools", role: "toolbar", "aria-label": L("Karte", "Map") },
    h("div", {}, b("plus", L("Hineinzoomen", "Zoom in"), () => board().zoom(1.6)), b("minus", L("Herauszoomen", "Zoom out"), () => board().zoom(1 / 1.6))),
    h("div", {}, b("left", L("Nach links drehen", "Rotate left"), () => board().turn(-45)), b("right", L("Nach rechts drehen", "Rotate right"), () => board().turn(45)), b("fit", L("Ansicht zurücksetzen", "Reset view"), () => board().reset())),
    h("div", {}, flip("eye", L("Sichtkegel", "Sight cones"), "cones"), flip("bag", L("Waffen und Granaten", "Weapons and grenades"), "gear")));
}
const sync = (el) => { for (const x of el.querySelectorAll("[data-layer]")) x.setAttribute("aria-pressed", layers[x.dataset.layer]); }; // beide Karten teilen sich die Ebenen

const beside = matchMedia("(max-width: 1040px) and (max-height: 700px) and (min-width: 700px)"); // Text links neben der Karte
/** Standbild: der größte Fehler fensterfüllend auf der Karte. */
function freeze(match, rep, radar, types, id, rounds, jump, goRound, register) {
  const w0 = rep.weaknesses[0], canvas = h("canvas", { role: "img" });
  const title = h("h2"), line = h("p"), where = h("span", { class: "where" });
  const play = h("button", { class: "btn play", onclick: () => { if (b.playing) { b.playing = false; paint(); } else { b.run(); paint(); } } });
  const step = (d) => h("button", { class: "iconbtn", "aria-label": d < 0 ? L("Vorige Szene", "Previous scene") : L("Nächste Szene", "Next scene"), onclick: () => show(set[(at + d + set.length) % set.length]) }, icon(d < 0 ? "prev" : "next"));
  const nav = h("div", { class: "steps" }, step(-1), where, step(1));
  const bar = strip(rep, (n) => { const s = rep.scenes.find((x) => x.round === n); s ? show(s) : goRound(n); }, (n) => (n ? "" : L(". Öffnet das 2D-Replay", ". Opens the 2D replay")));
  const more = h("button", { class: "link", onclick: () => jump(set[at]) }, L("Im 2D-Replay öffnen", "Open in 2D replay"));
  const el = h("section", { class: "still" }, canvas, tools(() => b), h("div", { class: "say" }, title, line, h("div", { class: "row wrap" }, play, more)), nav);
  let b = null, set = [], at = 0, turn = 0, shown = null;
  const paint = () => { const on = !!b?.playing; if (shown === on) return; shown = on; play.replaceChildren(icon(on ? "pause" : "play"), on ? L("Anhalten", "Pause") : L("Szene abspielen", "Play scene")); };
  async function show(s, run = false) {
    const mine = ++turn, t = types[s.kind];
    set = rep.scenes.filter((x) => x.kind === s.kind); at = set.indexOf(s);
    title.textContent = t.title; line.textContent = `${times(set.length)} ${L("in diesem Match", "in this match")}. ${t.goal ?? t.fix}`;
    where.textContent = `${L(`Szene ${at + 1} von ${set.length}`, `Scene ${at + 1} of ${set.length}`)}: ${roundName(s.round)}, ${s.facts.Ort}`;
    nav.classList.toggle("one", set.length < 2);
    canvas.setAttribute("aria-label", `${L("Karte", "Map")}, ${roundName(s.round)}, ${place(s)}: ${s.text}`);
    press(bar, s.round);
    let data; try { data = await rounds(s.round); } catch (e) { return tell(e); }
    if (mine === turn) { b.show(data, s, run); shown = null; paint(); }
  }
  return {
    el, bar, show(s) { scrollTo({ top: 0, behavior: "smooth" }); show(s, true); },
    start() {
      sync(el);
      if (b) return;
      b = new Board(canvas, match.map, radar, id, paint, (w, h2) => (w > 820 ? { l: w * 0.4, t: 10, r: 20, b: 40 } : { l: 10, t: 34, r: 10, b: beside.matches ? 34 : 74 }));
      register(b);
      if (w0) return show(rep.scenes.find((s) => s.id === w0.scenes[0]));
      title.textContent = L("Kein Fehler gemessen", "No mistake measured"); line.textContent = L("Keine der geprüften Fehlerarten kam vor. Starkes Match.", "None of the checked mistakes happened. Strong match.");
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
    return h("div", { title: L(`${areaInfo(a)}. Anteil der Runden ohne gemessenen Fehler, Schnitt im Match ${m} %`, `${areaInfo(a)}. Share of rounds without a measured mistake, match average ${m}%`) }, h("dt", {}, areaName(a)), h("dd", {}, v == null ? "–" : [String(v), h("small", {}, L(" %", "%"))]), h("dd", { class: `diff ${t}` }, v == null ? L("nicht messbar", "not measurable") : t ? `${Math.abs(d)} ${d > 0 ? L("über Schnitt", "above average") : L("unter Schnitt", "below average")}` : L("im Schnitt", "average")));
  };
  const order = Object.fromEntries(rep.weaknesses.flatMap((w, i) => w.scenes.map((x) => [rep.scenes.find((s) => s.id === x)?.kind, i])));
  const kinds = Object.entries(types).map(([k, t]) => ({ k, t, list: rep.scenes.filter((s) => s.kind === k) }))
    .sort((a, b) => (order[a.k] ?? 9) - (order[b.k] ?? 9) || b.list.length - a.list.length);
  const none = kinds.filter((x) => !x.list.length && !rep.unchecked.includes(x.t.title)).map((x) => x.t.title);
  const fault = ({ t, list }, i) => h("details", { class: "fault", name: "fault", open: i === 0 }, h("summary", {}, h("b", {}, String(list.length)), h("span", {}, h("strong", {}, t.title), h("span", { class: "soft" }, t.goal ?? t.fix)), icon("down")),
    h("div", { class: "more" }, h("div", {}, h("p", {}, t.analysis ?? t.why), h("p", {}, h("b", {}, L("Übung: ", "Drill: ")), t.drill)),
      h("ul", {}, list.map((s) => h("li", {}, h("button", { class: "shot", onclick: () => still.show(s) }, icon("play"), h("b", {}, roundName(s.round)), h("span", {}, place(s))))))));
  const fate = (r) => (r.died ? L("Gestorben", "Died") : L("Überlebt", "Survived"));
  const peak = Math.max(100, Math.ceil(Math.max(...rep.rounds.map((r) => r.damage ?? 0)) / 50) * 50);
  const col = (r) => {
    const n = rep.scenes.filter((s) => s.round === r.num).length, bar = h("i"); bar.style.height = `${((r.damage ?? 0) / peak) * 100}%`;
    return h("button", { class: `round ${r.won ? "won" : ""}`, "aria-label": `${roundName(r.num)}, ${sideName(r.side)}, ${wonName(r.won)}: ${r.damage} ${L("Schaden", "damage")}, ${r.kills} Kills, ${fate(r)}, ${faults(n)}`, onclick: () => goRound(r.num) },
      h("span", { class: "plot" }, h("em", {}, String(r.damage ?? 0)), bar), h("b", {}, String(r.num)), h("span", { class: `side ${r.side}` }, r.side),
      h("span", { class: "tipbox" }, h("b", {}, `${roundName(r.num)}, ${wonName(r.won)}`), `${r.damage} ${L("Schaden", "damage")}, ${r.kills} Kills`, h("br"), `${fate(r)}, ${faults(n)}`));
  };
  const good = rep.ai.used ? rep.summary : rep.praise; // der größte Fehler steht schon im Standbild
  const ai = h("div");
  if (!rep.ai.used) api("/ai").then((a) => a.model && ai.append(h("p", { class: "note" }, L("Auf deinem PC ist ein KI-Modell installiert. ", "An AI model is installed on your PC. "), h("button", { class: "link", onclick: withAi }, L("Tipps mit KI ausformulieren", "Write tips with AI"))))).catch(() => {});
  return h("div", {},
    h("div", { class: "firstview" }, still.el, h("div", { class: "foot" }, still.bar, h("dl", { class: "values" }, AREAS.map(value)))),
    h("div", { class: "page" },
      rep.ai.note ? h("p", { class: "note" }, rep.ai.note) : null,
      rep.unchecked.length ? h("p", { class: "note" }, L(`Für ${mapName(match.map)} fehlen Kartendaten. Nicht geprüft: ${rep.unchecked.join(", ")}. `, `Map data for ${mapName(match.map)} is missing. Not checked: ${rep.unchecked.join(", ")}. `), again ? h("button", { class: "link", onclick: again }, L("Neu auswerten", "Analyse again")) : null) : null,
      h("section", {}, h("h2", {}, L("Deine Fehler", "Your mistakes")), good ? h("p", { class: "lead" }, good) : null, h("div", { class: "faults" }, kinds.filter((x) => x.list.length).map(fault)),
        none.length ? h("p", { class: "soft" }, `${L("Nicht vorgekommen", "Did not happen")}: ${none.join(", ")}.`) : null),
      h("section", {}, h("h2", {}, L("Schaden pro Runde", "Damage per round")), h("p", { class: "legend" }, h("span", {}, h("i", { class: "won" }), L("Gewonnen", "Won")), h("span", {}, h("i", { class: "lost" }), L("Verloren", "Lost"))), h("div", { class: "cols" }, rep.rounds.map(col))),
      h("section", {}, h("h2", {}, L("Messwerte", "Measurements")), h("dl", { class: "metrics" }, Object.entries(rep.metrics).filter(([, m]) => m.wert != null).map(([k, m]) => h("div", {}, h("dt", {}, L(k, METRICS[k] ?? k), h("small", {}, m.basis)), h("dd", {}, num(m.wert, m.einheit === "%" ? " %" : m.einheit === "m" ? " m" : m.einheit)))))),
      ai));
}

function replay(match, rep, radar, types, id, rounds, register) {
  const canvas = h("canvas", { role: "img", "aria-label": L("2D-Karte der Runde", "2D map of the round") });
  const slider = h("input", { type: "range", "aria-label": L("Zeit in der Runde", "Time in the round"), oninput: () => { b.halt = false; b.tick = +slider.value; paint(); } });
  const marks = h("div"), clock = h("span", { class: "nums" });
  const playBtn = h("button", { class: "btn round-btn", onclick: () => toggle() });
  const speed = h("button", { class: "btn quiet speed", title: L("Tempo ändern", "Change speed"), onclick: () => { b.speed = { 1: 2, 2: 4, 4: 0.5, 0.5: 1 }[b.speed]; speed.textContent = `${num(b.speed)}x`; } }, "1x");
  const bar = strip(rep, (n) => show(n));
  let b = null, turn = 0, shown = null;
  const paint = () => {
    if (!b?.round) return;
    slider.value = b.tick;
    slider.style.setProperty("--done", `${((b.tick - b.round.live) / (b.round.end - b.round.live)) * 100}%`);
    const s = Math.max(0, Math.floor((b.tick - b.round.live) / b.round.rate));
    clock.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    if (shown !== b.playing) { shown = b.playing; playBtn.replaceChildren(icon(shown ? "pause" : "play")); playBtn.setAttribute("aria-label", shown ? "Pause" : L("Abspielen", "Play")); }
  };
  const toggle = () => { if (!b?.round) return; if (b.tick >= b.round.end) b.tick = b.round.live; b.playing = !b.playing; paint(); };
  async function show(n, scene = null, run = !!scene) {
    const mine = ++turn;
    b.playing = false;
    let data;
    try { data = await rounds(n); } catch (e) { return tell(e); }
    if (mine !== turn) return;
    slider.min = data.live; slider.max = data.end;
    marks.replaceChildren(...rep.scenes.filter((s) => s.round === n).map((s) => { const m = h("button", { title: s.text, "aria-label": `${L("Fehler", "Mistake")}: ${s.text}`, onclick: () => show(n, s) }); m.style.left = `${((s.tick - data.live) / (data.end - data.live)) * 100}%`; return m; }));
    press(bar, n);
    for (const x of list.children) { const on = x.dataset.id === scene?.id; x.setAttribute("aria-current", on); if (on) list.scrollTop = x.offsetTop - list.offsetTop - 60; }
    b.show(data, scene, run);
  }
  const list = h("div", { class: "scenes" }), stacked = matchMedia("(max-width: 1180px)");
  const sel = h("select", { "aria-label": L("Fehlerart", "Type of mistake"), onchange: () => fill() }, h("option", { value: "" }, `${L("Alle Fehler", "All mistakes")} (${rep.scenes.length})`),
    Object.entries(types).map(([k, t]) => [k, t, rep.scenes.filter((s) => s.kind === k).length]).filter((x) => x[2]).map(([k, t, n]) => h("option", { value: k }, `${t.title} (${n})`)));
  const fill = () => list.replaceChildren(...rep.scenes.filter((s) => !sel.value || s.kind === sel.value).map((s) => h("button", { class: "scene", "data-id": s.id, "aria-current": b?.scene === s, onclick: () => { show(s.round, s); if (stacked.matches) stage.scrollIntoView({ behavior: "smooth" }); } },
    h("b", {}, String(s.round)), h("span", {}, h("strong", {}, types[s.kind].title), h("span", { class: "soft" }, place(s)), h("span", { class: "tip" }, glue(`${s.text} ${rep.tips[s.id] ?? ""}`))))));
  fill();
  const stage = h("div", { class: "stage" }, h("div", { class: "map" }, canvas, tools(() => b)), h("div", { class: "controls play" }, playBtn, clock, h("div", { class: "track" }, slider, marks), speed), bar);
  const keys = (e) => {
    if (!canvas.isConnected || !b?.round || (/INPUT|SELECT|BUTTON/.test(e.target.tagName) && e.target !== slider)) return;
    if (e.code === "Space") { e.preventDefault(); toggle(); }
    ({ "+": () => b.zoom(1.6), "-": () => b.zoom(1 / 1.6), q: () => b.turn(-45), e: () => b.turn(45), 0: () => b.reset() })[e.ctrlKey ? "" : e.key]?.();
    if (e.code === "ArrowLeft" || e.code === "ArrowRight") { e.preventDefault(); b.halt = false; b.tick = Math.min(b.round.end, Math.max(b.round.live, b.tick + (e.code === "ArrowLeft" ? -2 : 2) * b.round.rate)); paint(); }
  };
  return {
    el: h("div", { class: "replay" }, stage, h("aside", { class: "side-list", "aria-label": L("Fehlerszenen", "Mistake scenes") }, sel, list)),
    round: () => b?.round?.num ?? null,
    start() {
      sync(stage);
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
  const inline = (text) => text.split(/(\[S\d+\])/).map((p) => { const s = byId[p.slice(1, -1)]; return /^\[S\d+\]$/.test(p) ? (s ? h("button", { onclick: () => jump(s) }, icon("play"), roundName(s.round)) : "") : p; });
  const add = (m) => { const el = h("div", { class: `msg ${m.role}` }, linked(m.content)); log.append(el); return el; };
  const ideas = [L(`Was war in Runde ${rep.scenes[0]?.round ?? 1} mein Fehler?`, `What was my mistake in round ${rep.scenes[0]?.round ?? 1}?`), L("Wie ist mein Aim?", "How is my aim?"), L("Was lief gut?", "What went well?"), L("Welche Übungen soll ich machen?", "Which drills should I do?")];
  const input = h("input", { placeholder: L("Deine Frage zum Match", "Your question about the match"), maxlength: 1000, "aria-label": L("Deine Frage", "Your question") }), go = h("button", { class: "btn" }, L("Fragen", "Ask"));
  const quick = h("div", { class: "row wrap" }, ideas.map((t) => h("button", { class: "chip", onclick: () => { input.value = t; form.requestSubmit(); } }, t)));
  const form = h("form", { class: "ask", onsubmit: async (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text || go.disabled) return;
    const history = talk.slice(-6);
    add({ role: "user", content: text });
    input.value = ""; go.disabled = true;
    const out = add({ role: "assistant", content: L("Der Coach denkt nach", "The coach is thinking") });
    let full = "", failed = "";
    try {
      const r = await fetch(`/api/matches/${match.id}/chat/${id}`, { method: "POST", headers: { "Content-Type": "application/json", "X-Lang": lang }, body: JSON.stringify({ text, history, round: round() }) });
      if (!r.ok) throw new Error(L("Die Frage konnte nicht gesendet werden.", "The question could not be sent."));
      const read = r.body.pipeThrough(new TextDecoderStream()).getReader();
      for (let buf = ""; ; ) {
        const { done, value } = await read.read();
        if (done) break;
        const lines = (buf += value).split("\n"); buf = lines.pop();
        for (const l of lines) { const m = JSON.parse(l); if (m.error) failed = m.error; else full += m.t; }
        out.replaceChildren(...linked(full));
      }
    } catch (err) { failed = err.message; }
    if (failed || !full) out.append(h("p", { class: "err" }, failed || L("Keine Antwort erhalten. Versuch es noch einmal.", "No answer received. Please try again.")));
    else talk.push({ role: "user", content: text }, { role: "assistant", content: full.slice(0, 6000) });
    go.disabled = false; input.focus(); out.scrollIntoView({ block: "nearest" });
  } }, input, go);
  return h("div", { class: "page coach" }, h("h2", {}, L("Frag nach einer Runde, deinem Aim oder einer Übung", "Ask about a round, your aim or a drill")), quick, log, form);
}
