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
