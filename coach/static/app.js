import { api, ask, day, h, mapName, num, player, post, result, tell, tone } from "./ui.js";
import { matchPage } from "./match.js";

const app = document.getElementById("app"), nav = document.getElementById("nav");
const ICON = {
  matches: "M4 5h16v4H4zM4 11h16v4H4zM4 17h16v2H4z",
  lexikon: "M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM8 8h8M8 12h8",
};
let view = 0, leave = null;

const icon = (d) => { const s = document.createElement("span"); s.className = "ico"; s.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`; return s; };

function sidebar(list, info, page, id) {
  const link = (href, text, ico, on) => h("a", { href, "aria-current": on ? "page" : null }, icon(ico), text);
  nav.replaceChildren(
    h("a", { class: "brand", href: "#/" }, h("img", { src: "icon.svg", alt: "" }), h("span", {}, "CS2 Replay", h("br"), "Analyst")),
    h("nav", { "aria-label": "Hauptmenü" }, link("#/", "Matches", ICON.matches, page === ""), link("#/lexikon", "Fehler-Lexikon", ICON.lexikon, page === "lexikon")),
    list.length ? h("div", { class: "recent" }, h("h2", {}, "Zuletzt"), list.slice(0, 6).map((m) => {
      const r = result(m, info.me);
      return h("a", { href: `#/m/${m.id}`, "aria-current": m.id === id ? "page" : null }, h("span", { class: `dot ${r.known ? r.tone : ""}` }), mapName(m.map), h("span", { class: "nums" }, `${r.mine}:${r.theirs}`));
    })) : null,
    h("footer", {}, h("p", {}, "Kostenlos und Open Source"), h("a", { href: "https://github.com/zlysed/cs2-replay-analyst", target: "_blank", rel: "noreferrer" }, `Version ${info.version} auf GitHub`), info.licenses ? [h("br"), h("a", { href: "lizenzen.txt", target: "_blank" }, "Lizenzen")] : null));
}

async function route() {
  const mine = ++view, alive = () => mine === view;
  leave?.(); leave = null;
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
    if (alive()) app.replaceChildren(h("div", { class: "page" }, h("section", { class: "card pad" }, h("h2", {}, "Das hat nicht geklappt"), h("p", {}, e.message), h("a", { class: "btn", href: "#/" }, "Zu den Matches"))));
  }
}

function setup(alive) { // einmaliger Download der Kartendaten
  const box = h("section", { class: "card pad setup", "aria-live": "polite" });
  const idle = (err) => box.replaceChildren(h("div", {}, h("h2", {}, "Einmalig: Kartendaten laden"),
    h("p", { class: "soft" }, "Damit erkennt das Programm Wände und Sichtlinien. Ohne sie fehlen die meisten Tipps zu Aim und Stellung."), err ? h("p", { class: "err" }, err) : null),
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
  const btn = h("button", { class: "btn", onclick: () => file.click() }, "Replay auswählen");
  const folder = h("button", { class: "link", onclick: async () => {
    try { await post("/replays/open"); if (!btn.disabled) state.replaceChildren(); }
    catch (e) { if (!btn.disabled) state.replaceChildren(h("p", { class: "err" }, e.message)); }
  } }, "CS2-Replay-Ordner öffnen");
  const drop = h("section", { class: "card drop" },
    h("div", {}, h("h2", {}, "Neues Replay analysieren"), h("p", { class: "soft" }, "Lade dein Match in CS2 herunter (Ansehen, Deine Matches, Herunterladen). Öffne dann den Ordner und zieh die .dem-Datei hierher. FACEIT-Demos gehen auch gepackt."), h("p", {}, folder), state), btn, file);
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
    const p = player(m, info.me), r = result(m, info.me), rate = (k) => h("td", { class: `n ${tone(p?.ratings?.[k], 75, 50)}` }, num(p?.ratings?.[k], p ? " %" : ""));
    return h("tr", { onclick: (e) => { if (!e.target.closest("button, a")) location.hash = `#/m/${m.id}`; } },
      h("th", { scope: "row", class: `edge ${r.known ? r.tone : ""}` }, h("a", { href: `#/m/${m.id}` }, mapName(m.map))),
      h("td", { class: "n" }, h("b", { class: r.known ? r.tone : "" }, `${r.mine}:${r.theirs}`)),
      h("td", { class: "n" }, p ? `${p.kills} / ${p.deaths} / ${p.assists}` : "–"), h("td", { class: "n" }, num(p?.adr)), rate("Aim"), rate("Stellung"), rate("Granaten"),
      h("td", { class: "soft" }, day(m)), h("td", {}, h("button", { class: "link", onclick: () => remove(m) }, "Löschen")));
  };
  app.replaceChildren(h("div", { class: "page" }, h("h1", {}, "Matches"), info.maps ? null : setup(alive), drop,
    list.length ? h("section", { class: "card" }, h("div", { class: "scroll" }, h("table", { class: "board matches" },
      h("thead", {}, h("tr", {}, ["Karte", "Ergebnis", "K / D / A", "ADR", "Aim", "Stellung", "Granaten", "Datum", ""].map((t, i) => h("th", { scope: "col", class: i > 0 && i < 7 ? "n" : "" }, t)))), h("tbody", {}, list.map(row)))))
      : h("p", { class: "soft" }, "Noch keine Matches. Nach dem ersten Replay siehst du hier Ergebnis und Werte.")));
}

function lexikon(types) {
  app.replaceChildren(h("div", { class: "page" }, h("h1", {}, "Fehler-Lexikon"), h("p", { class: "soft" }, "Diese Fehler misst das Programm in jedem Replay. Zu jedem gibt es eine Regel fürs Spiel und eine Übung."),
    h("div", { class: "grid two" }, Object.values(types).map((t) => h("section", { class: "card" }, h("header", {}, h("h2", {}, t.title), h("span", { class: "tag" }, t.area)),
      h("div", { class: "pad stack" }, h("p", {}, t.why), h("p", { class: "goal" }, t.goal), h("p", { class: "soft" }, h("b", {}, "Übung: "), t.drill)))))));
}

addEventListener("hashchange", route);
route();
