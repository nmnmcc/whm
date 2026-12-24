/**
 * The first page of the site, in every language. Each of its screens answers one doubt of a provider, in the order in
 * which they have them: whose it is, the money, the connections, the move, the price, the speed, and whether any of it is
 * true. The page for addresses where nothing is looks the same.
 */
import { Array, DateTime, Effect, Predicate, Record, Struct } from "effect";

import { name, Sign } from "#components/Sign";
import { homeIn } from "#demo/Texts";
import { endonyms, Language } from "#domain/Language";
import * as Format from "#localization/Format";

import type { SideName } from "../../bench/Results.ts";
import type { Race } from "./Comparison.ts";
import { connectionsIn } from "./Connections.ts";
import { demo, homes } from "./Frame.ts";
import { fileAt, fullName, repository, version } from "./Project.ts";
import { type Markup, missing, type Sheet, type Shown, type To } from "./Sheet.ts";
import { type Texts, texts } from "./Texts.ts";
import { Workbench } from "./Workbench.ts";

/** The styles of these pages, and those of their fonts that each of them shows. */
const look = { styles: ["landing.css"], fonts: ["inter-400.woff2", "inter-700.woff2"] };

const Demo = (h: Markup, to: To, language: Language) =>
  h.a.attr("href", to(demo(language))).children(texts[language].demo);
const Docs = (h: Markup, to: To, language: Language) => h.a.attr("href", to("docs/")).children(texts[language].docs);

