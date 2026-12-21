/** The way into the demo, with what there is to do in it. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Icon } from "@nmnmcc/material/Icon";
import { Array } from "effect";

import { texts } from "#demo/Texts";

import { demo } from "../Frame.ts";
import type { Section } from "./Reader.ts";

const places = [
  ["shop", "person"],
  ["office", "support_agent"],
  ["mails", "mail"],
] as const;

export const Door: Section = (h, to, { language, words: { demo: words } }) => {
  const own = texts[language];
  return h.section.class("loud door").children(
    h.div
      .class("door-title")
      .children(
        h.h2.class("poster").children(words.title),
        h.p.class("lead").children(words.about),
        h.div
          .class("ways")
          .children(
            LinkButton(h, { label: words.open, icon: "play_arrow", size: "medium", href: to(demo(language)) }),
            h.p.class("fine").children(words.note),
          ),
      ),
    h.ul.class("doors").children(
      Array.map(places, ([place, icon]) =>
        h.li.children(Icon(h, icon, { filled: true }), h.h3(own[place]), h.p(words[place])),
      ),
      h.li.children(Icon(h, "schedule", { filled: true }), h.h3(own.nextMonth), h.p(words.time)),
    ),
  );
};
