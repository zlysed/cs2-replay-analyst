// Kleine Helfer für alle Ansichten.

/** Sprache der Oberfläche. Jeder Text steht an Ort und Stelle in beiden Sprachen: L("Deutsch", "English"). */
export let lang = /^de/i.test(navigator.language) ? "de" : "en";
export const L = (de, en) => (lang === "en" ? en : de);
export function speak(next) { lang = next; document.documentElement.lang = next; }

// Baut DOM-Knoten; Text wird nie als HTML gelesen (Spielernamen sind fremde Eingaben).
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else if (v === true) el.setAttribute(k, "");
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  el.append(...kids.flat(2).filter((k) => k != null && k !== false));
  return el;
}
export function svg(tag, props = {}, ...kids) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(props)) el.setAttribute(k, v);
  el.append(...kids);
  return el;
}
const PATHS = {
  matches: "M4 6h16M4 12h16M4 18h10", lexikon: "M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM9 9h6M9 13h6",
  play: "M8 5.5v13l10.5-6.5z", pause: "M9 6v12M15 6v12", prev: "M14.5 6l-6 6 6 6", next: "M9.5 6l6 6-6 6", down: "M6 9.5l6 6 6-6",
  folder: "M3.5 7a1.5 1.5 0 0 1 1.5-1.5h4l2 2.5h8a1.5 1.5 0 0 1 1.5 1.5V17a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 17z",
  plus: "M12 5.5v13M5.5 12h13", minus: "M5.5 12h13", fit: "M5 9.5V5h4.5M14.5 5H19v4.5M19 14.5V19h-4.5M9.5 19H5v-4.5",
  left: "M5 5.5v4.8h4.8M5.6 10A7.2 7.2 0 1 1 5 14", right: "M19 5.5v4.8h-4.8M18.4 10A7.2 7.2 0 1 0 19 14", eye: "M4 12L18.5 5.5M4 12l14.5 6.5M18.5 5.5a15 15 0 0 1 0 13", bag: "M6 9h12v10.5H6zM9 9V7a3 3 0 0 1 6 0v2M10 13.5h4",
  file: "M12 15V5M8 9l4-4 4 4M5 15v3.5h14V15", trash: "M5 7h14M10 7V5h4v2M7 7l.8 12h8.4L17 7M10.5 10.5v5M13.5 10.5v5",
};
/** Symbol im gemeinsamen Strichstil. */
export const icon = (name) => svg("svg", { viewBox: "0 0 24 24", class: `ico ${name}`, "aria-hidden": "true" }, svg("path", { d: PATHS[name] }));
export const silent = () => L("Das Programm antwortet nicht. Starte es bitte neu.", "The program is not responding. Please restart it.");
export async function api(path, opt) {
  let r;
  try { r = await fetch("/api" + path, { ...opt, headers: { ...opt?.headers, "X-Lang": lang } }); } catch { throw new Error(silent()); }
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof body.detail === "string" ? body.detail : L(`Interner Fehler ${r.status}.`, `Internal error ${r.status}.`));
  return body;
}
export const post = (path) => api(path, { method: "POST" });
export const mapName = (m) => m.replace(/^(de|cs|ar)_/, "").replace(/_/g, " ").replace(/(^| )./g, (c) => c.toUpperCase()).replace(/(\D)(\d)$/, "$1 $2").replace(/ {2}/, " ");
export const num = (v, unit = "") => (v == null ? "–" : lang === "en" ? `${v}${unit.replace(" %", "%")}` : `${String(v).replace(".", ",")}${unit}`);
export const areaName = (a) => (a === "Stellung" ? L(a, "Positioning") : a === "Granaten" ? L(a, "Grenades") : a);
export const day = (m) => new Date(m.created * 1000).toLocaleDateString(L("de", "en-GB"), { day: "2-digit", month: L("2-digit", "short"), year: "numeric" });
export const player = (m, id) => m.info.players.find((p) => p.steamid === id);

/** Ergebnis aus Sicht eines Spielers, sonst aus Sicht der Sieger. */
export function result(match, id) {
  const total = match.info.rounds.length, p = player(match, id);
  const top = Math.max(...match.info.players.map((q) => q.won ?? 0));
  const mine = p ? p.won ?? 0 : top, theirs = total - mine;
  return { mine, theirs, known: !!p, word: mine > theirs ? L("Sieg", "Win") : mine < theirs ? L("Niederlage", "Loss") : L("Unentschieden", "Draw"), tone: mine > theirs ? "good" : mine < theirs ? "bad" : "" };
}
/** Zahl und Einheit nie trennen. */
export const glue = (t) => t.replace(/(\d) (m|s|%|HP)(?![a-zäöü])/gi, "$1\u00a0$2");
export const tone = (v, good, bad) => (v == null ? "" : v >= good ? "good" : v < bad ? "bad" : "mid");

export function ask(title, text, yes) {
  return new Promise((done) => {
    const d = h("dialog", { class: "ask-box", onclose: () => { d.remove(); done(d.returnValue === "ja"); } },
      h("form", { method: "dialog" }, h("h2", {}, title), h("p", { class: "soft" }, text),
        h("div", { class: "row end" }, yes ? h("button", { class: "btn quiet", value: "nein" }, L("Abbrechen", "Cancel")) : null, h("button", { class: "btn", value: "ja" }, yes ?? L("Verstanden", "Got it")))));
    document.body.append(d);
    d.showModal();
  });
}
export const tell = (e) => ask(L("Das hat nicht geklappt", "That did not work"), e.message);
