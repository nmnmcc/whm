/** Points, directions and views of the scene. To the right of whoever looks along z, x gets smaller. */
import { Array, Number } from "effect";

export type Pair = readonly [x: number, y: number];
export type Vector = readonly [x: number, y: number, z: number];
export type Quad = readonly [x: number, y: number, z: number, w: number];

export const clamp = (value: number): number => Number.clamp(value, { minimum: 0, maximum: 1 });
/** From nothing to one, slow at both ends. */
export const smooth = (value: number): number => {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
};

export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const mixPairs = (a: Pair, b: Pair, t: number): Pair => [mix(a[0], b[0], t), mix(a[1], b[1], t)];
export const mixVectors = (a: Vector, b: Vector, t: number): Vector => [
  mix(a[0], b[0], t),
  mix(a[1], b[1], t),
  mix(a[2], b[2], t),
];

const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vector, b: Vector): Vector => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const unit = (vector: Vector): Vector => {
  const length = Math.hypot(...vector);
  return [vector[0] / length, vector[1] / length, vector[2] / length];
};

/** The world as an eye sees it that looks at a point. */
export const seenFrom = (eye: Vector, point: Vector): DOMMatrix => {
  const ahead = unit([point[0] - eye[0], point[1] - eye[1], point[2] - eye[2]]);
  const right = unit(cross(ahead, [0, 1, 0]));
  const up = cross(right, ahead);
  // One column after the other.
  // oxfmt-ignore
  return new DOMMatrix([
    right[0], up[0], -ahead[0], 0,
    right[1], up[1], -ahead[1], 0,
    right[2], up[2], -ahead[2], 0,
    -dot(right, eye), -dot(up, eye), dot(ahead, eye), 1,
  ]);
};

/** What is far away becomes small. The middle can be beside the middle of the window, which leaves room for words. */
export const lens = (angle: number, ratio: number, [right, up]: Pair): DOMMatrix => {
  const [near, far] = [0.5, 900];
  const scale = 1 / Math.tan(angle / 2);
  // oxfmt-ignore
  return new DOMMatrix([
    scale / ratio, 0, 0, 0,
    0, scale, 0, 0,
    -right, -up, (far + near) / (near - far), -1,
    0, 0, (2 * far * near) / (near - far), 0,
  ]);
};

/** What is far away stays as large as it is, as in the light of the sun. */
export const parallel = (reach: number): DOMMatrix => {
  const [near, far] = [1, reach * 4];
  // oxfmt-ignore
  return new DOMMatrix([
    1 / reach, 0, 0, 0,
    0, 1 / reach, 0, 0,
    0, 0, -2 / (far - near), 0,
    0, 0, -(far + near) / (far - near), 1,
  ]);
};

/** Where an element of the page lies in the scene: its first corner, the ways right and down, and how large a pixel is. */
export interface Plane {
  readonly corner: Vector;
  readonly right: Vector;
  readonly down: Vector;
  readonly pixel: number;
}

/** Lays an element on a plane of a scene that fills a window. Nothing comes out if the plane is behind the eye. */
export const laidOn = (
  { corner, down, pixel, right }: Plane,
  view: DOMMatrix,
  width: number,
  height: number,
): string | undefined => {
  // oxfmt-ignore
  const laid = new DOMMatrix([
    width / 2, 0, 0, 0,
    0, -height / 2, 0, 0,
    0, 0, 1, 0,
    width / 2, height / 2, 0, 1,
  ])
    .multiply(view)
    .multiply(new DOMMatrix([
      right[0] * pixel, right[1] * pixel, right[2] * pixel, 0,
      down[0] * pixel, down[1] * pixel, down[2] * pixel, 0,
      0, 0, 0, 0,
      ...corner, 1,
    ]));
  if (laid.m44 < 0.5) return undefined;
  // The page has no depth of its own, so that nothing of it is cut off.
  const { m11, m12, m14, m21, m22, m24, m41, m42, m44 } = laid;
  const flat = [m11, m12, 0, m14, m21, m22, 0, m24, 0, 0, m44, 0, m41, m42, 0, m44];
  return new DOMMatrix(Array.map(flat, (value) => value / m44)).toString();
};
