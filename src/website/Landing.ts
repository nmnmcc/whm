/**
 * The first page of the site, in every language. Each of its screens answers one doubt of a provider, in the order in
 * which they have them: whose it is, how it looks, the money, the connections, the move, the price, the speed, and
 * whether any of it is true. The page for addresses where nothing is looks the same.
 */
import { Array, DateTime, Effect, Predicate, Struct } from "effect";

import { name, Sign } from "#components/Sign";
import { homeIn } from "#demo/Texts";
import { endonyms, Language } from "#domain/Language";
import * as Format from "#localization/Format";

import type { SideName } from "../../bench/Results.ts";
import type { Race } from "./Comparison.ts";
import { connectionsIn } from "./Connections.ts";
import { demo, homes } from "./Frame.ts";
import { fileAt, fullName, repository, version } from "./Project.ts";
import { isDark } from "./scene/Formations.ts";
import { customers } from "./scene/Way.ts";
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

/** The screens by the names of their pictures. */
type ScreenName = "opening" | "desktop" | "money" | "connections" | "move" | "licence" | "speed" | "end";

/** How much of everything each customer has. */
const held = { customers: 1, services: 2, invoices: 10 };

const sides: Readonly<Record<SideName, string>> = { wsctl: name, paymenter: "Paymenter", fossbilling: "FOSSBilling" };

interface Known {
  readonly connections: Effect.Success<ReturnType<typeof connectionsIn>>;
  readonly race: Race;
}

/**
 * One screen. Its picture is seen where no scene is drawn. What bears a mark lies on the blocks of the scene, and
 * stands among the words without it.
 */
const Screen = (h: Markup, to: To, screen: ScreenName, ...content: ReadonlyArray<Shown>) =>
  h.section
    .class(screen)
    .children(
      h.img.class("still").attrs({ src: to(`${screen}.jpg`), alt: "", loading: "lazy", width: "1600", height: "900" }),
      ...content,
    );

const landing = (h: Markup, to: To, language: Language, { connections, race }: Known) => {
  const words = texts[language];
  const format = Format.make({ language, region: null, timeZone: DateTime.zoneMakeOffset(0) });
  // The names in the order of their modules, some of which are dark.
  const dark = Array.filter(
    Array.flatMap(Struct.keys(words.connections.kinds), (kind) => connections[kind]),
    (_, module) => isDark(module),
  );
  const say = (...content: ReadonlyArray<Shown>) => h.div.class("say").children(...content);
  return h.div.children(
    h.canvas.class("scene").attr("aria-hidden", "true"),
    framed(
      h,
      to,
      language,
      Screen(
        h,
        to,
        "opening",
        say(
          h.h1(...inLines(h, words.opening.heading)),
          h.p.class("tell").children(...inParts(h, words.opening.about)),
          Ways(h, to, language),
        ),
      ),
      Screen(
        h,
        to,
        "desktop",
        h.div
          .class("frame")
          .attr("data-mark", "workbench")
          .children(Workbench(h, language, format)),
      ),
      Screen(
        h,
        to,
        "money",
        say(
          h.h2(...inLines(h, words.money.heading)),
          h.p.class("tell").children(words.money.about),
          h.p.class("legend").children(h.span(words.money.booked), h.span.class("red").children(words.money.unbooked)),
        ),
      ),
      Screen(
        h,
        to,
        "connections",
        say(
          h.h2(...inLines(h, words.connections.heading)),
          h.p.class("tell").children(words.connections.about),
          h.p.class("small").children(words.connections.untried),
        ),
        h.ul.class("names").children(
          ...Array.map(Struct.keys(words.connections.kinds), (kind) =>
            h.li.children(
              h.span(words.connections.kinds[kind]),
              h.ul.children(
                ...Array.map(connections[kind], (connection) =>
                  h.li
                    .class(Array.contains(dark, connection) ? "on-dark" : "")
                    .attr("data-mark", "connection")
                    .children(connection),
                ),
              ),
            ),
          ),
        ),
      ),
      Screen(
        h,
        to,
        "move",
        say(
          h.h2(...inLines(h, words.move.heading)),
          h.p.class("tell").children(words.move.about),
          h.p.class("small").children(words.move.untried),
        ),
        h.p
          .class("legend")
          .children(
            h.span.attr("data-mark", "system").children(words.move.old),
            h.span.class("red").attr("data-mark", "system").children(words.move.rehearsal),
          ),
      ),
      Screen(
        h,
        to,
        "licence",
        say(
          h.h2(...inLines(h, words.licence.heading)),
          h.p.class("tell").children(words.licence.about),
          h.dl
            .class("counts")
            .children(
              ...Array.map(Struct.keys(held), (kind) =>
                h.div.children(
                  h.dt(words.licence.counts[kind]),
                  h.dd.attr("data-each", `${held[kind]}`).children(format.number(customers * held[kind])),
                ),
              ),
              h.div.children(h.dt(words.licence.counts.fee), h.dd(format.number(0))),
            ),
        ),
      ),
      Screen(
        h,
        to,
        "speed",
        say(
          h.h2(words.speed.heading),
          h.p.class("tell").children(words.speed.about),
          h.p
            .class("small")
            .children(words.speed.unit, " ", h.a.attr("href", to("docs/performance/")).children(words.speed.method)),
        ),
        h.ol.class("race").children(
          ...Array.map(race, ({ side, value }) =>
            h.li
              .class(side)
              .attrs({ "data-mark": "road", "data-speed": `${value}` })
              .children(h.span(sides[side]), " ", h.b(format.number(Math.round(value)))),
          ),
        ),
      ),
      Screen(
        h,
        to,
        "end",
        say(h.h2(...inLines(h, words.end.heading)), h.p.class("tell").children(words.end.about), Ways(h, to, language)),
      ),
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
      picture: language === "zh-Hans" ? "share-zh.jpg" : "share-en.jpg",
      scene: "scene.js",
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
        .class("nowhere")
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
