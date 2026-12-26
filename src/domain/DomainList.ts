/** Domains by the list, as somebody brings them along from a table or a text. */
import { Array, Option, pipe, Result, Schema, String } from "effect";

import { nameWith, WantedDomain, wholeName } from "./DomainIdeas.ts";
import { type Extension, HostName } from "./Text.ts";

/** How many names are looked up at once. */
export const mostListed = 200;

export const ListedNames = Schema.Array(HostName).check(
  Schema.isMinLength(1),
  Schema.isMaxLength(mostListed),
  Schema.isUnique(),
);

/** What stands in a list, one in each line. In tables there are commas, semicolons or tabs between them. */
export const entriesIn = (text: string): ReadonlyArray<string> =>
  pipe(text, String.split(/[\n,;\t]+/), Array.map(String.trim), Array.filter(String.isNonEmpty));

/** The name that is meant. Without an extension of its own it gets another one. */
const nameOf = (entry: string, ending: Extension): Option.Option<HostName> =>
  Option.flatMap(Schema.decodeOption(WantedDomain)(entry), (wanted) =>
    Option.orElse(wholeName(wanted), () => nameWith(wanted, ending)),
  );

/**
 * The names of a list, each of them once, and what in it cannot be one.
 *
 * **Example** (A list from a letter)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import { namesIn } from "#domain/DomainList";
 * import { Extension } from "#domain/Text";
 *
 * deepStrictEqual(namesIn("ada\nada.org\n\nAda.com\n!?", Extension.make(".com")), {
 *   names: ["ada.com", "ada.org"],
 *   others: ["!?"],
 * });
 * ```
 */
export const namesIn = (
  text: string,
  ending: Extension,
): { readonly names: ReadonlyArray<HostName>; readonly others: ReadonlyArray<string> } => {
  const [names, others] = Array.partition(entriesIn(text), (entry) =>
    Option.match(nameOf(entry, ending), {
      onNone: () => Result.fail(entry),
      onSome: (name) => Result.succeed(name),
    }),
  );
  return { names: Array.dedupe(names), others };
};

/** The same list once some names are not wanted any more. */
export const withoutNames = (text: string, ending: Extension, gone: ReadonlyArray<HostName>): string =>
  pipe(
    entriesIn(text),
    Array.filter((entry) => !Option.exists(nameOf(entry, ending), (name) => Array.contains(gone, name))),
    Array.join("\n"),
  );
