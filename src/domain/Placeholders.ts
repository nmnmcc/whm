/** Words in double braces that stand for something in what staff write to whoever asked. */
import { Array, Option, Schema, String } from "effect";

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

/** Code in a text with marks, or else a word in double braces. */
const sought = /(`+|~{3,})[^]*?\1|\{\{\s*([\w.]+)\s*\}\}/g;

/** The words in double braces that are not within code. */
const namesIn = (text: string): ReadonlyArray<string> =>
  Array.flatMap(Array.fromIterable(String.matchAll(text, sought)), ([, , name]) => (name === undefined ? [] : [name]));

/** The key of the field that a word in double braces names, if it names one. */
const fieldOf = (name: string): Option.Option<string> =>
  String.startsWith(ofFields)(name) ? Option.some(String.slice(name, ofFields.length)) : Option.none();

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
  // oxlint-disable-next-line effecttsgo/prefer-effect-string -- Effect's own does not ask a function.
  text.replaceAll(sought, (all, _code: string | undefined, name: string | undefined) => {
    if (name === undefined) return all;
    if (isPlaceholder(name)) return escaped(facts[name]);
    return Option.match(fieldOf(name), {
      onNone: () => all,
      onSome: (key) => {
        const value = facts.fields[key];
        return value === undefined ? all : escaped(value);
      },
    });
  });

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
