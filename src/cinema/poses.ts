import { Cartesian3, Matrix3, Quaternion } from "cesium";
import { subsolarPoint } from "../solar.ts";
import { EARTH_RADIUS_KM } from "../solarWindData.ts";
import type { Look, Orbit } from "./film.ts";

export interface Pose { destination: Cartesian3; direction: Cartesian3; up: Cartesian3 }

const RADIUS = 6_371_000, RAD = Math.PI / 180;

/** The camera for a look at a point of the ground, in Earth-fixed coordinates. */
export function groundPose({ lon, lat, range, heading, pitch }: Look): Pose {
  const l = lon * RAD, b = lat * RAD, h = heading * RAD, p = pitch * RAD;
  const east = new Cartesian3(-Math.sin(l), Math.cos(l), 0);
  const north = new Cartesian3(-Math.sin(b) * Math.cos(l), -Math.sin(b) * Math.sin(l), Math.cos(b));
  const vertical = new Cartesian3(Math.cos(b) * Math.cos(l), Math.cos(b) * Math.sin(l), Math.sin(b));
  const from = (e: number, n: number, u: number) => new Cartesian3(
    east.x * e + north.x * n + vertical.x * u, east.y * e + north.y * n + vertical.y * u, east.z * e + north.z * n + vertical.z * u);
  const direction = from(Math.cos(p) * Math.sin(h), Math.cos(p) * Math.cos(h), Math.sin(p));
  const up = from(-Math.sin(p) * Math.sin(h), -Math.sin(p) * Math.cos(h), Math.cos(p));
  const target = Cartesian3.multiplyByScalar(vertical, RADIUS, new Cartesian3());
  return { destination: Cartesian3.subtract(target, Cartesian3.multiplyByScalar(direction, range * 1000, new Cartesian3()), new Cartesian3()), direction, up };
}

/** `view` turned about `center` around its own vertical, nearer or farther. */
export function around(view: Pose, center: Cartesian3, { turn, zoom }: Orbit): Pose {
  const m = Matrix3.fromQuaternion(Quaternion.fromAxisAngle(view.up, turn));
  const rotate = (v: Cartesian3) => Matrix3.multiplyByVector(m, v, new Cartesian3());
  const offset = Cartesian3.multiplyByScalar(rotate(Cartesian3.subtract(view.destination, center, new Cartesian3())), zoom, new Cartesian3());
  return { destination: Cartesian3.add(center, offset, new Cartesian3()), direction: rotate(view.direction), up: rotate(view.up) };
}
/** The point `view` looks at, `distance` metres ahead. */
export const ahead = (view: Pose, distance: number) =>
  Cartesian3.add(view.destination, Cartesian3.multiplyByScalar(view.direction, distance, new Cartesian3()), new Cartesian3());

/** Side view of the magnetosphere: the Sun to one side, the nose of the magnetopause in the middle. */
export function magnetosphereCamera(time: number): Pose & { target: Cartesian3 } {
  const sun = subsolarPoint(new Date(time)), RE = EARTH_RADIUS_KM * 1000;
  const toSun = Cartesian3.normalize(Cartesian3.fromRadians(sun.longitude * RAD, sun.latitude * RAD), new Cartesian3());
  const side = Cartesian3.normalize(Cartesian3.cross(toSun, Cartesian3.UNIT_Z, new Cartesian3()), new Cartesian3());
  const target = Cartesian3.multiplyByScalar(toSun, 5 * RE, new Cartesian3());
  const destination = Cartesian3.add(Cartesian3.multiplyByScalar(side, 50 * RE, new Cartesian3()), Cartesian3.multiplyByScalar(Cartesian3.UNIT_Z, 12 * RE, new Cartesian3()), new Cartesian3());
  Cartesian3.add(destination, target, destination);
  const direction = Cartesian3.normalize(Cartesian3.subtract(target, destination, new Cartesian3()), new Cartesian3());
  const up = Cartesian3.normalize(Cartesian3.cross(Cartesian3.cross(direction, Cartesian3.UNIT_Z, new Cartesian3()), direction, new Cartesian3()), new Cartesian3());
  return { target, destination, direction, up };
}
