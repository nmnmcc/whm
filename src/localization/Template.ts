/**
 * Puts the templates of mails together, in the form of Mustache: `{{name}}`
 * stands for a fact, and what is between `{{#name}}` and `{{/name}}` is only
 * said if there is that fact.
 */
import { Array } from "effect";

import type { Variable } from "#domain/Templates";

export const paragraphs = (...texts: ReadonlyArray<string>): string => Array.join(texts, "\n\n");

/** A letter to a customer: paragraphs between the greeting and the signature. */
export const letter = (...texts: ReadonlyArray<string>): string =>
  paragraphs("{{greeting}}", ...texts, "{{signature}}");

/** Says something only if there is a fact for it. */
export const given = (variable: Variable, text: string): string => `{{#${variable}}}\n${text}\n{{/${variable}}}`;

/** A list of facts with a line for each of them that there is. */
export const details = (...entries: ReadonlyArray<readonly [label: string, variable: Variable]>): string =>
  Array.join(
    Array.map(entries, ([label, variable]) => given(variable, `${label}{{${variable}}}`)),
    "\n",
  );
