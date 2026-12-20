/**
 * Puts what the operator says in the place of texts of a catalog. A text has a key, which says where it stands there.
 * One that differs by a number has a key for each form that the language has, such as `invoice.renewal#one`. What a
 * text is told stands in it as `{{1}}`, `{{2}}` and so on.
 *
 * Texts that hold others or choose between them by themselves, such as those for what is wrong in a field, stay as they
 * are.
 */
import { Array, Option, Predicate, Record, String } from "effect";

import type { Language } from "#domain/Language";
import type { OwnWords } from "#domain/OwnWords";

import { categories, type Count } from "./Plural.ts";

const other = "other";

const place = /\{\{(\d+)\}\}/g;

/** The places in a text, each once. */
export const placesIn = (text: string): ReadonlyArray<string> =>
  Array.sort(
    Array.dedupe(Array.map(Array.fromIterable(String.matchAll(place)(text)), ([found]) => found)),
    String.Order,
  );

/** A number of each form that a language can have. */
const numbers = [1, 2, 1_000_000];

/** Stands where a word or a number will be. */
const stand = (index: number, value: number) => {
  const text = `{{${index + 1}}}`;
  return { text, value, toString: () => text };
};

/** What a text of wsctl says, for each form of its number that differs from the last one, `other`. */
const formsOf = (language: Language, text: unknown): Readonly<Record<string, string>> => {
  if (Predicate.isString(text)) return { [other]: text };
  if (!Predicate.isFunction(text)) return {};
  const rules = new Intl.PluralRules(language);
  const forms = Array.flatMap(categories[language], (form) => {
    const value = Option.getOrElse(
      Array.findFirst(numbers, (number) => rules.select(number) === form),
      () => 0,
    );
    const said: unknown = Reflect.apply(
      text,
      undefined,
      Array.makeBy(text.length, (index) => stand(index, value)),
    );
    return Predicate.isString(said) ? [[form, said] as const] : [];
  });
  const usual = Record.fromEntries(forms);
  return Record.filter(usual, (said, form) => form === other || said !== usual[other]);
};

const within = (path: string, name: string) => (path === "" ? name : `${path}.${name}`);
const keyOf = (path: string, form: string) => (form === other ? path : `${path}#${form}`);

/** Every text of a catalog that can be said differently, by its key. */
export const textsIn = (
  language: Language,
  catalog: unknown,
  path = "",
): ReadonlyArray<{ readonly id: string; readonly usual: string }> =>
  Predicate.isObject(catalog)
    ? Array.flatMap(Record.toEntries({ ...catalog }), ([name, value]) => textsIn(language, value, within(path, name)))
    : Array.map(Record.toEntries(formsOf(language, catalog)), ([form, usual]) => ({ id: keyOf(path, form), usual }));

const isCount = (told: unknown): told is Count =>
  Predicate.hasProperty(told, "value") && Predicate.hasProperty(told, "text");

const written = (told: unknown): string => (isCount(told) ? told.text : globalThis.String(told));

/** The text with what it is told in its places. Between the parts of the text stand the numbers of the places. */
const filled = (text: string, told: ReadonlyArray<unknown>): string =>
  Array.join(
    Array.map(String.split(place)(text), (part, index) => (index % 2 === 0 ? part : written(told[Number(part) - 1]))),
    "",
  );

/** One text as the operator says it, in those of its forms for which there is something. */
const saidAs = (language: Language, own: OwnWords, path: string, text: unknown): unknown => {
  const usual = formsOf(language, text);
  if (Record.isEmptyReadonlyRecord(usual)) return text;
  if (!Predicate.isFunction(text)) return own[path] ?? text;
  const rules = new Intl.PluralRules(language);
  return (...told: ReadonlyArray<unknown>): unknown => {
    const form = Option.match(Array.findFirst(told, isCount), {
      onNone: () => other,
      onSome: ({ value }) => rules.select(value),
    });
    const words = own[keyOf(path, Record.has(usual, form) ? form : other)];
    return words === undefined ? Reflect.apply(text, undefined, [...told]) : filled(words, told);
  };
};

/** A catalog in which the operator has the last word. */
export const inOwnWords = <A extends object>(
  language: Language,
  own: OwnWords | undefined,
  catalog: A,
  path = "",
): A => {
  const keys = Record.keys(own ?? {});
  if (own === undefined || !Array.some(keys, String.startsWith(path))) return catalog;
  return new Proxy(catalog, {
    get: (target, name) => {
      const value: unknown = Reflect.get(target, name);
      if (!Predicate.isString(name)) return value;
      const here = within(path, name);
      if (Predicate.isObject(value)) return inOwnWords(language, own, value, here);
      return Array.some(keys, (key) => key === here || String.startsWith(`${here}#`)(key))
        ? saidAs(language, own, here, value)
        : value;
    },
  });
};
