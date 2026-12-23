/** The rules about money, and what the database says to whoever breaks one. */
import { Array } from "effect";

import { Icon } from "#components/Icon";

import { refusals } from "../Refusals.ts";
import type { Section } from "./Reader.ts";

const rules = ["sum", "final", "refund", "twice", "balance", "gap"] as const;

export const Books: Section = (h, _to, { words: { books } }) =>
  h.section
    .class("books")
    .children(
      h.div
        .class("books-title")
        .children(h.h2.class("poster").children(books.title), h.p.class("lead").children(books.about)),
      h.figure
        .class("terminal")
        .children(
          h.pre
            .attrs({ translate: "no", lang: "en" })
            .children(
              h.code.children(
                ...Array.flatMap(refusals, ({ answer, statement }) => [
                  h.span.class("faint").children("wsctl=# "),
                  `${statement}\n`,
                  h.strong("ERROR:"),
                  `  ${answer}\n`,
                ]),
              ),
            ),
          h.figcaption(books.end),
        ),
      h.div
        .class("books-rules")
        .children(
          h.p(books.refused),
          h.ul.children(Array.map(rules, (rule) => h.li.children(Icon(h, "lock"), books[rule]))),
        ),
    );
