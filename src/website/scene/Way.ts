/** The way through the scene: where the eye is at each place of the page, what the blocks are there, and in which light. */
import { Array, Option } from "effect";

import type { Form } from "./Formations.ts";
import { clamp, mix, mixPairs, mixVectors, type Pair, type Quad, smooth, type Vector } from "./Space.ts";

/** In which order the blocks go to the next formation: as chance has it, one module after the other, or each by itself. */
type Turn = "chance" | "modules" | "blocks";

interface Stop {
  /** How far down the page it is, counted in screens. */
  readonly at: number;
  readonly form: Form;
  readonly eye: Vector;
  readonly look: Vector;
  /** What a window that is higher than it is wide shows of a formation that would be too small there. */
  readonly tall?: { readonly eye: Vector; readonly look: Vector };
  /** The angle that the eye takes in. */
  readonly angle: number;
  /** How far the picture is moved in a wide window and in a tall one, so that the words have a place of their own. */
  readonly shift: Pair;
  readonly low: Pair;
  /** How much further off the eye is in a tall window than the shape of the window asks for. */
  readonly back: number;
  /** In which direction the blocks swell, and how much. */
  readonly wave: Quad;
  /** Half the length of the way along which blocks go, or nothing if they stand. */
  readonly way: number;
  /** How much there is of the red light that goes over the blocks. */
  readonly band: number;
  readonly ground: Vector;
  /** How far one sees. */
  readonly haze: number;
  /** How much the floor mirrors. */
  readonly mirror: number;
  /** Where the light comes from, and how far its shadows reach. */
  readonly lamp: Vector;
  readonly reach: number;
  /** How wildly the blocks fly on their way to this stop, and in which order. */
  readonly wild: number;
  readonly turn: Turn;
}

const usual = {
  angle: 0.6,
  shift: [0, 0],
  low: [0, 0.2],
  back: 1,
  wave: [0, 0, 0, 0],
  way: 0,
  band: 0,
  ground: [0.028, 0.028, 0.03],
  haze: 90,
  mirror: 0.5,
  lamp: [-0.6, 0.9, -0.55],
  reach: 26,
  wild: 1,
  turn: "chance",
} as const satisfies Partial<Stop>;

const sign = {
  ...usual,
  form: "sign",
  look: [0, 5.6, 0],
  low: [0, 0.3],
  haze: 120,
  lamp: [0.75, 0.8, -0.6],
  reach: 20,
} as const;
const sea = { ...usual, form: "sea", haze: 62, mirror: 0, lamp: [0.5, 0.5, 0.8], reach: 44 } as const;
const gate = { ...usual, form: "gate", shift: [0.42, 0], angle: 0.66, way: 46, reach: 30 } as const;
const modules = {
  ...usual,
  look: [0, 1.4, 0],
  shift: [0.2, 0.1],
  low: [0, 0.36],
  ground: [0.8, 0.8, 0.81],
  haze: 150,
  mirror: 0.12,
  lamp: [-0.5, 1, -0.35],
  reach: 30,
} as const;
const estate = { ...usual, look: [0, 3, 0], shift: [0.27, 0], back: 1.42 } as const;
const city = { ...usual, angle: 0.72, lamp: [0.85, 0.7, -0.45] } as const;
const roads = { ...usual, form: "roads", angle: 0.7, way: 80, haze: 96, reach: 48 } as const;
const end = {
  ...usual,
  form: "end",
  look: [0, 5.8, 0],
  shift: [0.3, 0],
  ground: [0.79, 0.06, 0.085],
  haze: 160,
  mirror: 0.1,
  lamp: [-0.7, 0.75, -0.5],
  reach: 20,
} as const;

