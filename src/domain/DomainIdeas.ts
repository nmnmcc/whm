/** What somebody writes to find a domain, and the names that can be made of it. */
import { Array, Option, Order, pipe, Schema, SchemaTransformation, String, Struct } from "effect";

import { expects } from "./Problem.ts";
import { Extension, HostName, toLetters } from "./Text.ts";
import { normalized } from "./Unicode.ts";

/** Words of a language that go well before or after a name. */
export interface Ideas {
  readonly before: ReadonlyArray<string>;
  readonly after: ReadonlyArray<string>;
}

/** The host in the address of a page. */
const hostIn = (text: string): string =>
  pipe(
    text,
    String.replace(/^https?:\/\//, ""),
    // Only what has a dot before it is an address, and not two words with a slash between them.
    String.replace(/^([^\s/?#]+\.[^\s/?#]+)[/?#].*$/, "$1"),
    String.replace(/^www\./, ""),
  );

/** The words of a text, of nothing but letters, digits and hyphens within them. */
const wordsIn = (text: string): ReadonlyArray<string> =>
  pipe(
    text,
    String.replaceAll(/['’]/g, ""),
    String.split(/[^\p{L}\p{M}\p{N}-]+/u),
    Array.map(String.replaceAll(/^[\p{M}-]+|-+$/gu, "")),
    Array.filter(String.isNonEmpty),
    Array.map((word) => Option.getOrElse(toLetters(word), () => word)),
  );

/** A wish as it is handed on: its words with a space between them, and the extension if there is one. */
const plainly = (text: string): string => {
  const host = pipe(normalized("NFKC")(text), String.trim, String.toLowerCase, String.replaceAll("。", "."), hostIn);
  const ending = Option.match(String.match(/(\.[\p{L}\p{M}\p{N}-]+)+$/u)(host), {
    onNone: () => "",
    onSome: ([found]) => found,
  });
  return `${Array.join(wordsIn(String.slice(0, host.length - ending.length)(host)), " ")}${ending}`;
};

const Wish = Schema.Struct({ words: Schema.NonEmptyArray(Schema.String), extension: Schema.NullOr(Extension) });
type Wish = typeof Wish.Type;

/** Words are written together, unless there is a hyphen among them already. */
const jointOf = ({ words }: Wish): string => (Array.some(words, String.includes("-")) ? "-" : "");

/** What stands before the extension in the name that is wanted most. */
export const labelOf = (wanted: Wish): string => Array.join(wanted.words, jointOf(wanted));

const named = (label: string, extension: Extension): Option.Option<HostName> =>
  Schema.decodeOption(HostName)(`${label}${extension}`);

/** What is wanted most with an extension. Not every name can have every one, as both together can be too long. */
export const nameWith = (wanted: Wish, extension: Extension): Option.Option<HostName> =>
  named(labelOf(wanted), extension);

/** The name that somebody wrote with its extension, if they did. */
export const wholeName = (wanted: Wish): Option.Option<HostName> =>
  Option.flatMap(Option.fromNullOr(wanted.extension), (extension) => nameWith(wanted, extension));

/** The most characters that the domain name system has before a dot. */
const mostCharacters = 63;

/**
 * What somebody would like to have: a name, or words that say what it is for.
 * It can come with an extension, or be the address of a page.
 *
 * **Example** (What is meant by it)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import { Schema } from "effect";
 *
 * import { WantedDomain } from "#domain/DomainIdeas";
 *
 * const read = Schema.decodeUnknownSync(WantedDomain);
 *
 * deepStrictEqual(read("https://www.example.com/shop"), { words: ["example"], extension: ".com" });
 * deepStrictEqual(read("Tokyo Ramen Shop"), { words: ["tokyo", "ramen", "shop"], extension: null });
 * ```
 */
export const WantedDomain = Schema.String.check(Schema.isMaxLength(500))
  .pipe(
    Schema.decode(SchemaTransformation.transform<string, string>({ decode: plainly, encode: (text) => text })),
    Schema.check(Schema.isPattern(/^[^.]/, expects("host"))),
    Schema.decodeTo(
      Wish,
      SchemaTransformation.transform<typeof Wish.Encoded, string>({
        decode: (text) => {
          const dot = Option.getOrElse(String.indexOf(".")(text), () => text.length);
          return {
            words: String.split(String.slice(0, dot)(text), " "),
            extension: dot === text.length ? null : String.slice(dot)(text),
          };
        },
        encode: ({ extension, words }) => `${Array.join(words, " ")}${extension ?? ""}`,
      }),
    ),
  )
  .check(
    Schema.makeFilter((wanted) => labelOf(wanted).length <= mostCharacters, {
      expected: `at most ${mostCharacters} characters`,
      problem: { _tag: "TooLong", most: mostCharacters },
    }),
    // Not all letters can stand beside each other in a name, such as those of scripts that run in different directions.
    Schema.makeFilter(
      (wanted) => Option.isSome(nameWith(wanted, wanted.extension ?? Extension.make(".com"))),
      expects("host"),
    ),
  );
export type WantedDomain = Wish;

/** A word in the letters a to z, as people write it who do without all others. Not every script can be written so. */
const inAscii = (word: string): Option.Option<string> =>
  pipe(
    word,
    String.replaceAll(/[äæ]/g, "ae"),
    String.replaceAll(/[öœø]/g, "oe"),
    String.replaceAll("ü", "ue"),
    String.replaceAll("ß", "ss"),
    normalized("NFD"),
    String.replaceAll(/\p{M}/gu, ""),
    Option.liftPredicate((plain) => /^\p{ASCII}*$/u.test(plain)),
  );

/** The same wish in the letters a to z, if it has others and can be written without them. */
export const inPlainLetters = (wanted: Wish): Option.Option<Wish> =>
  pipe(
    Option.all(Array.map(wanted.words, inAscii)),
    Option.filter((words) => Array.isReadonlyArrayNonEmpty(words)),
    Option.map((words) => ({ ...wanted, words })),
    Option.filter((plain) => labelOf(plain) !== labelOf(wanted)),
  );

/** One of each list after the other, until all have come to their end. */
export const inTurns = <A>(lists: ReadonlyArray<ReadonlyArray<A>>): ReadonlyArray<A> =>
  Array.flatten(
    Array.makeBy(Math.max(0, ...Array.map(lists, Array.length)), (index) =>
      Array.getSomes(Array.map(lists, Array.get(index))),
    ),
  );

/** The words written in other ways, some of them, and all of them with one more. The best come first. */
const variantsOf = (wanted: Wish, { after, before }: Ideas): ReadonlyArray<string> => {
  const label = labelOf(wanted);
  const joint = jointOf(wanted);
  const parts = Array.filter(Array.flatMap(wanted.words, String.split("-")), String.isNonEmpty);
  const written = [
    label,
    Array.join(parts, joint === "" ? "-" : ""),
    // Fewer than two words say too little of what was meant.
    ...(parts.length > 2
      ? Array.reverse(Array.map(parts, (_, index) => Array.join(Array.remove(parts, index), joint)))
      : []),
  ];
  const extended = Option.match(inAscii(label), {
    // In another script, no word of these could be added.
    onNone: () => [],
    // No name has the same word twice.
    onSome: (plain) =>
      inTurns([
        Array.map(
          Array.filter(after, (word) => !String.endsWith(word)(plain)),
          (word) => `${plain}${joint}${word}`,
        ),
        Array.map(
          Array.filter(before, (word) => !String.startsWith(word)(plain)),
          (word) => `${word}${joint}${plain}`,
        ),
      ]),
  });
  return pipe(
    written,
    Array.flatMap((one) => [one, ...Option.toArray(inAscii(one))]),
    Array.appendAll(extended),
    Array.dedupe,
    Array.filter((one) => one !== label),
  );
};

/**
 * Names that come near to a wish below some extensions, without the one that
 * is wanted most. The first ones differ in their words as well as in their
 * extensions.
 *
 * **Example** (What there could be instead of a name)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import { namesNear } from "#domain/DomainIdeas";
 * import { Extension } from "#domain/Text";
 *
 * const extensions = [Extension.make(".com"), Extension.make(".org")];
 * const ideas = { before: ["my"], after: ["online"] };
 *
 * deepStrictEqual(namesNear({ words: ["cafe"], extension: null }, extensions, ideas), [
 *   "cafeonline.com",
 *   "cafeonline.org",
 *   "mycafe.com",
 *   "mycafe.org",
 * ]);
 * ```
 */
export const namesNear = (wanted: Wish, extensions: ReadonlyArray<Extension>, ideas: Ideas): ReadonlyArray<HostName> =>
  pipe(
    variantsOf(wanted, ideas),
    Array.flatMap((variant, index) =>
      Array.map(extensions, (extension, further) => ({ name: named(variant, extension), distance: index + further })),
    ),
    Array.sortBy(Order.mapInput(Order.Number, Struct.get("distance"))),
    Array.map(Struct.get("name")),
    Array.getSomes,
  );
