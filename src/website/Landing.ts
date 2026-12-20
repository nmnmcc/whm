/** The first page of the site, in every language, and the one for addresses where nothing is. */
import { Array, DateTime, Record } from "effect";

import { homeIn } from "#demo/Texts";
import { Amount } from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import { endonyms, Language } from "#domain/Language";
import { convert, type Quoted } from "#domain/Money";
import { CurrencyCode } from "#domain/Text";
import * as Format from "#localization/Format";

import type { Results } from "../../bench/Results.ts";
import { bars, measured } from "./Comparison.ts";
import { demo, framed, homes } from "./Frame.ts";
import * as Pictures from "./Pictures.ts";
import { repository } from "./Project.ts";
import { type Markup, missing, type Sheet, type To } from "./Sheet.ts";
import { type Named, type Texts, texts } from "./Texts.ts";

const formatOf = (language: Language) => Format.make({ language, region: null, timeZone: DateTime.zoneMakeOffset(0) });

/** The money that readers of a language are likely to know, and roughly what a euro is worth in it. */
const quoted = (code: string, rate: number, decimals = 2): Quoted => ({
  code: CurrencyCode.make(code),
  decimals,
  rate,
});
const euro = quoted("EUR", 1);
const currencies: Record<Language, Quoted> = {
  en: quoted("USD", 1),
  "zh-Hans": quoted("CNY", 8),
  "zh-Hant": quoted("USD", 1),
  ja: quoted("JPY", 160, 0),
  de: euro,
  fr: euro,
  "pt-BR": quoted("BRL", 6),
};

/** What happened in the night of the example: how often, and for how much money in euros. */
const night: ReadonlyArray<readonly [Exclude<keyof Texts["night"], "note" | "title">, number, number?]> = [
  ["invoices", 214, 641_280],
  ["payments", 171, 528_410],
  ["reminders", 9, 26_850],
  ["suspended", 2],
  ["reactivated", 1, 2490],
  ["domains", 38, 45_220],
  ["orders", 3, 6170],
  ["tickets", 4],
  ["byHand", 0],
];
const morning = CalendarDate.make("2026-12-01");

/** A page of the paper on which computers once printed ledgers. wsctl has its colours from it. */
const Printout = (h: Markup, language: Language) => {
  const { count, day, money } = formatOf(language);
  const words = texts[language].night;
  const currency = currencies[language];
  return h.figure
    .class("printout")
    .children(
      h.table(
        h.caption(words.title(day(morning))),
        h.tbody(
          Array.map(night, ([what, times, euros]) =>
            h.tr.children(
              h.th.attr("scope", "row").children(words[what]),
              h.td.class("number").children(count(times).text),
              h.td
                .class("number")
                .children(
                  euros !== undefined && money({ amount: convert(Amount.make(euros), euro, currency), currency }),
                ),
            ),
          ),
        ),
      ),
      h.figcaption(words.note),
    );
};

const listed = (h: Markup, { title, ...parts }: Texts["parts"]) => [
  h.h2(title),
  h.dl.children(
    Array.map(Record.values<string, Named>(parts), ({ about, name }) => h.div.children(h.dt(name), h.dd(about))),
  ),
];

const commands = `git clone ${repository}
cd wsctl
pnpm install --frozen-lockfile
pnpm build
pnpm wsctl install
pnpm wsctl serve`;

