/** The same page in the other languages, each by its own name. The server remembers the choice. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import { endonyms, Language } from "#domain/Language";

import { choosing } from "./Searching.ts";
import type { Wording } from "./Words.ts";

export const Languages = <M>(h: Html.H<M>, { language, messages }: Wording, path: string) =>
  h.nav
    .class("languages")
    .attr("aria-label", messages.common.language)
    .children(
      h.ul.children(
        Array.map(Language.literals, (other) =>
          h.li.key(other).children(
            h.a
              .attrs({
                // The texts come from the server, which has them in this language only.
                rel: "external",
                href: choosing(path, "language", other),
                hreflang: other,
                lang: other,
                "aria-current": other === language ? "true" : undefined,
              })
              .children(endonyms[other]),
          ),
        ),
      ),
    );
