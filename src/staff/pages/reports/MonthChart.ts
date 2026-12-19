/** A number for each month, drawn as bars. The table of the report says the same in text. */
import { Array, Number, Option, Order, pipe, String } from "effect";
import type { Html } from "effect/ui/html";

import type { Wording } from "#components/Words";
import type { CalendarDate } from "#domain/CalendarDate";

/** Of the drawing, in pixels. Widths are shares, so that it fits every screen while its letters keep their size. */
const toldLine = 12;
const top = 28;
const bottom = 188;
const monthLine = 206;
const yearLine = 222;
const height = 228;
const round = 4;

/** The share of the width, in percent, that the numbers of the lines have for themselves. */
const gutter = 11;
/** Fewer months do not make wider bars. */
const fewest = 12;

/** The next larger 1, 2 or 5 with zeros, so that the lines stand at numbers that people like. */
const stepFor = (range: number) => {
  const rough = range / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  return pipe(
    [1, 2, 5],
    Array.findFirst((each) => each * power >= rough),
    Option.match({ onNone: () => 10 * power, onSome: (each) => each * power }),
  );
};

const sized = (size: number): string => `${Number.round(size, 2)}`;

export interface MonthValue {
  /** The first day of the month. */
  readonly month: CalendarDate;
  readonly value: number;
  readonly text: string;
}

const isJanuary = ({ month }: MonthValue): boolean => String.slice(5, 7)(month) === "01";

export interface Picture {
  readonly title: string;
  readonly values: ReadonlyArray<MonthValue>;
}

/** One month alone, or nothing at all, makes no picture. */
export const isWorthDrawing = ({ values }: Picture): boolean =>
  values.length > 1 && Array.some(values, ({ value }) => value !== 0);

export const MonthChart = <M>(h: Html.H<M>, { format }: Wording, { title, values }: Picture) => {
  const all = [0, ...Array.map(values, ({ value }) => value)] as const;
  const highest = Array.max(all, Order.Number);
  const lowest = Array.min(all, Order.Number);

  // Whole things are counted in whole steps.
  const step = Math.max(stepFor(highest - lowest), Array.every(all, globalThis.Number.isInteger) ? 1 : 0);
  const first = Math.floor(lowest / step);
  const last = Math.ceil(highest / step);
  const heightOf = (value: number) => ((bottom - top) * value) / ((last - first) * step);
  const zero = bottom + heightOf(first * step);

  const band = (100 - gutter) / Math.max(values.length, fewest);
  // The year stands below its January, or below the first month if there is none, and the months are named from there.
  const anchor = Option.getOrElse(Array.findFirstIndex(values, isJanuary), () => 0);
  const every = Math.ceil(values.length / fewest);

  return h.figure.class("chart").children(
    h.figcaption(title),
    h.svg.attrs({ role: "img", "aria-label": title, height: `${height}` }).children(
      ...Array.map(Array.range(first, last), (index) => {
        const y = zero - heightOf(index * step);
        return h.g
          .key(`line ${index}`)
          .children(
            h.line.class(index === 0 ? "chart-zero" : "chart-line").attrs({ x2: "100%", y1: sized(y), y2: sized(y) }),
            h.svgText.attrs({ y: sized(y - 4) }).children(format.compact(index * step)),
          );
      }),
      ...Array.map(values, (each, index) => {
        const { month, text, value } = each;
        const size = heightOf(Math.abs(value));
        const start = gutter + index * band;
        const middle = `${sized(start + band / 2)}%`;
        return h.g
          .key(month)
          .class("chart-month")
          .children(
            // The whole height answers to the pointer, also where the bar is small.
            h.rect
              .class("chart-room")
              .attrs({ x: `${sized(start)}%`, width: `${sized(band)}%`, y: `${top}`, height: `${bottom - top}` }),
            h.svgText
              .class("chart-told")
              .attrs({ x: "100%", y: `${toldLine}`, "text-anchor": "end" })
              .children(`${format.month(month)}: ${text}`),
            // Only the end of a bar is round. Its foot is cut off at zero.
            value !== 0 &&
              h.svg
                .attrs(value > 0 ? { height: sized(zero) } : { y: sized(zero), height: sized(bottom - zero) })
                .children(
                  h.rect.class("chart-bar").attrs({
                    x: `${sized(start + band / 4)}%`,
                    y: sized(value > 0 ? zero - size : -round),
                    width: `${sized(band / 2)}%`,
                    height: sized(size + round),
                    rx: `${round}`,
                  }),
                ),
            (index - anchor) % every === 0 &&
              h.svgText
                .class((index - anchor) % (2 * every) !== 0 && "chart-spare")
                .attrs({ x: middle, y: `${monthLine}`, "text-anchor": "middle" })
                .children(format.shortMonth(month)),
            (isJanuary(each) || index === anchor) &&
              h.svgText
                .attrs({ x: middle, y: `${yearLine}`, "text-anchor": "middle" })
                .children(String.slice(0, 4)(month)),
          );
      }),
    ),
  );
};
