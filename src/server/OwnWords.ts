/** The texts of wsctl that customers read, and what the operator says in their place. */
import { Array, Effect, HashMap, Option, pipe, Record, String, Struct } from "effect";

import { load } from "#customer/Texts";
import { NotFound, Refused } from "#domain/Errors";
import { Language } from "#domain/Language";
import {
  fits,
  mostTexts,
  type OwnTextInput,
  type OwnWords,
  placesIn,
  type TextArea,
  type TextSearch,
  type TextsFound,
  type TextView,
  type UsualText,
  type Word,
} from "#domain/OwnWords";
import { catalogs } from "#localization/Catalogs";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";
import { textsIn } from "#localization/OwnWords";

import { audit, Office } from "./Operation.ts";
import * as Settings from "./Settings.ts";

/** Where the texts of each part of the catalogs are read. */
const areaOf: Readonly<Record<keyof CustomerTexts, TextArea>> = {
  account: "account",
  billing: "billing",
  content: "support",
  domains: "domains",
  entrance: "account",
  frame: "start",
  home: "start",
  orders: "store",
  products: "store",
  progress: "store",
  projects: "services",
  renewals: "domains",
  services: "services",
  store: "store",
  support: "support",
  titles: "start",
};

const areas: ReadonlyArray<readonly [beginning: string, area: TextArea]> = [
  ...Array.map(Record.toEntries(areaOf), ([part, area]) => [`pages.${part}.`, area] as const),
  ["entrance.", "account"],
  ["document.", "billing"],
  ["invoice.", "billing"],
];

const areaIn = (id: string): TextArea =>
  Option.match(
    Array.findFirst(areas, ([beginning]) => String.startsWith(beginning)(id)),
    { onNone: () => "everywhere", onSome: ([, area]) => area },
  );

/** What is on the pages for customers, and on invoices. The texts of mails have pages of their own. */
const usualTexts = Effect.fnUntraced(function* (language: Language) {
  const { shared, texts } = yield* Effect.promise(load[language]);
  const { common, document, entrance, rule, vocabulary } = shared;
  const { invoice } = catalogs[language];
  return textsIn(language, {
    pages: texts,
    common,
    entrance,
    // Some languages address a company otherwise than a person.
    document: Struct.omit(document, ["addressed"]),
    invoice,
    vocabulary,
    rule,
  });
});

const wordOf = (language: Language, usual: string, own: OwnWords[string] | undefined): Word => {
  if (own === undefined) return { language, usual, own: null, state: "usual" };
  const state = !fits(own.text, usual) ? "wrong" : own.usual !== null && own.usual !== usual ? "outdated" : "own";
  return { language, usual, own: own.text, state };
};

export const list = Effect.fn("OwnWords.list")(function* ({
  area,
  languages,
  search = "",
  view = "own",
}: typeof TextSearch.Type) {
  const { settings } = yield* Office;
  const { ownWords } = settings;
  const catalog = yield* Effect.forEach(Array.dedupe(languages), (language) =>
    Effect.map(usualTexts(language), (texts) => ({
      language,
      usual: HashMap.fromIterable(Array.map(texts, ({ id, usual }) => [id, usual] as const)),
      ids: Array.map(texts, Struct.get("id")),
    })),
  );
  /** Whether the operator says something there in any language, also in one that is not asked for. */
  const isSaid = (id: string) => Array.some(Language.literals, (language) => ownWords[language]?.[id] !== undefined);
  const wanted = String.toLowerCase(String.trim(search));
  const texts = pipe(
    // Some languages have more forms for numbers than the first one.
    Array.dedupe(Array.flatMap(catalog, Struct.get("ids"))),
    Array.map((id): UsualText => ({
      id,
      area: areaIn(id),
      words: Array.flatMap(catalog, ({ language, usual }) =>
        Option.match(HashMap.get(usual, id), {
          onNone: () => [],
          onSome: (text) => [wordOf(language, text, ownWords[language]?.[id])],
        }),
      ),
    })),
    Array.filter(
      (text) =>
        (area === undefined || text.area === area) &&
        Array.some(
          [text.id, ...Array.flatMap(text.words, ({ own, usual }) => [usual, own ?? ""])],
          (one) => wanted === "" || String.includes(wanted)(String.toLowerCase(one)),
        ),
    ),
  );
  const isIn: Readonly<Record<TextView, (text: UsualText) => boolean>> = {
    own: ({ words }) => Array.some(words, ({ state }) => state !== "usual"),
    missing: ({ id, words }) => isSaid(id) && Array.some(words, ({ state }) => state === "usual"),
    outdated: ({ words }) => Array.some(words, ({ state }) => state === "outdated"),
    wrong: ({ words }) => Array.some(words, ({ state }) => state === "wrong"),
    all: () => true,
  };
  return {
    texts: Array.take(Array.filter(texts, isIn[view]), mostTexts),
    counts: Record.map(isIn, (is) => Array.countBy(texts, is)),
  } satisfies TextsFound;
});

/** Says a text in the words of the operator, in some languages at once. */
export const save = Effect.fn("OwnWords.save")(function* ({ id, words }: OwnTextInput) {
  const written = Array.flatMap(Language.literals, (language) => {
    const { [language]: text } = words;
    return text === undefined ? [] : [{ language, own: String.trim(text) }];
  });
  const given = yield* Effect.forEach(
    written,
    Effect.fnUntraced(function* ({ language, own }) {
      const found = Array.findFirst(yield* usualTexts(language), (one) => one.id === id);
      if (Option.isNone(found)) return yield* new NotFound();
      const { usual } = found.value;
      if (own !== "" && !fits(own, usual)) {
        return yield* new Refused({ rule: "text_places_wrong", detail: Array.join(placesIn(usual), " ") });
      }
      return { language, usual, own: own === usual ? "" : own };
    }),
  );
  const { ownWords: before } = yield* Settings.change(({ ownWords, ...settings }) => ({
    ...settings,
    ownWords: Array.reduce(given, ownWords, (all, { language, own, usual }) => {
      const those = all[language] ?? {};
      return {
        ...all,
        [language]: own === "" ? Record.remove(those, id) : Record.set(those, id, { text: own, usual }),
      };
    }),
  }));
  yield* Effect.forEach(
    Array.filter(given, ({ language, own }) => (before[language]?.[id]?.text ?? "") !== own),
    ({ language, usual }) => audit({ _tag: "TextReworded", language, text: usual }),
    { discard: true },
  );
});
