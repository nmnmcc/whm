import { LinkButton } from "@nmnmcc/material/Button";
/** What every page of the site has above and below what it is about. */
import { Icon } from "@nmnmcc/material/Icon";
import { IconButton } from "@nmnmcc/material/IconButton";
import { Array, Record } from "effect";

import { homeIn } from "#demo/Texts";
import { endonyms, Language } from "#domain/Language";

import { repository } from "./Project.ts";
import type { Markup, Shown, To } from "./Sheet.ts";

export interface Labels {
  readonly skip: string;
  readonly menu: string;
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
  /** What the drawer has besides the ways to the other parts of the site. Wide windows show it beside the page. */
  readonly drawer?: Shown;
  /** What stands in the bar, such as a search. */
  readonly search?: Shown;
  /** What is said above the languages. */
  readonly hint?: string;
}

/** The languages open in front of the page, which a browser does by itself. */
const tongues = (h: Markup, to: To, { hint, labels, language }: Place) => [
  IconButton(h, { icon: "translate", ariaLabel: labels.languages }).attr("popovertarget", "languages"),
  h.nav
    .id("languages")
    .class("sheet tongues")
    .attrs({ popover: "", "aria-label": labels.languages })
    .children(
      hint !== undefined && h.p(hint),
      h.ul.children(
        Array.map(Language.literals, (other) =>
          h.li.children(
            h.a
              .class("drawer-link")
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
    ),
];

const ways = (to: To, { drawer, labels }: Place) => [
  { href: to("docs/"), label: labels.manual, icon: "menu_book", isHere: drawer !== undefined },
  { href: repository, label: labels.source, icon: "code", isHere: false },
];

export const framed = (h: Markup, to: To, place: Place, content: Shown): Shown => {
  const { drawer, labels, language, search } = place;
  return h.div.class(drawer === undefined ? "site" : "site site-manual").children(
    h.a.class("skip").attr("href", "#content").children(labels.skip),
    h.header.class("top").children(
      IconButton(h, { icon: "menu", ariaLabel: labels.menu }).class("top-menu").attr("popovertarget", "drawer"),
      h.a
        .class("top-brand")
        .attr("href", to(homeIn(language)))
        .children("wsctl"),
      h.nav
        .class("top-ways")
        .attr("aria-label", "wsctl")
        .children(
          ...Array.map(ways(to, place), ({ href, isHere, label }) =>
            h.a.attrs({ href, "aria-current": isHere ? "true" : undefined }).children(label),
          ),
        ),
      h.div
        .class("top-end")
        .children(
          search,
          ...tongues(h, to, place),
          LinkButton(h, { label: labels.demo, icon: "play_arrow", href: to(demo(language)) }),
        ),
    ),
    h.div
      .id("drawer")
      .class("sheet drawer")
      .attr("popover", "")
      .children(
        h.nav
          .class("drawer-ways")
          .attr("aria-label", labels.menu)
          .children(
            ...Array.map(ways(to, place), ({ href, icon, isHere, label }) =>
              h.a
                .class("drawer-link")
                .attrs({ href, "aria-current": isHere ? "true" : undefined })
                .children(Icon(h, icon), label),
            ),
          ),
        drawer,
      ),
    content,
    h.footer.class("bottom").children(h.a.attr("href", `${repository}/blob/main/LICENSE`).children(labels.license)),
  );
};
