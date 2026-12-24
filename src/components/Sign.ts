/** The sign of wsctl: a W of four strokes, each of them wider than the last. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

/** The name that stands beside the sign. It is the same in every language. */
export const name = "WebSystem Control";

/** The widths of the strokes. In a small sign the thin ones would be lost. */
const widths: Readonly<Record<"large" | "small", ReadonlyArray<number>>> = {
  large: [1, 2, 3, 4],
  small: [1.6, 2.2, 2.8, 3.4],
};

export const height = 12;
/** How far a stroke moves on its way down or up. */
const slant = 2;

/** The strokes from left to right: how wide each of them is, and where it begins above and below. */
export const strokesOf = (size: "large" | "small") =>
  Array.mapAccum(widths[size], 0, (from, width, index) => {
    const to = from + slant;
    const [above, below] = index % 2 === 0 ? [from, to] : [to, from];
    return [to + width, { above, below, width }];
  })[1];

/** The outline of the sign, 18 wide and 12 high. */
export const outlineOf = (size: "large" | "small"): string =>
  Array.join(
    Array.map(
      strokesOf(size),
      ({ above, below, width }) => `M${above} 0H${above + width}L${below + width} ${height}H${below}Z`,
    ),
    "",
  );

export const Sign = <M>(h: Html.H<M>, size: "large" | "small" = "large") =>
  h.svg
    .class("sign")
    .attrs({ viewBox: `0 0 18 ${height}`, "aria-hidden": "true" })
    .children(h.path.attr("d", outlineOf(size)));

/** The same as a picture for the tab of a browser. */
export const tabIcon = (color: string, onColor: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="${color}" d="M0 0h24v24H0z"/>` +
  `<path fill="${onColor}" transform="translate(3 6)" d="${outlineOf("small")}"/></svg>`;
