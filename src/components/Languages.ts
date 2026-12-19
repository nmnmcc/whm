/** The same page in the other languages, each by its own name. The server remembers the choice. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import { endonyms, Language } from "#domain/Language";

import type { Wording } from "./Words.ts";

const inLanguage = (path: string, language: Language): string => {
  const url = new URL(path, "https://here.invalid");
  url.searchParams.set("language", language);
  return `${url.pathname}${url.search}`;
};

export const Languages = <M>(h: Html.H<M>, { language, messages }: Wording, path: string) =>
  h.nav.class("languages").children(
    h.ul.attr("aria-label", messages.common.language).children(
      Array.map(Language.literals, (other) =>
        h.li.key(other).children(
          h.a
            .attrs({
              // The texts come from the server, which has them in this language only.
              rel: "external",
              href: inLanguage(path, other),
              hreflang: other,
              lang: other,
              "aria-current": other === language ? "true" : undefined,
            })
            .children(endonyms[other]),
        ),
      ),
    ),
  );
