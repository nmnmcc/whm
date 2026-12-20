/** How fast it is, in the figures of the last benchmark. */
import { LinkButton } from "@nmnmcc/material/Button";

import type { Results } from "../../../bench/Results.ts";
import { bars, measured } from "../Comparison.ts";
import type { Section } from "./Reader.ts";

export const Speed =
  (results: Results): Section =>
  (h, to, { format, words: { speed } }) => {
    /** What is measured is never as exact as its digits. */
    const perSecond = (value: number) => format.number(value < 100 ? Math.round(value) : Number(value.toPrecision(3)));
    const { customers, invoices } = results.settings;
    return h.section
      .class("loud speed")
      .children(
        h.div
          .class("speed-title")
          .children(
            h.h2.class("poster").children(speed.title),
            h.p.class("lead").children(speed.about(format.number(customers), format.number(invoices))),
            LinkButton(h, { label: speed.how, color: "outlined", href: to("docs/performance/") }),
          ),
        h.div
          .class("comparison")
          .children(
            bars(h, speed.first, perSecond, measured(results, 1, "first invoice")),
            bars(h, speed.again, perSecond, measured(results, 1, "repeated invoice")),
            bars(h, speed.day, perSecond, measured(results, 1, "mixed day")),
          ),
      );
  };
