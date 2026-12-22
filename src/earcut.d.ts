declare module "earcut" {
  /** Triangle corner indices of a polygon (flat x, y list) whose holes start at the given corner indices. */
  export default function earcut(data: ArrayLike<number>, holeIndices?: ArrayLike<number>, dim?: number): number[];
}
