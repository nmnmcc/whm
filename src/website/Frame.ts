/** What every page of the manual has above, beside and below its text. */
import { Array, Record } from "effect";

import { IconButton } from "#components/Button";
import { Icon } from "#components/Icon";
import { name, Sign } from "#components/Sign";
import { homeIn } from "#demo/Texts";
import { endonyms, Language } from "#domain/Language";

import { fileAt, repository } from "./Project.ts";
import type { Markup, Shown, To } from "./Sheet.ts";
import { texts } from "./Texts.ts";

export const demo = (language: Language): string => `demo/?language=${language}`;

/** Where the first page is in each language. */
export const homes = Record.fromIterableWith(Language.literals, (language) => [language, homeIn(language)]);

/** The languages open in front of the page, which a browser does by itself. */
const tongues = (h: Markup, to: To) => [
  IconButton(h, { icon: "globe", label: "Language" }).attr("popovertarget", "languages"),
  h.nav
    .id("languages")
    .class("sheet tongues")
    .attrs({ popover: "", "aria-label": "Language" })
    .children(
      h.p("The manual is in English. The first page and wsctl itself speak all of these:"),
      h.ul.children(
        Array.map(Language.literals, (other) =>
          h.li.children(
            h.a
              .class("drawer-link")
              .attrs({ href: to(homeIn(other)), hreflang: other, lang: other })
              .children(endonyms[other]),
          ),
        ),
      ),
    ),
];

/** The same ways, by the same names, as the first page has. */
const ways = (to: To) => [
  { href: to("docs/"), label: texts.en.docs, icon: "book" as const, isHere: true },
  { href: repository, label: texts.en.source, icon: "webhook" as const, isHere: false },
  { href: to(demo("en")), label: texts.en.demo, icon: "play" as const, isHere: false },
];

/** The drawer has what leads to the other pages. Wide windows show it beside the text. */
export const framed = (
  h: Markup,
  to: To,
  { drawer, search }: { readonly drawer: Shown; readonly search: Shown },
  content: Shown,
): Shown =>
  h.div.class("site").children(
    h.a.class("skip").attr("href", "#content").children("Skip to the content"),
    h.header.class("top").children(
      IconButton(h, { icon: "menu", label: "Menu" }).class("top-menu").attr("popovertarget", "drawer"),
      h.a
        .class("top-brand")
        .attr("href", to(homeIn("en")))
        .children(Sign(h), h.span(name)),
      h.div.class("top-end").children(
        search,
        h.nav
          .class("top-ways")
          .attr("aria-label", texts.en.menu)
          .children(
            ...Array.map(ways(to), ({ href, icon, isHere, label }) =>
              h.a
                .class(icon === "play" ? "demo" : "")
                .attrs({ href, "aria-current": isHere ? "true" : undefined })
                .children(label),
            ),
          ),
        ...tongues(h, to),
      ),
    ),
    h.div
      .id("drawer")
      .class("sheet drawer")
      .attr("popover", "")
      .children(
        h.nav
          .class("drawer-ways")
          .attr("aria-label", texts.en.menu)
          .children(
            ...Array.map(ways(to), ({ href, icon, isHere, label }) =>
              h.a
                .class("drawer-link")
                .attrs({ href, "aria-current": isHere ? "true" : undefined })
                .children(Icon(h, icon), label),
            ),
          ),
        drawer,
      ),
    content,
    h.footer.class("bottom").children(h.a.attr("href", fileAt("LICENSE")).children("Free software under the AGPL 3.0")),
  );
