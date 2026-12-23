/** The sign of wsctl: a W of four strokes, each of them wider than the last. */
import { Array, pipe } from "effect";
import type { Html } from "effect/ui/html";

/** The name that stands beside the sign. It is the same in every language. */
export const name = "WebSystem Control";

/** The widths of the strokes. In a small sign the thin ones would be lost. */
const widths: Readonly<Record<"large" | "small", ReadonlyArray<number>>> = {
  large: [1, 2, 3, 4],
  small: [1.6, 2.2, 2.8, 3.4],
};

const height = 12;
/** How far a stroke moves on its way down or up. */
const slant = 2;

/** The outline of one stroke from where it begins. They go down and up in turn. */
const strokeOf = (width: number, index: number, from = 0): string => {
  const to = from + slant;
  const [start, end] = index % 2 === 0 ? [0, height] : [height, 0];
  return `M${from} ${start}H${from + width}L${to + width} ${end}H${to}Z`;
};

/** The outlines of the four strokes, each for itself: 12 high, and up to 6 wide. */
export const strokes: ReadonlyArray<string> = Array.map(widths.large, (width, index) => strokeOf(width, index));

/** The outline of the sign, 18 wide and 12 high. */
export const outlineOf = (size: "large" | "small"): string =>
  pipe(
    widths[size],
    Array.reduce({ outline: "", from: 0 }, ({ from, outline }, width, index) => ({
      outline: `${outline}${strokeOf(width, index, from)}`,
      from: from + slant + width,
    })),
  ).outline;

export const Sign = <M>(h: Html.H<M>, size: "large" | "small" = "large") =>
  h.svg
    .class("sign")
    .attrs({ viewBox: `0 0 18 ${height}`, "aria-hidden": "true" })
    .children(h.path.attr("d", outlineOf(size)));

/** The same as a picture for the tab of a browser. */
export const tabIcon = (color: string, onColor: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="${color}" d="M0 0h24v24H0z"/>` +
  `<path fill="${onColor}" transform="translate(3 6)" d="${outlineOf("small")}"/></svg>`;
