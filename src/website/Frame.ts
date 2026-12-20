/** What every page of the site has above and below what it is about. */
import { Array, Record } from "effect";
import type { View } from "effect/ui";

import { homeIn } from "#demo/Texts";
import { endonyms, Language } from "#domain/Language";

import { repository } from "./Project.ts";
import type { Markup, To } from "./Sheet.ts";

export interface Labels {
  readonly skip: string;
  readonly manual: string;
  readonly demo: string;
  readonly source: string;
  readonly languages: string;
  readonly license: string;
}

export const demo = (language: Language): string => `demo/?language=${language}`;

/** Where the first page is in each language. */
export const homes = Record.fromIterableWith(Language.literals, (language) => [language, homeIn(language)]);

interface Place {
  readonly language: Language;
  readonly labels: Labels;
  /** Whether it is a page of the manual. */
  readonly isManual: boolean;
  /** What stands at the end of the top, such as a search. */
  readonly last?: View.Content<never>;
}

const tongues = (h: Markup, to: To, language: Language, labels: Labels) =>
  h.nav
    .class("languages")
    .attr("aria-label", labels.languages)
    .children(
      h.ul.children(
        Array.map(Language.literals, (other) =>
          h.li.children(
            h.a
              .attrs({
                href: to(homeIn(other)),
                hreflang: other,
                lang: other,
                "aria-current": other === language ? "true" : undefined,
              })
              .children(endonyms[other]),
          ),
        ),
      ),
    );

export const framed = (
  h: Markup,
  to: To,
  { isManual, labels, language, last }: Place,
  content: View.Content<never>,
): ReadonlyArray<View.Content<never>> => [
  h.a.class("skip").attr("href", "#content").children(labels.skip),
  h.header.class("top").children(
    h.div.children(
      h.a
        .class("brand")
        .attr("href", to(homeIn(language)))
        .children("wsctl"),
      h.nav
        .attr("aria-label", "wsctl")
        .children(
          h.a.attrs({ href: to("docs/"), "aria-current": isManual ? "true" : undefined }).children(labels.manual),
          h.a.attr("href", to(demo(language))).children(labels.demo),
          h.a.attr("href", repository).children(labels.source),
        ),
      h.div.class("last").children(last ?? tongues(h, to, language, labels)),
    ),
  ),
  content,
  h.footer.class("foot").children(
    h.div.children(
      h.a.attr("href", `${repository}/blob/main/LICENSE`).children(labels.license),
      // They stand above, unless there is something else.
      last !== undefined && tongues(h, to, language, labels),
    ),
  ),
];
