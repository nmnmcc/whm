/** The texts of wsctl that customers read, and what the operator says in their place. */
import { Array, Effect, Option, Record, Result, String, Struct } from "effect";

import { load } from "#customer/Texts";
import { NotFound, Refused } from "#domain/Errors";
import type { Language } from "#domain/Language";
import { mostTexts, type OwnTextInput, type OwnWords, type TextSearch, type UsualText } from "#domain/OwnWords";
import { catalogs } from "#localization/Catalogs";
import { placesIn, textsIn } from "#localization/OwnWords";

import { audit, Office } from "./Operation.ts";
import * as Settings from "./Settings.ts";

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

/** Those with words of the operator come first. */
export const list = Effect.fn("OwnWords.list")(function* ({ language, search = "" }: typeof TextSearch.Type) {
  const { settings } = yield* Office;
  const own: OwnWords = settings.ownWords[language] ?? {};
  const wanted = String.toLowerCase(String.trim(search));
  const all = Array.map(yield* usualTexts(language), ({ id, usual }): UsualText => ({
    id,
    usual,
    own: own[id] ?? null,
  }));
  const found = Array.filter(all, (text) =>
    Array.some([text.usual, text.own ?? "", text.id], (one) => String.includes(wanted)(String.toLowerCase(one))),
  );
  const [changed, usual] = Array.partition(found, (text) =>
    text.own === null ? Result.fail(text) : Result.succeed(text),
  );
  return { count: found.length, texts: Array.take([...changed, ...usual], mostTexts) };
});

export const save = Effect.fn("OwnWords.save")(function* ({ id, language, text }: typeof OwnTextInput.Type) {
  const found = Array.findFirst(yield* usualTexts(language), (one) => one.id === id);
  if (Option.isNone(found)) return yield* new NotFound();
  const { usual } = found.value;
  const own = String.trim(text);
  const places = Array.join(placesIn(usual), " ");
  if (own !== "" && Array.join(placesIn(own), " ") !== places) {
    return yield* new Refused({ rule: "text_places_wrong", detail: places });
  }
  yield* Settings.change(({ ownWords, ...settings }) => {
    const before: OwnWords = ownWords[language] ?? {};
    const after = own === "" || own === usual ? Record.remove(before, id) : Record.set(before, id, own);
    return { ...settings, ownWords: { ...ownWords, [language]: after } };
  });
  return yield* audit({ _tag: "TextReworded", language, text: usual });
});
