/** Words in double braces that stand for something in what staff write to whoever asked. */
import { Array, Option, pipe, Schema, String } from "effect";

import { escaped } from "./Markdown.ts";

export const Placeholder = Schema.Literals([
  "name",
  "ticket",
  "subject",
  "department",
  "product",
  "domain",
  "staff",
  "company",
]);
export type Placeholder = typeof Placeholder.Type;

const isPlaceholder = Schema.is(Placeholder);

const ofFields = "fields.";

/** What a custom field of the ticket or of its customer is called among them, such as `fields.server_name`. */
export const fieldPlaceholder = (key: string): string => `${ofFields}${key}`;

/** What the placeholders stand for in one text. */
export interface Facts extends Readonly<Record<Placeholder, string>> {
  /** The values of the custom fields that can be named, by their keys. One that is not filled in is an empty text. */
  readonly fields: Readonly<Record<string, string>>;
}

/**
 * Code in a text with marks, or else a word in double braces. Code begins with all the marks that stand together, as in
 * Markdown. If fewer of them could begin it as well, a long row of them would be gone through again for each.
 */
const sought = /((?<!`)`+(?!`)|(?<!~)~{3,}(?!~))[^]*?\1|\{\{\s*([\w.]+)\s*\}\}/g;

/** The words in double braces that are not within code. */
const namesIn = (text: string): ReadonlyArray<string> =>
  Array.flatMap(Array.fromIterable(String.matchAll(text, sought)), ([, , name]) => (name === undefined ? [] : [name]));

/** The key of the field that a word in double braces names, if it names one. */
const fieldOf = (name: string): Option.Option<string> =>
  String.startsWith(ofFields)(name) ? Option.some(String.slice(name, ofFields.length)) : Option.none();

/** A piece of a text in which something was put in, and whether it is what was put in. */
export const FilledPart = Schema.Struct({ text: Schema.String, isFact: Schema.Boolean });
export type FilledPart = typeof FilledPart.Type;

/** What a word in double braces stands for, if wsctl knows it. */
const factOf = (name: string, facts: Facts): Option.Option<string> =>
  isPlaceholder(name)
    ? Option.some(facts[name])
    : Option.flatMap(fieldOf(name), (key) => Option.fromUndefinedOr(facts.fields[key]));

/**
 * The pieces of a text once it is known what its words in double braces stand for. What is put in stands apart, so that
 * whoever is about to send the text sees what to look at, also where there was nothing to put in.
 *
 * **Example** (A canned reply)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import { partsOf } from "#domain/Placeholders";
 *
 * const facts = {
 *   name: "Lena",
 *   ticket: "FJF5U9KX",
 *   subject: "Mail",
 *   department: "Support",
 *   product: "",
 *   domain: "",
 *   staff: "Ada",
 *   company: "Aoi Hosting",
 *   fields: {},
 * };
 *
 * deepStrictEqual(partsOf("Hello {{name}}, how is `{{name}}`?{{domain}}", facts), [
 *   { text: "Hello ", isFact: false },
 *   { text: "Lena", isFact: true },
 *   { text: ", how is `{{name}}`?", isFact: false },
 *   { text: "", isFact: true },
 * ]);
 * ```
 */
export const partsOf = (text: string, facts: Facts): ReadonlyArray<FilledPart> => {
  const known = pipe(
    Array.fromIterable(String.matchAll(text, sought)),
    Array.map(({ 0: all, 2: name, index = 0 }) => ({
      start: index,
      end: index + all.length,
      fact: name === undefined ? Option.none() : factOf(name, facts),
    })),
    Array.flatMap(({ end, fact, start }) => (Option.isSome(fact) ? [{ start, end, fact: fact.value }] : [])),
  );
  const starts = [0, ...Array.map(known, ({ end }) => end)];
  return Array.filter(
    Array.flatMap(starts, (start, index) => {
      const next = known[index];
      return [
        { text: String.slice(start, next?.start)(text), isFact: false },
        ...(next === undefined ? [] : [{ text: escaped(next.fact), isFact: true }]),
      ];
    }),
    ({ isFact, text: piece }) => isFact || piece !== "",
  );
};

/**
 * Puts what they stand for in the place of the words that wsctl knows. Others
 * stay, and so does everything in code, which may be about such words itself.
 * Nothing that is put in means anything as Markdown.
 *
 * **Example** (A canned reply)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import { filled } from "#domain/Placeholders";
 *
 * const facts = {
 *   name: "Lena",
 *   ticket: "FJF5U9KX",
 *   subject: "Mail",
 *   department: "Support",
 *   product: "",
 *   domain: "",
 *   staff: "Ada",
 *   company: "Aoi *Hosting*",
 *   fields: { server_name: "web1", port: "" },
 * };
 *
 * deepStrictEqual(
 *   filled("Hello {{name}}, write `{{name}}`. {{fields.server_name}}{{fields.port}} {{company}}", facts),
 *   "Hello Lena, write `{{name}}`. web1 Aoi \\*Hosting\\*",
 * );
 * ```
 */
export const filled = (text: string, facts: Facts): string =>
  Array.join(
    Array.map(partsOf(text, facts), (part) => part.text),
    "",
  );

/**
 * The first word in double braces that would not be put in: neither one that
 * wsctl knows, nor a field with one of these keys.
 *
 * **Example** (A field that is not there)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 * import { Option } from "effect";
 *
 * import { unknownIn } from "#domain/Placeholders";
 *
 * const text = "Hello {{name}}, your server {{fields.server_name}} is ready at {{fields.address}}.";
 *
 * deepStrictEqual(unknownIn(text, ["server_name"]), Option.some("fields.address"));
 * deepStrictEqual(unknownIn("Write `{{anything}}`.", []), Option.none());
 * ```
 */
export const unknownIn = (text: string, keys: ReadonlyArray<string>): Option.Option<string> =>
  Array.findFirst(
    namesIn(text),
    (name) => !isPlaceholder(name) && !Option.exists(fieldOf(name), (key) => Array.contains(keys, key)),
  );
