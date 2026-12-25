/** Reads the files that banks give, whichever way they are written. */
import { Array, Effect, Option, pipe, Record, String } from "effect";

import type { StatementFormat } from "#domain/BankEntries";
import { Refused } from "#domain/Errors";

import * as Camt from "./Camt.ts";
import * as Mt940 from "./Mt940.ts";
import * as Sheet from "./Sheet.ts";
import { joined, type Statement } from "./Statement.ts";

interface Statements {
  readonly format: Exclude<StatementFormat, "CSV">;
  readonly statements: ReadonlyArray<Statement>;
}

/** Most files say all of themselves. A table has to be explained. */
export type BankFile =
  | ({ readonly _tag: "Statements" } & Statements)
  | { readonly _tag: "Sheet"; readonly sheet: Sheet.Sheet };

/** How older programs of banks write, by their country. In all others they write as in Western Europe. */
const encodings: Readonly<Record<string, ReadonlyArray<string>>> = {
  shift_jis: ["JP"],
  gb18030: ["CN"],
  big5: ["TW", "HK", "MO"],
  "euc-kr": ["KR"],
  "windows-874": ["TH"],
  "windows-1250": ["PL", "CZ", "SK", "HU", "SI", "HR", "BA", "ME", "RO", "AL"],
  "windows-1251": ["RU", "UA", "BY", "BG", "RS", "MK", "KZ", "KG", "MD"],
  "windows-1253": ["GR", "CY"],
  "windows-1254": ["TR"],
  "windows-1255": ["IL"],
  "windows-1256": ["EG", "SA", "AE", "JO", "LB", "KW", "QA", "BH", "OM", "MA", "TN", "DZ", "IQ"],
  "windows-1257": ["LT", "LV", "EE"],
  "windows-1258": ["VN"],
};
const encodingIn = (country: string | null): string =>
  pipe(
    Record.toEntries(encodings),
    Array.findFirst(([, countries]) => country !== null && Array.contains(countries, country)),
    Option.match({ onNone: () => "windows-1252", onSome: ([encoding]) => encoding }),
  );

const utf8 = new TextDecoder("utf-8", { fatal: true });
const textOf = (bytes: Uint8Array, country: string | null): string => {
  // Spreadsheets begin a text of two bytes for each sign like this.
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  return pipe(
    Option.liftThrowable(() => utf8.decode(bytes))(),
    Option.getOrElse(() => new TextDecoder(encodingIn(country)).decode(bytes)),
  );
};

/** What a file says, one statement for each account that is in it. The bank is taken to be in the country of the operator. */
export const read = Effect.fn("BankFiles.read")(function* (bytes: Uint8Array, country: string | null) {
  const text = textOf(bytes, country);
  const found: Option.Option<Statements> = String.startsWith("<")(String.trimStart(text))
    ? yield* Camt.read(text)
    : Option.map(Mt940.read(text), (statements) => ({ format: "MT940" as const, statements }));
  if (Option.isSome(found)) {
    const { format, statements } = found.value;
    return { _tag: "Statements", format, statements: joined(statements) } satisfies BankFile;
  }
  const sheet = yield* Sheet.open(text);
  if (Option.isNone(sheet)) return yield* new Refused({ rule: "statement_unreadable" });
  return { _tag: "Sheet", sheet: sheet.value } satisfies BankFile;
});
