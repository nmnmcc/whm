/** The way into the demo, with what there is to do in it. */
import { Array } from "effect";

import { LinkButton } from "#components/Button";
import { Icon } from "#components/Icon";
import { texts } from "#demo/Texts";

import { demo } from "../Frame.ts";
import type { Section } from "./Reader.ts";

const places = [
  ["shop", "customer"],
  ["office", "team"],
  ["mails", "mail"],
] as const;

export const Door: Section = (h, to, { language, words: { demo: words } }) => {
  const own = texts[language];
  return h.section.class("entry").children(
    h.div
      .class("door-title")
      .children(
        h.h2.class("poster").children(words.title),
        h.p.class("lead").children(words.about),
        h.div
          .class("ways")
          .children(
            LinkButton(h, { label: words.open, icon: "play", href: to(demo(language)) }),
            h.p.class("fine").children(words.note),
          ),
      ),
    h.ul.class("entries").children(
      Array.map(places, ([place, icon]) => h.li.children(Icon(h, icon), h.h3(own[place]), h.p(words[place]))),
      h.li.children(Icon(h, "schedule"), h.h3(own.nextMonth), h.p(words.time)),
    ),
  );
};
