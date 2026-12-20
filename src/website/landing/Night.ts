/** What wsctl does in a night, while the hands of a clock go round. Nothing is left to do by hand. */
import { Icon } from "@nmnmcc/material/Icon";
import { path } from "@nmnmcc/material/Shapes";
import { Array } from "effect";

import type { Markup } from "../Sheet.ts";
import type { Section } from "./Reader.ts";

const works = [
  ["invoices", "receipt_long"],
  ["payments", "credit_card"],
  ["reminders", "notifications"],
  ["suspended", "pause_circle"],
  ["reactivated", "play_circle"],
  ["domains", "globe"],
  ["orders", "dns"],
  ["tickets", "forum"],
] as const;

const face = path("cookie12Sided", { width: 100, height: 100 });

const Clock = (h: Markup) =>
  h.svg
    .class("clock")
    .attrs({ viewBox: "0 0 100 100", "aria-hidden": "true" })
    .children(
      h.path.class("clock-face").attr("d", face),
      h.path.class("clock-hours").attr("d", "M50 53V31"),
      h.path.class("clock-minutes").attr("d", "M50 54V18"),
      h.circle.class("clock-middle").attrs({ cx: "50", cy: "50", r: "3" }),
    );

export const Night: Section = (h, _to, { format, words: { night } }) =>
  h.section
    .class("loud night")
    .children(
      h.div
        .class("night-title")
        .children(h.h2.class("poster").children(night.title), h.p.class("lead").children(night.about), Clock(h)),
      h.div.children(
        h.ul
          .class("works")
          .children(Array.map(works, ([work, icon]) => h.li.children(Icon(h, icon, { filled: true }), night[work]))),
        h.p.class("by-hand").children(h.span(night.byHand), h.strong(format.number(0))),
      ),
    );
