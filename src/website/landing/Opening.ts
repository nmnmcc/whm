/** What wsctl is, the way into it, and what it looks like. */
import { LinkButton } from "#components/Button";
import { Sign } from "#components/Sign";

import { demo } from "../Frame.ts";
import { Picture } from "../Pictures.ts";
import { fullName } from "../Project.ts";
import type { Section } from "./Reader.ts";

export const Opening: Section = (h, to, { language, words: { opening } }) =>
  h.section.class("opening").children(
    h.div.class("opening-sign").children(Sign(h)),
    h.div
      .class("opening-title")
      .children(
        h.p.class("opening-kind").children(h.strong.attr("lang", "en").children(fullName), " ", opening.kind),
        h.h1.class("poster").children(opening.title),
      ),
    h.div
      .class("opening-words")
      .children(
        h.p.class("lead").children(opening.about),
        h.div
          .class("ways")
          .children(
            LinkButton(h, { label: opening.tryIt, look: "main", href: to(demo(language)) }),
            LinkButton(h, { label: opening.read, look: "text", href: to("docs/") }),
          ),
        h.p.class("fine").children(opening.promise),
      ),
    h.div.class("opening-view").children(
      Picture(h, to, {
        language,
        place: "invoices",
        sizes: "(width < 840px) 40rem, (width < 1600px) 60vw, 60rem",
        isFirst: true,
      }),
      Picture(h, to, { language, place: "home", sizes: "(width < 840px) 11rem, 16rem", isFirst: true }),
    ),
  );