const framed = (h: Markup, to: To, language: Language, ...content: ReadonlyArray<Shown>): Shown => {
  const { kind, menu, source, status } = texts[language];
  return h.div.children(
    h.header.class("top").children(
      h.a
        .class("brand")
        .attr("href", to(homeIn(language)))
        .children(Sign(h), h.span.attr("lang", "en").children(name)),
      h.nav
        .attr("aria-label", menu)
        .children(
          Docs(h, to, language),
          h.a.attr("href", repository).children(source),
          Demo(h, to, language).class("demo"),
        ),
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

/** A line can end between two parts, and within none. */
const inParts = (h: Markup, parts: ReadonlyArray<string>) =>
  Array.map(parts, (part) => h.span.class("part").children(part));

const inLines = (h: Markup, lines: Texts["opening"]["heading"]) =>
  Array.map(lines, (line) => h.span.class("line").children(...(Predicate.isString(line) ? [line] : inParts(h, line))));

/** What to do next. */
const Ways = (h: Markup, to: To, language: Language) =>
  h.p.class("ways").children(Demo(h, to, language).class("key"), Docs(h, to, language));

/** The rehearsal as the guide to moving in shows it, which writes a report on every record. */
export const rehearsal = "wsctl import try moving --report tried";

/** What a rehearsal could find: how many records were read, and how many of them have to be corrected. */
const rehearsed = {
  customers: [1240, 0],
  services: [2310, 3],
  domains: [862, 0],
  invoices: [48_210, 12],
  tickets: [9134, 0],
} as const satisfies Record<keyof Texts["move"]["records"], readonly [read: number, wrong: number]>;

/** How many customers there are in the end, and how much of everything each of them has. */
const customers = 10_000;
const held = { customers: 1, services: 2, invoices: 10 };

const sides: Readonly<Record<SideName, string>> = { wsctl: name, paymenter: "Paymenter", fossbilling: "FOSSBilling" };

interface Known {
  readonly connections: Effect.Success<ReturnType<typeof connectionsIn>>;
  readonly race: Race;
}

const landing = (h: Markup, to: To, language: Language, { connections, race }: Known) => {
  const words = texts[language];
  const format = Format.make({ language, region: null, timeZone: DateTime.zoneMakeOffset(0) });
  return framed(
    h,
    to,
    language,
    h.section
      .class("opening")
      .children(
        h.h1(...inLines(h, words.opening.heading)),
        h.p.class("tell").children(...inParts(h, words.opening.about)),
        Ways(h, to, language),
        Workbench(h, language, format),
      ),
    h.section
      .class("money")
      .children(
        h.h2(...inLines(h, words.money.heading)),
        h.p.class("tell").children(words.money.about),
        h.ul
          .class("attempts")
          .children(
            ...Array.map(Record.values(words.money.attempts), (attempt) =>
              h.li.children(h.span(attempt), h.b(words.money.refused)),
            ),
          ),
      ),
    h.section
      .class("connections")
      .children(
        h.h2(...inLines(h, words.connections.heading)),
        h.dl(
          ...Array.map(Struct.keys(words.connections.kinds), (kind) =>
            h.div.children(
              h.dt(words.connections.kinds[kind]),
              h.dd(...Array.map(connections[kind], (connection) => h.span(connection))),
            ),
          ),
        ),
        h.p.class("tell").children(words.connections.about),
        h.p.class("small").children(words.connections.untried),
      ),
    h.section.class("move").children(
      h.h2(...inLines(h, words.move.heading)),
      h.p.class("tell").children(words.move.about),
      h.div.class("rehearsal").children(
        h.p.class("command").attr("lang", "en").children(h.code(rehearsal)),
        h.table.children(
          h.thead(
            h.tr.children(
              ...Array.map(Record.values(words.move.columns), (column) => h.th.attr("scope", "col").children(column)),
            ),
          ),
          h.tbody(
            ...Array.map(Struct.keys(rehearsed), (kind) => {
              const [read, wrong] = rehearsed[kind];
              return h.tr.children(
                h.th.attr("scope", "row").children(words.move.records[kind]),
                h.td(format.number(read)),
                h.td(format.number(read - wrong)),
                h.td.class(wrong > 0 ? "wrong" : "").children(format.number(wrong)),
              );
            }),
          ),
        ),
        h.p.class("done").children(words.move.done),
      ),
      h.p.class("small").children(words.move.sample, h.br, words.move.untried),
    ),
    h.section
      .class("licence")
      .children(
        h.div
          .class("stage")
          .children(
            h.canvas.class("field").attr("aria-hidden", "true"),
            h.div
              .class("say")
              .children(h.h2(...inLines(h, words.licence.heading)), h.p.class("tell").children(words.licence.about)),
          ),
        h.dl
          .class("counts")
          .children(
            ...Array.map(Struct.keys(held), (kind) =>
              h.div.children(
                h.dt(words.licence.counts[kind]),
                h.dd.attr("data-each", `${held[kind]}`).children(format.number(customers * held[kind])),
              ),
            ),
            h.div.children(h.dt(words.licence.counts.fee), h.dd.class("nothing").children(format.number(0))),
          ),
      ),
    h.section
      .class("speed")
      .children(
        h.div.children(
          h.h2(words.speed.heading),
          h.p(words.speed.about, " ", h.a.attr("href", to("docs/performance/")).children(words.speed.method)),
        ),
        h.div.children(
          h.ul
            .class("race")
            .children(
              ...Array.map(race, ({ share, side, value }) =>
                h.li
                  .class(side)
                  .children(
                    h.span(sides[side]),
                    h.div
                      .class("track")
                      .children(
                        h.span.class("bar").style({ inlineSize: `${100 * share}%` }),
                        h.b(format.number(Math.round(value))),
                      ),
                  ),
              ),
            ),
          h.p.class("unit").children(words.speed.unit),
        ),
      ),
    h.section
      .class("end")
      .children(
        h.h2(...inLines(h, words.end.heading)),
        h.p.class("tell").children(words.end.about),
        Ways(h, to, language),
      ),
  );
};

export const landings = Effect.fn("Landing.landings")(function* (race: Race) {
  return yield* Effect.forEach(Language.literals, (language) =>
    Effect.map(connectionsIn(language), (connections): Sheet => ({
      ...look,
      path: homeIn(language),
      language,
      title: texts[language].title,
      description: texts[language].description,
      translations: homes,
      picture: language === "zh-Hans" ? "share-zh.png" : "share-en.png",
      scripts: ["arrivals.js"],
      view: (h, to) => landing(h, to, language, { connections, race }),
    })),
  );
});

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
        .class("opening nowhere")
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
