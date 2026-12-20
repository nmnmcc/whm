/** Words in double braces that stand for something in what staff write to whoever asked. */
import { Schema } from "effect";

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

/** Code in a text with marks, or else a word in double braces. */
const sought = /(`+|~{3,})[^]*?\1|\{\{\s*(\w+)\s*\}\}/g;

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
 * };
 *
 * deepStrictEqual(
 *   filled("Hello {{name}}, write `{{name}}`. {{company}}", facts),
 *   "Hello Lena, write `{{name}}`. Aoi \\*Hosting\\*",
 * );
 * ```
 */
export const filled = (text: string, facts: Readonly<Record<Placeholder, string>>): string =>
  // oxlint-disable-next-line effecttsgo/prefer-effect-string -- Effect's own does not ask a function.
  text.replaceAll(sought, (all, _code: string | undefined, name: string | undefined) =>
    isPlaceholder(name) ? escaped(facts[name]) : all,
  );
