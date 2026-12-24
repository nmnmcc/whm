/** What of the page lies on the blocks: the workbench, the names of the connections and of the systems, and the speeds. */
import { Array } from "effect";

import { placeOf, roadPace } from "./Formations.ts";
import { type Plane, smooth } from "./Space.ts";
import { isTall } from "./Way.ts";

export type Mark = "workbench" | "connection" | "system" | "road";

/** Where something lies, and how clearly it is seen. */
interface Laid {
  readonly plane: Plane;
  readonly shown: number;
}

/** The eye is on the near side, so that whoever reads goes against x. */
const flat = { right: [-1, 0, 0], down: [0, 0, -1] } as const;

/** Comes between the first two places, and goes between the last two. */
const between = (place: number, comes: number, isThere: number, goes: number, isGone: number) =>
  Math.min(smooth((place - comes) / (isThere - comes)), smooth((isGone - place) / (isGone - goes)));

/** The workbench stands up out of the sea, and goes up in the end. */
const workbench = (place: number, ratio: number, pixels: number): Laid => {
  const risen = smooth((place - 0.86) / 0.42);
  const lean = 1.45 * (1 - risen) + 0.2;
  const width = isTall(ratio) ? 12.5 : 22;
  return {
    plane: {
      corner: [width / 2, 1 + 11.5 * risen + 30 * smooth((place - 1.74) / 0.3), 2 - 6 * (1 - risen)],
      right: flat.right,
      down: [0, -Math.cos(lean), -Math.sin(lean)],
      pixel: width / pixels,
    },
    shown: between(place, 0.92, 1.12, 1.8, 1.98),
  };
};

/** Each name is there once its module has docked. */
const connection = (place: number, module: number, modules: number, groups: number): Laid => {
  const [x, z] = placeOf(module, modules);
  const docked = (((place - 3.12) / 0.38) * 1.55 - (module / groups) * 1.2) / 0.35;
  return {
    plane: { ...flat, corner: [x + 2.2, 2.92, z + 2.1], pixel: 0.023 },
    shown: Math.min(smooth((docked - 0.85) / 0.3), smooth((3.92 - place) / 0.08)),
  };
};

/** What lies on the blocks at a place of the page, whose workbench is so many pixels wide. */
export const marksAt = (
  place: number,
  ratio: number,
  { groups, modules, pixels }: { readonly groups: number; readonly modules: number; readonly pixels: number },
): Readonly<Record<Mark, ReadonlyArray<Laid>>> => ({
  workbench: [workbench(place, ratio, pixels)],
  connection: Array.makeBy(modules, (module) => connection(place, module, modules, groups)),
  system: [
    { plane: { ...flat, corner: [-4.6, 0.02, -8], pixel: 0.05 }, shown: between(place, 4.08, 4.2, 4.86, 4.96) },
    { plane: { ...flat, corner: [15.4, 0.02, -8], pixel: 0.05 }, shown: between(place, 4.36, 4.45, 4.6, 4.68) },
  ],
  road: Array.makeBy(3, (road) => ({
    plane: {
      ...flat,
      corner: [isTall(ratio) ? 7.6 : 15, 0.02, road * roadPace - 6.5],
      pixel: isTall(ratio) ? 0.046 : 0.058,
    },
    shown: between(place, 6.06, 6.2, 6.84, 6.94),
  })),
});
