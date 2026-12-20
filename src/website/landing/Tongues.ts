/** The same invoice for seven readers. Each leads to this page in its language. */
import { Array } from "effect";

import { homeIn } from "#demo/Texts";
import { endonyms, Language } from "#domain/Language";

import { Picture } from "../Pictures.ts";
import type { Section } from "./Reader.ts";

export const Tongues: Section = (h, to, { words: { languages } }) =>
  h.section.class("voices").children(
    h.div
      .class("calm voices-title")
      .children(h.h2.class("poster").children(languages.title), h.p.class("lead").children(languages.about)),
    h.ul
      .class("voices-row")
      .attr("tabindex", "0")
      .children(
        Array.map(Language.literals, (other) =>
          h.li
            .attr("lang", other)
            .children(
              h.a.attrs({ href: to(homeIn(other)), hreflang: other }).children(endonyms[other]),
              Picture(h, to, { language: other, place: "invoice", sizes: "16rem" }),
            ),
        ),
      ),
  );
