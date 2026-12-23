import type { Landmark } from "./shape.ts";

/** A marble obelisk, its joint line a third of the way up where work stopped for 23 years. */
const monument: Landmark = {
  name: "Washington Monument", at: [5, -2.8], heading: 0, clears: 20, height: 169,
  build(shape) {
    shape.box(26, 26, 0, 0.8, "granite");
    shape.box(16.8, 16.8, 0, 46, "limestone", 0, 0, { top: 0.905, roof: null });
    shape.box(15.2, 15.2, 46, 152, "marble", 0, 0, { top: 0.69, roof: null });
    shape.box(10.5, 10.5, 152, 169, "marble", 0, 0, { top: 0.01 });
  },
};

export const washington: readonly Landmark[] = [monument];
