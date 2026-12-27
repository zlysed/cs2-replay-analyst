import { api, ask, day, h, icon, mapName, num, player, post, result, tell, tone } from "./ui.js";
import { matchPage } from "./match.js";
import { drawing } from "./drawings.js";
import { scenery } from "./board.js";

const app = document.getElementById("app"), nav = document.getElementById("nav");
let view = 0, leave = null, take = null; // take: nimmt eine ins Fenster gezogene Datei an

const logo = () => { const s = document.createElement("span"); s.className = "logo"; s.innerHTML = '<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="14"/><path class="ring" d="M32 13a19 19 0 1 1-17.5 11.6"/><path class="plus" d="M32 24v16M24 32h16"/></svg>'; return s; };

function sidebar(list, info, page, id) { // info fehlt, wenn das Programm nicht antwortet
  const link = (href, text, ico, on) => h("a", { href, "aria-current": on ? "page" : null }, icon(ico), text);
  nav.replaceChildren(...[
    h("a", { class: "brand", href: "#/" }, logo(), h("span", {}, "CS2 Replay", h("br"), "Analyst")),
    h("nav", { "aria-label": "Hauptmenü" }, link("#/", "Matches", "matches", page === ""), link("#/lexikon", "Fehler-Lexikon", "lexikon", page === "lexikon")),
    list.length ? h("div", { class: "recent" }, h("h2", {}, "Zuletzt"), list.slice(0, 6).map((m) => {
      const r = result(m, info.me);
      return h("a", { href: `#/m/${m.id}`, "aria-current": m.id === id ? "page" : null }, mapName(m.map), h("span", { class: `nums ${r.known ? r.tone : ""}` }, `${r.mine}:${r.theirs}`));
    })) : null,
    h("footer", {}, h("p", {}, "Kostenlos und Open Source"), h("a", { href: "https://github.com/zlysed/cs2-replay-analyst", target: "_blank", rel: "noreferrer" }, info ? `Version ${info.version}` : "GitHub"), info?.licenses ? h("a", { href: "lizenzen.txt", target: "_blank" }, "Lizenzen") : null)].filter(Boolean));
}

async function route() {
  const mine = ++view, alive = () => mine === view;
  leave?.(); leave = take = null;
  const [, page = "", id, who, tab] = location.hash.split("/");
  try {
    const [list, info] = await Promise.all([api("/matches"), api("/app")]);
    if (!alive()) return;
    sidebar(list, info, page, id);
    if (page === "lexikon") return lexikon(await api("/types"));
    if (page !== "m") return home(list, info, alive);
    const match = list.find((m) => m.id === id);
    if (!match) { location.hash = "#/"; return; }
    leave = await matchPage(app, match, info, who, tab, alive);
    scrollTo(0, 0);
  } catch (e) {
    if (!alive()) return;
    if (!nav.children.length) sidebar([], null, page, id);
    app.replaceChildren(h("div", { class: "page" }, h("h1", {}, "Das hat nicht geklappt"), h("p", { class: "lead" }, e.message), h("div", { class: "row wrap" }, h("button", { class: "btn", onclick: route }, "Erneut versuchen"), page ? h("a", { class: "btn quiet", href: "#/" }, "Zu den Matches") : null)));
  }
}

function setup(alive) { // einmaliger Download der Kartendaten
  const box = h("section", { class: "setup", "aria-live": "polite" });
  const idle = (err) => box.replaceChildren(h("div", {}, h("h2", {}, "Kartendaten laden"),
    h("p", {}, "Einmalig nötig. Damit erkennt das Programm Wände und Sichtlinien."), err ? h("p", { class: "err" }, err) : null),
    h("button", { class: "btn", onclick: begin }, "Laden (47 MB)"));
  const watch = async () => {
    if (!alive()) return;
    try {
      const s = await api("/setup");
      if (!alive()) return;
      if (s.state === "done") return route();
      if (s.state === "error") return idle(s.error);
      if (s.state === "idle") return idle();
      const fill = h("i"); fill.style.width = `${(s.done / s.size) * 100}%`;
      box.replaceChildren(h("div", { class: "grow" }, h("h2", {}, "Kartendaten werden geladen"), h("div", { class: "bar" }, fill)), h("span", { class: "nums" }, `${Math.round(s.done / 1e6)} von ${Math.round(s.size / 1e6)} MB`));
    } catch (e) { return idle(e.message); }
    setTimeout(watch, 400);
  };
  const begin = async () => { try { await post("/setup"); watch(); } catch (e) { idle(e.message); } };
  idle(); watch();
  return box;
}

