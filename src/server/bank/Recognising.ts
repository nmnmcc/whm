/**
 * Finds out for what money is and whose it is, from what a bank tells of it. People write numbers in their own way, and
 * banks write names in theirs: without marks above the letters, in capitals, the last name first.
 */
import { Array, Order, pipe, String } from "effect";

import { normalized } from "#domain/Unicode";

/** Letters that are no other letter with a mark. */
const letters: Readonly<Record<string, string>> = { ß: "ss", æ: "ae", ø: "o", ł: "l", đ: "d", ı: "i", œ: "oe" };
const umlauts: Readonly<Record<string, string>> = { ä: "ae", ö: "oe", ü: "ue" };

const replaced =
  (by: Readonly<Record<string, string>>) =>
  (text: string): string =>
    Array.join(
      Array.map(Array.fromIterable(text), (sign) => by[sign] ?? sign),
      "",
    );

const plain = (text: string): string =>
  pipe(
    text,
    String.toLowerCase,
    replaced(letters),
    normalized("NFKD"),
    String.replaceAll(/\p{M}/gu, ""),
    String.split(/[^\p{L}\p{N}]+/u),
    Array.filter(String.isNonEmpty),
    (words) => Array.sort(words, Order.String),
    Array.join(" "),
  );

/** A name as it can be compared, in every way in which a bank may write it. */
const waysToWrite = (name: string): ReadonlyArray<string> =>
  Array.filter(
    Array.dedupe([plain(name), plain(replaced(umlauts)(String.toLowerCase(normalized("NFC")(name))))]),
    String.isNonEmpty,
  );

/** Whether a bank means somebody with one of some names. */
export const isCalled = (party: string, names: ReadonlyArray<string>): boolean =>
  Array.isReadonlyArrayNonEmpty(Array.intersection(waysToWrite(party), Array.flatMap(names, waysToWrite)));

/** By what somebody is known who has paid before: the number of their account, or their name if the bank tells only that. */
export const markOf = ({ party, partyAccount }: { readonly party: string; readonly partyAccount: string }): string =>
  partyAccount === "" ? plain(party) : partyAccount;

/** A text without anything but its letters and digits. */
export const squeezed = (text: string): string =>
  pipe(text, String.toLowerCase, String.replaceAll(/[^\p{L}\p{N}]+/gu, ""));

const digit = /\p{N}/u;

/**
 * Whether a text has the number of an invoice, however people and banks separate its parts: `INV-2036` is in `inv 2036` and
 * in `RE.INV20 36`, and is not in `INV-20361`.
 */
export const names = (text: string, number: string): boolean => {
  const signs = Array.fromIterable(squeezed(number));
  const [first = "", last = ""] = [signs[0], signs.at(-1)];
  // Whoever writes a word before a number of digits may leave out the blank between them.
  const before = digit.test(first) ? "(?<!\\p{N})" : "(?<!\\p{L})";
  const after = digit.test(last) ? "(?!\\p{N})" : "(?!\\p{L})";
  return (
    Array.isReadonlyArrayNonEmpty(signs) &&
    new RegExp(`${before}${Array.join(signs, "[^\\p{L}\\p{N}]*")}${after}`, "u").test(String.toLowerCase(text))
  );
};
