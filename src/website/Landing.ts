/** The first page of the site, in every language, and the one for addresses where nothing is. */
import { Array } from "effect";

import { homeIn } from "#demo/Texts";
import { Language } from "#domain/Language";

import type { Results } from "../../bench/Results.ts";
import { framed, homes } from "./Frame.ts";
import { Books } from "./landing/Books.ts";
import { Door } from "./landing/Door.ts";
import { Night } from "./landing/Night.ts";
import { Opening } from "./landing/Opening.ts";
import { Parts } from "./landing/Parts.ts";
import { Program } from "./landing/Program.ts";
import { readerOf } from "./landing/Reader.ts";
import { Speed } from "./landing/Speed.ts";
import { Start } from "./landing/Start.ts";
import { Tongues } from "./landing/Tongues.ts";
import * as Pictures from "./Pictures.ts";
import { missing, type Sheet } from "./Sheet.ts";
import { texts } from "./Texts.ts";

export const landings = (results: Results): ReadonlyArray<Sheet> => {
  /** Loud and calm in turns. */
  const sections = [Opening, Night, Parts, Books, Speed(results), Program, Tongues, Door, Start];
  return Array.map(Language.literals, (language) => {
    const { description, labels, title } = texts[language];
    const reader = readerOf(language);
    return {
      path: homeIn(language),
      language,
      title,
      description,
      translations: homes,
      picture: Pictures.fileOf(language, "invoices", "light", 1200),
      view: (h, to) =>
        framed(
          h,
          to,
          { labels, language },
          h.main
            .id("content")
            .class("landing")
            .attr("tabindex", "-1")
            .children(Array.map(sections, (section) => section(h, to, reader))),
        ),
    };
  });
};

/** Nobody knows in which language someone looks for what is not there, so it is said in all of them. */
export const missingPage: Sheet = {
  path: missing,
  language: "en",
  title: `${texts.en.missing.title} · wsctl`,
  description: texts.en.missing.about,
  view: (h, to) =>
    framed(
      h,
      to,
      { labels: texts.en.labels, language: "en" },
      h.main
        .id("content")
        .class("calm missing")
        .attr("tabindex", "-1")
        .children(
          h.h1.class("poster").children(texts.en.missing.title),
          Array.map(Language.literals, (language) =>
            h.p
              .attr("lang", language)
              .children(texts[language].missing.about, " ", h.a.attr("href", to(homeIn(language))).children("wsctl")),
          ),
        ),
    ),
};
