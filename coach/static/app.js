import { Board } from "./board.js";

const app = document.getElementById("app"), crumb = document.getElementById("crumb");
let board = null, keys = null, view = 0;

// Baut DOM-Knoten; Text wird nie als HTML gelesen (Spielernamen sind fremde Eingaben).
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else if (v === true) el.setAttribute(k, "");
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  el.append(...kids.flat().filter((k) => k != null && k !== false));
  return el;
}
async function api(path, opt) {
  const r = await fetch("/api" + path, opt);
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof body.detail === "string" ? body.detail : `Der Server meldet Fehler ${r.status}.`);
  return body;
}
const post = (path, data) => api(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: data ? JSON.stringify(data) : undefined });
const mapName = (m) => m.replace(/^(de|cs|ar)_/, "").replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const show = (...kids) => app.replaceChildren(...kids);

async function route() {
  const mine = ++view;
  if (board) { board.stopped = true; board = null; }
  if (keys) { removeEventListener("keydown", keys); keys = null; }
  crumb.textContent = "";
  const [, page, id, player] = location.hash.split("/");
  try {
    if (page !== "m") return await home(mine);
    const match = (await api("/matches")).find((m) => m.id === id);
    if (!match) { location.hash = "#/"; return; }
    if (mine !== view) return;
    crumb.textContent = `${mapName(match.map)}, ${new Date(match.created * 1000).toLocaleDateString("de")}`;
    if (!player) return pick(match);
    const st = await api(`/matches/${id}/status/${player}`);
    if (mine !== view) return;
    if (st.state === "done") return await table(match, player, mine);
    if (st.state === "none") { location.hash = `#/m/${id}`; return; }
    waiting(match, player, mine);
  } catch (e) {
    if (mine === view) show(h("div", { class: "wait" }, h("h2", {}, "Das hat nicht geklappt"), h("p", {}, e.message), h("a", { class: "link", href: "#/" }, "Zur Startseite")));
  }
}

const SKETCH = `<svg viewBox="0 0 380 320" aria-hidden="true"><g fill="none" stroke="#3b5561" stroke-width="10" stroke-linejoin="round"><path d="M40 60h110v70h90V40h90v120h-60v110H130v-60H40z"/><path d="M150 130v80M240 130v30h30"/></g><path d="M80 175C120 165 130 110 185 95s70 40 92 95" fill="none" stroke="#e6b655" stroke-width="5" stroke-dasharray="2 13" stroke-linecap="round"/><circle cx="279" cy="198" r="10" fill="#e6b655"/><circle cx="292" cy="78" r="9" fill="#7bb8ea"/><path class="ring" d="M262 160c30-14 62 8 58 42s-50 48-74 24-14-60 26-70" fill="none" stroke="#ff7a66" stroke-width="6" stroke-linecap="round"/></svg>`;

