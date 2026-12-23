/**
 * The first page of the site, in every language: one concept, one picture, one thought, the sign taken apart into four
 * ideas, and the way to the documentation. The page for addresses where nothing is looks the same.
 */
import { Array } from "effect";

import { name, Sign, strokes } from "#components/Sign";
import { homeIn } from "#demo/Texts";
import { endonyms, Language } from "#domain/Language";

import { demo, homes } from "./Frame.ts";
import { fileAt, fullName, repository, version } from "./Project.ts";
import { type Markup, missing, type Sheet, type Shown, type To } from "./Sheet.ts";
import { texts } from "./Texts.ts";

/** The styles of these pages, and those of their fonts that each of them shows. */
const look = { styles: ["landing.css"], fonts: ["inter-400.woff2", "inter-700.woff2"] };

const Docs = (h: Markup, to: To, language: Language) => h.a.attr("href", to("docs/")).children(texts[language].docs);

const others = (h: Markup, to: To, language: Language) => [
  h.a.attr("href", to(demo(language))).children(texts[language].demo),
  h.a.attr("href", repository).children(texts[language].source),
];

const framed = (h: Markup, to: To, language: Language, ...content: ReadonlyArray<Shown>): Shown => {
  const { kind, menu, status } = texts[language];
  return h.div.children(
    h.header.class("top").children(
      h.a
        .class("brand")
        .attr("href", to(homeIn(language)))
        .children(Sign(h), h.span.attr("lang", "en").children(name)),
      h.nav.attr("aria-label", menu).children(Docs(h, to, language), ...others(h, to, language)),
    ),
    h.main.id("content").children(...content),
    h.footer.children(
      Sign(h),
      h.p(kind),
      h.p(status(version), h.br, h.a.attr("href", fileAt("LICENSE")).children("AGPL 3.0")),
      h.ul.class("tongues").children(
        ...Array.map(Language.literals, (other) =>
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
    ),
  );
};

/** From the thinnest stroke to the thickest. */
const ideas = ["record", "time", "rule", "ownership"] as const;

const landing = (h: Markup, to: To, language: Language) => {
  const words = texts[language];
  return framed(
    h,
    to,
    language,
    h.section.class("opening").children(h.h1(words.heading), h.p(words.kind)),
    h.div
      .class("view")
      .children(h.img.attrs({ src: to("field.jpg"), alt: "", width: "2160", height: "900", fetchpriority: "high" })),
    h.section
      .class("thought")
      .children(...Array.map(words.thought, (parts) => h.p(...Array.map(parts, (part) => h.span(part))))),
    h.ul
      .class("ideas")
      .children(
        ...Array.map(Array.zip(ideas, strokes), ([idea, outline]) =>
          h.li
            .class("idea")
            .children(
              h.svg
                .class("stroke")
                .attrs({ viewBox: "0 0 6 12", "aria-hidden": "true" })
                .children(h.path.attr("d", outline)),
              h.h2(words.ideas[idea].name),
              h.p(words.ideas[idea].about),
            ),
        ),
      ),
    h.section.class("onward").children(Docs(h, to, language).class("docs"), h.p(...others(h, to, language))),
  );
};

export const landings: ReadonlyArray<Sheet> = Array.map(Language.literals, (language) => ({
  ...look,
  path: homeIn(language),
  language,
  title: texts[language].title,
  description: texts[language].description,
  translations: homes,
  picture: language === "zh-Hans" ? "share-zh.png" : "share-en.png",
  view: (h, to) => landing(h, to, language),
}));

/** Nobody knows in which language someone looks for what is not there, so it is said in all of them. */
export const missingPage: Sheet = {
  ...look,
  path: missing,
  language: "en",
  title: `404 · ${fullName}`,
  description: texts.en.missing,
  view: (h, to) =>
    framed(
      h,
      to,
      "en",
      h.section
        .class("opening")
        .children(
          h.h1("404"),
          h.ul.children(
            ...Array.map(Language.literals, (language) =>
              h.li.attr("lang", language).children(texts[language].missing),
            ),
          ),
        ),
    ),
};
