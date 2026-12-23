/** What wsctl does in a night, while the hands of a clock go round. Nothing is left to do by hand. */
import { Array } from "effect";

import { Icon } from "#components/Icon";

import type { Markup } from "../Sheet.ts";
import type { Section } from "./Reader.ts";

const works = [
  ["invoices", "invoice"],
  ["payments", "payment"],
  ["reminders", "bell"],
  ["suspended", "suspend"],
  ["reactivated", "play"],
  ["domains", "globe"],
  ["orders", "server"],
  ["tickets", "ticket"],
] as const;

const Clock = (h: Markup) =>
  h.svg
    .class("clock")
    .attrs({ viewBox: "0 0 100 100", "aria-hidden": "true" })
    .children(
      h.rect.class("clock-face").attrs({ width: "100", height: "100" }),
      h.path.class("clock-hours").attr("d", "M50 53V31"),
      h.path.class("clock-minutes").attr("d", "M50 54V18"),
      h.circle.class("clock-middle").attrs({ cx: "50", cy: "50", r: "3" }),
    );

export const Night: Section = (h, _to, { format, words: { night } }) =>
  h.section
    .class("night")
    .children(
      h.div
        .class("night-title")
        .children(h.h2.class("poster").children(night.title), h.p.class("lead").children(night.about), Clock(h)),
      h.div.children(
        h.ul.class("works").children(Array.map(works, ([work, icon]) => h.li.children(Icon(h, icon), night[work]))),
        h.p.class("by-hand").children(h.span(night.byHand), h.strong(format.number(0))),
      ),
    );