const content = (h: Markup, to: To, language: Language, results: Results) => {
  const words = texts[language];
  const format = formatOf(language);
  const perSecond = (value: number) =>
    words.speed.pages(format.count(value < 100 ? Math.round(value) : globalThis.Number(value.toPrecision(3))));
  return h.main
    .id("content")
    .class("landing")
    .attr("tabindex", "-1")
    .children(
      h.section.class("opening").children(
        h.div.children(
          h.h1(words.opening.title),
          h.p.class("lead").children(words.opening.about),
          h.p.class("row").children(
            h.a
              .class("button button-primary")
              .attr("href", to(demo(language)))
              .children(words.opening.tryIt),
            h.a.class("button").attr("href", to("docs/")).children(words.opening.read),
          ),
          h.p.class("faint small").children(words.opening.promise),
        ),
        Printout(h, language),
      ),

      h.section.class("shown").children(
        h.div.children(
          h.h2(words.demo.title),
          h.p(words.demo.about),
          h.p.children(
            h.a
              .class("button")
              .attr("href", to(demo(language)))
              .children(words.demo.open),
          ),
          h.p.class("faint small").children(words.demo.note),
        ),
        Pictures.Pictures(h, to, language),
      ),

      h.section.class("parts").children(...listed(h, words.parts)),

      h.section
        .class("books")
        .children(
          h.div.children(h.h2(words.books.title), h.p(words.books.about)),
          h.div.children(
            h.p.children(h.strong(words.books.refused)),
            h.ul.children(
              Array.map(["sum", "final", "refund", "twice", "balance", "gap"] as const, (rule) =>
                h.li(words.books[rule]),
              ),
            ),
            h.p(words.books.end),
          ),
        ),

      h.section
        .class("speed")
        .children(
          h.div.children(
            h.h2(words.speed.title),
            h.p(words.speed.about(format.number(results.settings.customers), format.number(results.settings.invoices))),
            h.p.children(h.a.attr("href", to("docs/performance/")).children(words.speed.how)),
          ),
          h.div
            .class("comparison")
            .children(
              bars(h, words.speed.first, perSecond, measured(results, 1, "first invoice")),
              bars(h, words.speed.again, perSecond, measured(results, 1, "repeated invoice")),
              bars(h, words.speed.day, perSecond, measured(results, 1, "mixed day")),
            ),
        ),

      h.section.class("tongues").children(
        h.div.children(h.h2(words.languages.title), h.p(words.languages.about)),
        h.ul.children(
          Array.map(Language.literals, (other) => {
            const { day, money } = formatOf(other);
            const currency = currencies[other];
            const sum = money({ amount: convert(Amount.make(123_450), euro, currency), currency });
            return h.li
              .attr("lang", other)
              .children(
                h.a.attrs({ href: to(homeIn(other)), hreflang: other }).children(endonyms[other]),
                h.span(texts[other].languages.due(sum, day(CalendarDate.make("2026-12-24")))),
              );
          }),
        ),
      ),

      h.section
        .class("freedom")
        .children(
          h.div.children(h.h2(words.freedom.title), h.p(words.freedom.about)),
          h.div.children(
            h.h2(words.start.title),
            h.p(words.start.about),
            h.pre.attrs({ tabindex: "0", translate: "no" }).children(h.code(commands)),
            h.p(words.start.young),
            h.p
              .class("row")
              .children(
                h.a.class("button button-primary").attr("href", to("docs/installation/")).children(words.start.install),
                h.a.class("button").attr("href", repository).children(words.start.source),
              ),
          ),
        ),
    );
};

export const landings = (results: Results): ReadonlyArray<Sheet> =>
  Array.map(Language.literals, (language) => ({
    path: homeIn(language),
    language,
    title: texts[language].title,
    description: texts[language].description,
    translations: homes,
    picture: Pictures.fileOf(language, "office", "light"),
    view: (h, to) =>
      framed(h, to, { isManual: false, labels: texts[language].labels, language }, content(h, to, language, results)),
  }));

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
      { isManual: false, labels: texts.en.labels, language: "en" },
      h.main
        .id("content")
        .class("content stack narrow")
        .attr("tabindex", "-1")
        .children(
          h.h1(texts.en.missing.title),
          Array.map(Language.literals, (language) =>
            h.p
              .attr("lang", language)
              .children(texts[language].missing.about, " ", h.a.attr("href", to(homeIn(language))).children("wsctl")),
          ),
        ),
    ),
};
