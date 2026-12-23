import type { Landmark, Shape } from "./shape.ts";

/** Parish church of St Mauritius: a plastered nave with a stone roof, a round choir, and the tower with its clock and pointed spire. */
function church(shape: Shape): void {
  // +y: the west front; the choir looks east. Origin: middle of the nave.
  shape.box(20, 29, 0, 9, "white").gable(21.6, 30.4, 9, 17.5, "slate", "y", 0, 0, "white");
  // Porch, and tall round-headed windows between low buttresses.
  shape.box(7, 3, 0, 4.2, "limestone", 0, 15.8).gable(7.8, 3.4, 4.2, 6.6, "slate", "y", 0, 15.8, "white");
  for (const side of [-1, 1]) for (let k = 0; k < 4; k++) {
    const y = -9.6 + k * 6.4;
    shape.box(0.24, 1.9, 3, 7.4, "glaze", side * 10.02, y).box(0.9, 1, 0, 7, "limestone", side * 10.3, y + 3.2);
  }
  shape.lathe([[6.6, 0], [6.6, 8.2], [7.1, 8.4], [0, 13.4]], 12, "white", 0, -14.5).lathe([[7.2, 8.4], [0, 13.6]], 12, "slate", 0, -14.5);
  // The tower stands by the choir.
  const x = 8, y = -17;
  shape.box(7.4, 7.4, 0, 27, "white", x, y).box(8, 8, 26.4, 27, "limestone", x, y);
  for (const [dx, dy, wide, deep] of [[0, 3.75, 3.4, 0.2], [0, -3.75, 3.4, 0.2], [3.75, 0, 0.2, 3.4], [-3.75, 0, 0.2, 3.4]] as const) {
    shape.box(wide, deep, 21.6, 25, "lamp", x + dx, y + dy);
    shape.box(wide * 0.62, deep * 0.62 + 0.06, 15.6, 19.4, "slate", x + dx, y + dy);
  }
  // Four small gables at the foot of the spire.
  shape.gable(7.8, 7.8, 27, 31.5, "slate", "x", x, y, "white").gable(7.8, 7.8, 27, 31.5, "slate", "y", x, y, "white");
  shape.lathe([[4.6, 28], [2.4, 35], [0.15, 47]], 8, "slate", x, y, 22.5).beam([x, y, 46.5], [x, y, 49.5], 0.25, "gold").beam([x - 0.8, y, 48.6], [x + 0.8, y, 48.6], 0.22, "gold");
}

export const zermatt: readonly Landmark[] = [
  { name: "Church of St Mauritius", at: [-203, -133.5], heading: 285, clears: 14, height: 49.5, build: church },
];