function home(list, info, alive) {
  const file = h("input", { type: "file", accept: ".dem,.zst,.gz,.bz2", hidden: true, onchange: () => file.files[0] && send(file.files[0]) });
  const state = h("div", { class: "state", "aria-live": "polite" });
  const btn = h("button", { class: "btn", onclick: () => file.click() }, icon("file"), "Replay auswählen");
  const folder = h("button", { class: "btn quiet folder", onclick: async () => {
    try { await post("/replays/open"); if (!btn.disabled) state.replaceChildren(); }
    catch (e) { if (!btn.disabled) state.replaceChildren(h("p", { class: "err" }, e.message)); }
  } }, icon("folder"), "CS2-Replay-Ordner öffnen");
  const art = h("canvas", { class: "pitch", "aria-hidden": "true" });
  api("/radar/de_mirage").then((r) => scenery(art, !!r.scale), () => scenery(art, false));
  const drop = h("section", { class: `drop ${list.length ? "" : "first"}` },
    art,
    h("div", { class: "dropin" }, h("h2", {}, "Zieh dein Replay hierher"), h("div", { class: "row wrap" }, btn, folder),
      h("p", { class: "soft" }, "In CS2 herunterladen: Ansehen, Deine Matches, Herunterladen. FACEIT-Demos gehen auch gepackt."), state), file);
  take = send;
  function send(f) {
    if (btn.disabled) return;
    btn.disabled = true;
    const fill = h("i"), text = h("p", {}, "Wird kopiert");
    state.replaceChildren(text, h("div", { class: "bar" }, fill));
    const x = new XMLHttpRequest();
    x.open("POST", "/api/matches");
    x.setRequestHeader("X-Filename", encodeURIComponent(f.name));
    x.upload.onprogress = (e) => { fill.style.width = `${(e.loaded / e.total) * 100}%`; if (e.loaded === e.total) text.textContent = "Alle Spieler werden ausgewertet"; };
    const fail = (m) => { btn.disabled = false; file.value = ""; state.replaceChildren(h("p", { class: "err" }, m)); };
    x.onerror = () => fail("Das Programm antwortet nicht. Starte es bitte neu.");
    x.onload = () => {
      let r = {}; try { r = JSON.parse(x.responseText); } catch {}
      if (x.status !== 200) return fail(r.detail || "Das Replay konnte nicht gelesen werden.");
      if (alive()) location.hash = `#/m/${r.id}`;
    };
    x.send(f);
  }
  const remove = async (m) => {
    if (!(await ask("Match löschen?", `${mapName(m.map)} vom ${day(m)} wird mit allen Analysen aus dem Programm gelöscht. Deine Originaldatei bleibt.`, "Löschen"))) return;
    try { await api(`/matches/${m.id}`, { method: "DELETE" }); } catch (e) { await tell(e); }
    route();
  };
  const row = (m) => {
    const p = player(m, info.me), r = result(m, info.me), rate = (k) => h("td", { class: `n ${tone(p?.ratings?.[k], 75, 50)}` }, num(p?.ratings?.[k], p?.ratings?.[k] == null ? "" : " %"));
    const thumb = h("span", { class: "thumb" }); thumb.style.setProperty("--map", `url("/api/radar/${encodeURIComponent(m.map)}.png")`);
    return h("tr", { onclick: (e) => { if (!e.target.closest("button, a")) location.hash = `#/m/${m.id}`; } },
      h("th", { scope: "row" }, h("a", { href: `#/m/${m.id}` }, thumb, h("span", {}, h("b", {}, mapName(m.map)), h("small", {}, day(m))))),
      h("td", { class: `n big ${r.known ? r.tone : ""}` }, `${r.mine}:${r.theirs}`),
      h("td", { class: "n" }, p ? `${p.kills} / ${p.deaths} / ${p.assists}` : "–"), h("td", { class: "n" }, num(p?.adr)), rate("Aim"), rate("Stellung"), rate("Granaten"),
      h("td", { class: "n" }, h("button", { class: "iconbtn", title: "Match löschen", "aria-label": `${mapName(m.map)} vom ${day(m)} löschen`, onclick: () => remove(m) }, icon("trash"))));
  };
  app.replaceChildren(h("div", { class: `page home ${list.length ? "" : "empty"}` }, h("h1", {}, "Matches"), info.maps ? null : setup(alive), drop,
    list.length ? h("div", { class: "scroll" }, h("table", { class: "board matches" },
      h("thead", {}, h("tr", {}, ["Karte", "Ergebnis", "K / D / A", "ADR", "Aim", "Stellung", "Granaten", ""].map((t, i) => h("th", { scope: "col", class: i ? "n" : "" }, t)))), h("tbody", {}, list.map(row)))) : null));
}

function lexikon(types) {
  const group = (t) => (t.area === "Movement" ? "Aim" : t.area); // dieselben drei Bereiche wie bei den Werten
  const areas = ["Aim", "Stellung", "Granaten"];
  app.replaceChildren(h("div", { class: "page lexikon" }, h("h1", {}, "Fehler-Lexikon"), areas.map((a) => h("section", {}, h("h2", { class: "area" }, a),
    Object.entries(types).filter(([, t]) => group(t) === a).map(([k, t]) => h("article", { class: "entry" }, drawing(k),
      h("div", {}, h("h3", {}, t.title), h("p", { class: "rule" }, t.goal), h("p", { class: "soft" }, t.why), h("p", { class: "soft" }, h("b", {}, "Übung: "), t.drill))))))));
}

// Dateien dürfen überall im Fenster landen. Ohne Annahme würde der Browser sonst die Seite verlassen.
let inside = 0;
const over = (on) => document.querySelector(".drop")?.classList.toggle("over", on);
const files = (e) => e.dataTransfer?.types.includes("Files");
addEventListener("dragenter", (e) => { if (files(e)) { inside++; over(true); } });
addEventListener("dragleave", (e) => { if (files(e) && --inside <= 0) { inside = 0; over(false); } });
addEventListener("dragover", (e) => { if (files(e)) e.preventDefault(); });
addEventListener("drop", (e) => { if (!files(e)) return; e.preventDefault(); inside = 0; over(false); if (take && e.dataTransfer.files[0]) take(e.dataTransfer.files[0]); });
addEventListener("hashchange", route);
route();
