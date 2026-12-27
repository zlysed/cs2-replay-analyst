// Kleine Helfer für alle Ansichten.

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
  file: "M12 15V5M8 9l4-4 4 4M5 15v3.5h14V15", trash: "M5 7h14M10 7V5h4v2M7 7l.8 12h8.4L17 7M10.5 10.5v5M13.5 10.5v5",
};
/** Symbol im gemeinsamen Strichstil. */
export const icon = (name) => svg("svg", { viewBox: "0 0 24 24", class: `ico ${name}`, "aria-hidden": "true" }, svg("path", { d: PATHS[name] }));
export async function api(path, opt) {
  let r;
  try { r = await fetch("/api" + path, opt); } catch { throw new Error("Das Programm antwortet nicht. Starte es bitte neu."); }
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof body.detail === "string" ? body.detail : `Interner Fehler ${r.status}.`);
  return body;
}
export const post = (path) => api(path, { method: "POST" });
export const mapName = (m) => m.replace(/^(de|cs|ar)_/, "").replace(/_/g, " ").replace(/(^| )./g, (c) => c.toUpperCase()).replace(/(\D)(\d)$/, "$1 $2").replace(/ {2}/, " ");
export const num = (v, unit = "") => (v == null ? "–" : `${String(v).replace(".", ",")}${unit}`);
export const day = (m) => new Date(m.created * 1000).toLocaleDateString("de", { day: "2-digit", month: "2-digit", year: "numeric" });
export const player = (m, id) => m.info.players.find((p) => p.steamid === id);

/** Ergebnis aus Sicht eines Spielers, sonst aus Sicht der Sieger. */
export function result(match, id) {
  const total = match.info.rounds.length, p = player(match, id);
  const top = Math.max(...match.info.players.map((q) => q.won ?? 0));
  const mine = p ? p.won ?? 0 : top, theirs = total - mine;
  return { mine, theirs, known: !!p, word: mine > theirs ? "Sieg" : mine < theirs ? "Niederlage" : "Unentschieden", tone: mine > theirs ? "good" : mine < theirs ? "bad" : "" };
}
/** Zahl und Einheit nie trennen. */
export const glue = (t) => t.replace(/(\d) (m|s|%|HP)(?![a-zäöü])/gi, "$1\u00a0$2");
export const tone = (v, good, bad) => (v == null ? "" : v >= good ? "good" : v < bad ? "bad" : "mid");

export function ask(title, text, yes) {
  return new Promise((done) => {
    const d = h("dialog", { class: "ask-box", onclose: () => { d.remove(); done(d.returnValue === "ja"); } },
      h("form", { method: "dialog" }, h("h2", {}, title), h("p", { class: "soft" }, text),
        h("div", { class: "row end" }, yes ? h("button", { class: "btn quiet", value: "nein" }, "Abbrechen") : null, h("button", { class: "btn", value: "ja" }, yes ?? "Verstanden"))));
    document.body.append(d);
    d.showModal();
  });
}
export const tell = (e) => ask("Das hat nicht geklappt", e.message);
