// Kleine Skizzen zu jeder Fehlerart, in derselben Zeichensprache wie das Standbild.
import { L, svg } from "./ui.js";

const man = (x, y, deg, kind, ring) => svg("g", { transform: `translate(${x} ${y})` }, ...(ring ? [svg("circle", { r: 19, class: "ring" })] : []), svg("path", { transform: `rotate(${deg})`, class: kind, d: "M13 0L-8 8.5L-3.5 0L-8-8.5Z" }));
const wall = (d) => svg("path", { d, class: "wall" });
const line = (d, c = "measure") => svg("path", { d, class: c });
const text = (x, y, t) => { const e = svg("text", { x, y }); e.textContent = t; return e; };
const cross = (x, y) => svg("path", { d: `M${x - 7} ${y - 7}l14 14m0-14l-14 14`, class: "dead" });

const ART = {
  moving_shot: () => [line("M28 112L92 84", "trail"), line("M106 78L236 40", "shot"), man(106, 78, -23, "me", 1), man(222, 74, 180, "foe")],
  crosshair: () => [wall("M150 0V62H176V0"), svg("path", { d: "M66 104L190 126A126 126 0 0 0 183 58Z", class: "wedge" }), line("M66 104L196 127", "shot"), line("M66 104L196 51"), man(66, 104, 10, "me", 1), man(206, 47, 158, "foe")],
  isolated: () => [wall("M118 0V52H150V0M118 150V104H150V150"), line("M52 76H214"), man(52, 76, 20, "me", 1), man(88, 118, 220, "foe"), man(214, 76, 180, "mate"), text(133, 69, L("zu weit", "too far"))],
  multi_angle: () => [wall("M0 40H78M160 40H240"), line("M118 104L40 66"), line("M118 104L206 62"), man(118, 104, -26, "me", 1), man(34, 62, 26, "foe"), man(212, 58, 153, "foe")],
  repeek: () => [wall("M92 150V84H126V150"), line("M72 112C72 52 92 46 116 52", "trail"), line("M136 56H204"), man(120, 56, 0, "me", 1), man(214, 56, 180, "foe")],
  static: () => [wall("M96 40H144V62H96Z"), line("M30 128L82 104", "trail"), line("M212 128L158 104", "trail"), man(120, 88, 90, "me", 1), man(88, 102, -20, "foe"), man(152, 102, 200, "foe")],
  bad_flash: () => [wall("M136 24V126"), svg("circle", { cx: 92, cy: 56, r: 26, class: "flash" }), svg("circle", { cx: 92, cy: 56, r: 7, class: "core" }), man(46, 104, -40, "me", 1), man(196, 76, 180, "foe")],
  unused_util: () => [cross(92, 76), svg("circle", { cx: 92, cy: 76, r: 19, class: "ring" }), ...[136, 164, 192].map((x) => svg("g", { transform: `translate(${x} 76)` }, svg("rect", { x: -8, y: -10, width: 16, height: 23, rx: 4, class: "nade" }), svg("path", { d: "M-4-14H6V-10", class: "pin" })))],
};
export const drawing = (type) => svg("svg", { viewBox: "0 0 240 150", class: "drawing", "aria-hidden": "true" }, ...(ART[type]?.() ?? []));