const stops: ReadonlyArray<Stop> = [
  { ...sign, at: 0, eye: [-17, 3.2, -21], shift: [0.34, 0.02], wave: [0, 0, 1, 0.55] },
  { ...sign, at: 0.7, eye: [6, 6, -20], shift: [0.2, 0], wave: [0, 0, 1, 1.3] },
  { ...sea, at: 1.12, eye: [-7, 9.5, -30], look: [0, 5.2, 0], wave: [0, 1, 0, 1.2] },
  { ...sea, at: 1.8, eye: [7, 8, -29], look: [0, 5.4, 0], wave: [0, 1, 0, 1.6] },
  { ...gate, at: 2.12, eye: [-30, 13, -26], look: [-4, 7, 0] },
  { ...gate, at: 2.8, eye: [-15, 9, -33], look: [-3, 7.4, 0] },
  { ...modules, at: 3.12, form: "apart", eye: [-25, 27, -32], look: [0, 5, 0], shift: [0.2, 0] },
  {
    ...modules,
    at: 3.5,
    form: "docked",
    eye: [-17, 42, -31],
    tall: { eye: [15, 24, -15], look: [9, 1.4, -1] },
    wild: 0,
    turn: "modules",
  },
  { ...modules, at: 3.8, form: "docked", eye: [-11, 46, -28], tall: { eye: [-6, 24, -15], look: [-9, 1.4, 1] } },
  { ...estate, at: 4.12, form: "one", eye: [-30, 14, -38], look: [-5, 3, 0] },
  { ...estate, at: 4.45, form: "both", eye: [-14, 13, -48], wild: 0.8 },
  { ...estate, at: 4.62, form: "both", eye: [-4, 14, -50] },
  { ...estate, at: 4.85, form: "one", eye: [4, 14, -49], wild: 0.8 },
  { ...city, at: 5.1, form: "first", eye: [-13, 9, 2], look: [14, 0, 27], shift: [0.15, -0.4], mirror: 0.2, reach: 60 },
  {
    ...city,
    at: 5.62,
    form: "city",
    eye: [-24, 27, -30],
    look: [26, 6, 46],
    shift: [0, -0.68],
    band: 1,
    haze: 200,
    mirror: 0,
    reach: 90,
    wild: 0,
    turn: "blocks",
  },
  {
    ...city,
    at: 5.82,
    form: "city",
    eye: [-26, 32, -36],
    look: [26, 6, 46],
    shift: [0, -0.68],
    band: 1,
    haze: 210,
    mirror: 0,
    reach: 90,
  },
  { ...roads, at: 6.12, eye: [32, 34, -34], look: [-3, 0, 12], shift: [0.1, -0.08] },
  { ...roads, at: 6.8, eye: [27, 32, -38], look: [-3, 0, 11], shift: [0.1, -0.04] },
  { ...end, at: 7.12, eye: [-7, 7.5, -31], wave: [0, 0, 1, 0.5] },
  { ...end, at: 8, eye: [5, 6, -29], wave: [0, 0, 1, 1.1] },
];

/** How far through its screen the scene stands for whoever wants no motion. */
export const stillAt = [0.3, 0.5, 0.5, 0.7, 0.55, 0.75, 0.5, 0.5] as const;

/** Whether a window is so high that the picture is above the words. The style of the page asks the same. */
export const isTall = (ratio: number): boolean => ratio < 0.95;

/** What there is to draw at a moment. What the blocks come from and go to is there twice. */
export interface Moment {
  readonly from: Pick<Stop, "form" | "wave" | "way" | "band">;
  readonly to: Pick<Stop, "form" | "wave" | "way" | "band">;
  /** How far they are on their way, and how wildly and in which order they go. */
  readonly mixing: number;
  readonly wild: number;
  readonly turn: Turn;
  readonly seconds: number;
  readonly eye: Vector;
  readonly look: Vector;
  readonly angle: number;
  readonly shift: Pair;
  readonly ground: Vector;
  readonly haze: number;
  readonly mirror: number;
  readonly lamp: Vector;
  readonly reach: number;
}

const pairs = Array.zip(stops, Array.drop(stops, 1));
const seenIn = (stop: Stop, ratio: number) => (isTall(ratio) ? { ...stop, ...stop.tall } : stop);

/** The scene at a place of the page, in a window of some shape. */
export const momentAt = (place: number, seconds: number, ratio: number): Moment | undefined => {
  const pair = Option.orElse(
    Array.findFirst(pairs, ([, { at }]) => at > place),
    () => Array.last(pairs),
  );
  if (Option.isNone(pair)) return undefined;
  const [from, to] = [seenIn(pair.value[0], ratio), seenIn(pair.value[1], ratio)];
  const mixing = clamp((place - from.at) / (to.at - from.at));
  const t = smooth(mixing);
  // The narrower a window is, the higher is the picture, and the further off is the eye.
  const narrow = clamp((1.65 - ratio) / 0.8);
  const off = ratio < 1.5 ? 1 + (1.5 - ratio) * 0.75 * (1 + (mix(from.back, to.back, t) - 1) * narrow * 2.2) : 1;
  const look = mixVectors(from.look, to.look, t);
  return {
    from,
    to,
    mixing,
    wild: from.form === to.form ? 0 : to.wild,
    turn: to.turn,
    seconds,
    eye: mixVectors(look, mixVectors(from.eye, to.eye, t), off),
    look,
    angle: mix(from.angle, to.angle, t),
    shift: mixPairs(mixPairs(from.shift, to.shift, t), mixPairs(from.low, to.low, t), narrow),
    ground: mixVectors(from.ground, to.ground, t),
    haze: mix(from.haze, to.haze, t) * off,
    mirror: mix(from.mirror, to.mirror, t),
    lamp: mixVectors(from.lamp, to.lamp, t),
    reach: mix(from.reach, to.reach, t),
  };
};

/** Before anything else the sign rises out of the sea. */
export const rising = (moment: Moment, risen: number): Moment => ({
  ...moment,
  from: { form: "sea", wave: [0, 1, 0, 1], way: 0, band: 0 },
  to: { ...sign, wave: [0, 0, 1, 0.55] },
  mixing: risen,
  wild: 0.7,
  turn: "chance",
});

/** How many customers there are when all have come. */
export const customers = 10_000;
/** How many of them have come at a place of the page. */
export const arrivedAt = (place: number): number =>
  Math.round(clamp(((place - 5.1) / 0.52) * (1.55 / 1.2)) ** 1.5 * customers);