async function home(mine) {
  const list = await api("/matches");
  if (mine !== view) return;
  const file = h("input", { type: "file", accept: ".dem,.zst,.gz,.bz2", hidden: true, onchange: () => file.files[0] && send(file.files[0]) });
  const state = h("div", { "aria-live": "polite" });
  const btn = h("button", { class: "btn", onclick: () => file.click() }, "Replay auswählen");
  const art = h("div"); art.innerHTML = SKETCH;
  const drop = h("section", { class: "drop" },
    h("div", { class: "copy" }, h("h1", {}, "Zieh dein Replay hierher"),
      h("p", { class: "soft" }, "Der Coach misst jeden Schuss, jede Position und jeden Tod und zeigt dir auf der Karte, was du besser machen kannst. Alles bleibt auf deinem PC."),
      btn, file, state,
      h("p", { class: "soft" }, "In CS2: Ansehen, Deine Matches, Herunterladen. FACEIT-Demos gehen auch gepackt.")), art);
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); if (e.dataTransfer.files[0]) send(e.dataTransfer.files[0]); });
  function send(f) {
    if (btn.disabled) return;
    btn.disabled = true;
    const fill = h("i"), text = h("p", {}, "Wird kopiert");
    state.replaceChildren(text, h("div", { class: "bar" }, fill));
    const x = new XMLHttpRequest();
    x.open("POST", "/api/matches");
    x.setRequestHeader("X-Filename", encodeURIComponent(f.name));
    x.upload.onprogress = (e) => { fill.style.width = `${(e.loaded / e.total) * 100}%`; if (e.loaded === e.total) text.textContent = "Replay wird gelesen"; };
    const fail = (m) => { btn.disabled = false; file.value = ""; state.replaceChildren(h("p", { class: "err" }, m)); };
    x.onerror = () => fail("Der Coach antwortet nicht. Läuft das Startfenster noch?");
    x.onload = () => {
      let r = {}; try { r = JSON.parse(x.responseText); } catch {}
      if (x.status === 200) { if (mine === view) location.hash = `#/m/${r.id}`; } else fail(r.detail || "Das Replay konnte nicht gelesen werden.");
    };
    x.send(f);
  }
  const row = (m) => h("div", { class: "match" }, h("b", {}, mapName(m.map)),
    h("span", { class: "soft file" }, `${new Date(m.created * 1000).toLocaleString("de", { dateStyle: "medium", timeStyle: "short" })}, ${m.file}`),
    h("a", { class: "link", href: m.reports.length === 1 ? `#/m/${m.id}/${m.reports[0]}` : `#/m/${m.id}` }, m.reports.length ? "Analyse öffnen" : "Spieler wählen"),
    h("button", { class: "link", onclick: async () => { if (confirm(`${mapName(m.map)}-Match mit Analyse endgültig aus dem Coach löschen? Deine Originaldatei bleibt.`)) { try { await api(`/matches/${m.id}`, { method: "DELETE" }); } catch (e) { alert(e.message); } route(); } } }, "Löschen"));
  show(h("div", { class: "home" }, drop, list.length ? h("section", { class: "matches" }, h("h2", {}, "Deine Matches"), list.map(row)) : null));
}

function pick(match) {
  const start = async (p) => { try { await post(`/matches/${match.id}/analyse/${p.steamid}`); location.hash = `#/m/${match.id}/${p.steamid}`; } catch (e) { alert(e.message); } };
  const team = (side) => h("div", { style: `--side: var(--${side.toLowerCase()})` }, h("h3", {}, side === "T" ? "Zuletzt Terroristen" : "Zuletzt Counter-Terroristen"),
    match.info.players.filter((p) => p.side === side).sort((a, b) => b.adr - a.adr).map((p) =>
      h("button", { onclick: () => (match.reports.includes(p.steamid) ? (location.hash = `#/m/${match.id}/${p.steamid}`) : start(p)) },
        h("span", { class: "name" }, p.name), h("span", { class: "nums" }, `${p.kills ?? 0} / ${p.deaths ?? 0} / ${p.assists ?? 0}`))));
  show(h("div", { class: "pick" }, h("h1", {}, "Wer bist du?"), h("p", { class: "soft" }, "Wähle deinen Namen, dann startet die Analyse. Die Zahlen sind Kills, Tode und Assists."), h("div", { class: "teams" }, team("T"), team("CT"))));
}

function waiting(match, player, mine) {
  const text = h("p", { class: "lead", "aria-live": "polite" });
  show(h("div", { class: "wait" }, h("h1", {}, "Der Coach schaut sich dein Match an"), text, h("p", { class: "soft" }, "Das dauert meistens nur ein paar Sekunden. Mit KI-Texten können es ein paar Minuten werden.")));
  const poll = async () => {
    if (mine !== view) return;
    try {
      const s = await api(`/matches/${match.id}/status/${player}`);
      if (mine !== view) return;
      if (s.state === "done") return route();
      if (s.state === "error") return show(h("div", { class: "wait" }, h("h2", {}, "Analyse abgebrochen"), h("p", {}, s.text), h("a", { class: "link", href: `#/m/${match.id}` }, "Zurück zur Spielerwahl")));
      text.textContent = s.text;
    } catch { text.textContent = "Der Coach antwortet nicht. Läuft das Startfenster noch?"; }
    setTimeout(poll, 1000);
  };
  poll();
}

async function table(match, player, mine) {
  const [rep, info] = await Promise.all([api(`/matches/${match.id}/report/${player}`), api(`/radar/${match.map}`)]);
  if (mine !== view) return;
  const byId = Object.fromEntries(rep.scenes.map((s) => [s.id, s]));
  const canvas = h("canvas", { role: "img", "aria-label": "2D-Karte der Runde" });
  const slider = h("input", { type: "range", "aria-label": "Zeit in der Runde", oninput: () => { board.tick = +slider.value; paint(); } });
  const marks = h("div"), clock = h("span", { class: "nums" });
  const playBtn = h("button", { class: "btn", onclick: () => toggle() }, "Abspielen");
  const speed = h("button", { class: "link", onclick: () => { board.speed = { 1: 2, 2: 4, 4: 0.5, 0.5: 1 }[board.speed]; speed.textContent = `${board.speed}x`; } }, "1x");
  const strip = h("div", { class: "rounds" }, rep.rounds.map((r) => h("button", { class: r.won ? "won" : "", "data-n": r.num, title: `Runde ${r.num}, ${r.side}, ${r.won ? "gewonnen" : "verloren"}`, onclick: () => load(r.num) }, String(r.num), rep.scenes.some((s) => s.round === r.num) ? h("i") : null)));
  const b = (board = new Board(canvas, match.map, info, player, () => paint()));
  const cache = {};

  function paint() {
    slider.value = b.tick;
    const s = Math.max(0, Math.floor((b.tick - b.round.live) / b.round.rate));
    clock.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    playBtn.textContent = b.playing ? "Pause" : "Abspielen";
  }
  function toggle() { if (!b.round) return; if (b.tick >= b.round.end) b.tick = b.round.live; b.playing = !b.playing; paint(); }
  async function load(num, scene = null) {
    b.playing = false;
    const data = (cache[num] ??= await api(`/matches/${match.id}/rounds/${num}`));
    b.setRound(data);
    slider.min = data.live; slider.max = data.end;
    b.scene = scene;
    marks.replaceChildren(...rep.scenes.filter((s) => s.round === num).map((s) => h("button", { style: `left:${((s.tick - data.live) / (data.end - data.live)) * 100}%`, title: s.text, "aria-label": `Fehler: ${s.text}`, onclick: () => jump(s) })));
    for (const x of strip.children) x.setAttribute("aria-pressed", x.dataset.n == num);
    paint();
  }
  async function jump(s) {
    await load(s.round, s);
    b.tick = Math.max(b.round.live, s.tick - b.round.rate * 3.5);
    b.playing = true;
    for (const x of document.querySelectorAll(".scene")) x.setAttribute("aria-current", x.dataset.id === s.id);
    paint();
  }
  const sceneRow = (s) => h("button", { class: "scene", "data-id": s.id, onclick: () => jump(s) }, h("b", {}, `Runde ${s.round}`), h("span", {}, s.text, h("br"), h("span", { class: "soft" }, `${s.facts.Ort}, ${s.facts.Lage}`)),
    h("span", { class: "tip" }, rep.tips[s.id] ?? titles[s.type]?.fix ?? ""));
  const titles = await api("/types");
  const aiBox = h("div");
  if (!rep.ai.used) api("/ai").then((a) => a.model && aiBox.append(h("p", { class: "note" }, "Auf deinem PC ist ein KI-Modell installiert. ", h("button", { class: "link", onclick: async () => { await post(`/matches/${match.id}/analyse/${player}?ai=true`); route(); } }, "Tipps mit KI ausformulieren")))).catch(() => {});

  const panes = {
    "Übersicht": () => [
      rep.ai.note ? h("p", { class: "note" }, rep.ai.note) : null,
      rep.unchecked.length ? h("p", { class: "note" }, `Für ${mapName(match.map)} fehlen Kartendaten. Nicht geprüft: ${rep.unchecked.join(", ")}.`) : null,
      rep.summary ? h("p", { class: "lead" }, rep.summary) : null,
      rep.weaknesses.length ? h("div", {}, h("h2", {}, "Daran solltest du arbeiten"), rep.weaknesses.map((w) => h("section", { class: "weak" },
        h("header", {}, h("h3", {}, w.title), h("span", { class: "soft" }, `${w.count}-mal`)),
        h("p", {}, w.analysis ?? w.ai?.analysis ?? w.why), h("p", { class: "goal" }, w.goal ?? w.ai?.goal ?? w.fix),
        h("div", { class: "sceneList" }, w.scenes.map((id) => sceneRow(byId[id]))), h("p", {}, h("b", {}, "Übung: "), w.drill)))) : h("p", { class: "lead" }, "Keine der geprüften Fehlerarten kam vor. Starkes Match."),
      h("h2", {}, "Deine Messwerte"),
      h("dl", { class: "metrics" }, Object.entries(rep.metrics).filter(([, m]) => m.wert != null).flatMap(([k, m]) => [h("dt", {}, k, h("small", {}, m.basis)), h("dd", {}, `${String(m.wert).replace(".", ",")} ${m.einheit}`)])),
      aiBox,
    ],
    "Alle Szenen": () => {
      const box = h("div", { class: "sceneList" }), sel = h("select", { "aria-label": "Fehlerart", onchange: () => fill() }, h("option", { value: "" }, `Alle Fehlerarten (${rep.scenes.length})`),
        Object.entries(titles).map(([k, t]) => [k, t, rep.scenes.filter((s) => s.type === k).length]).filter((x) => x[2]).map(([k, t, n]) => h("option", { value: k }, `${t.title} (${n})`)));
      const fill = () => box.replaceChildren(...rep.scenes.filter((s) => !sel.value || s.type === sel.value).map(sceneRow));
      fill();
      return [h("div", { class: "filter" }, sel), box];
    },
    "Coach fragen": chatPane,
  };
  const talk = [];
  function chatPane() {
    const log = h("div", { class: "chat", "aria-live": "polite" });
    const linked = (text) => text.split(/(\[S\d+\])/).map((p) => { const s = byId[p.slice(1, -1)]; return /^\[S\d+\]$/.test(p) ? (s ? h("button", { onclick: () => jump(s) }, `Runde ${s.round}`) : "") : p; });
    const add = (m) => { const el = h("div", { class: `msg ${m.role}` }, linked(m.content)); log.append(el); return el; };
    talk.forEach(add);
    if (!talk.length) log.append(h("p", { class: "soft" }, `Frag zum Beispiel: „Was hätte ich in Runde ${rep.scenes[0]?.round ?? 1} machen sollen?“`));
    const input = h("input", { placeholder: "Deine Frage zum Match", maxlength: 1000, "aria-label": "Deine Frage" }), go = h("button", { class: "btn" }, "Fragen");
    const form = h("form", { class: "ask", onsubmit: async (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text || go.disabled) return;
      if (!talk.length) log.replaceChildren();
      const history = talk.slice(-6);
      add({ role: "user", content: text });
      input.value = ""; go.disabled = true;
      const out = add({ role: "assistant", content: "Der Coach denkt nach" });
      let full = "", failed = "";
      try {
        const r = await fetch(`/api/matches/${match.id}/chat/${player}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, history, round: b.round?.num ?? null }) });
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
    return [log, form];
  }
  const body = h("div", { class: "side" });
  const tabs = h("div", { class: "tabs", role: "tablist" }, Object.keys(panes).map((n) => h("button", { role: "tab", onclick: () => tab(n) }, n)));
  function tab(name) {
    for (const t of tabs.children) t.setAttribute("aria-selected", t.textContent === name);
    body.replaceChildren(tabs, ...panes[name]().filter(Boolean));
  }
  crumb.textContent += `, ${rep.player.name}: ${rep.stats.kills} Kills, ${rep.stats.deaths} Tode, ${Math.round(rep.stats.adr ?? 0)} Schaden pro Runde`;
  show(h("div", { class: "table" }, h("div", { class: "boardcol" }, canvas, h("div", { class: "play" }, playBtn, h("div", { class: "track" }, slider, marks), clock, speed), strip), body));
  tab("Übersicht");
  keys = (e) => {
    if (/INPUT|SELECT|BUTTON/.test(e.target.tagName) && e.target !== slider || !b.round) return;
    if (e.code === "Space") { e.preventDefault(); toggle(); }
    if (e.code === "ArrowLeft" || e.code === "ArrowRight") { e.preventDefault(); b.tick = Math.min(b.round.end, Math.max(b.round.live, b.tick + (e.code === "ArrowLeft" ? -2 : 2) * b.round.rate)); paint(); }
  };
  addEventListener("keydown", keys);
  const first = byId[rep.weaknesses[0]?.scenes[0]];
  await load(first?.round ?? rep.rounds[0].num, first ?? null);
  if (first) { b.tick = first.tick; paint(); }
}

addEventListener("hashchange", route);
route();
