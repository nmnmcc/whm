/** Reads the files that banks give, whichever way they are written. */
import { Effect, Option, pipe, String } from "effect";

import type { StatementFormat } from "#domain/BankEntries";
import { Refused } from "#domain/Errors";

import * as Camt from "./Camt.ts";
import * as Mt940 from "./Mt940.ts";
import { joined, type Statement } from "./Statement.ts";

interface BankFile {
  readonly format: StatementFormat;
  readonly statements: ReadonlyArray<Statement>;
}

const utf8 = new TextDecoder("utf-8", { fatal: true });
/** What older programs of banks write in Western Europe. Every byte is some sign there. */
const western = new TextDecoder("windows-1252");
const textOf = (bytes: Uint8Array): string =>
  pipe(
    Option.liftThrowable(() => utf8.decode(bytes))(),
    Option.getOrElse(() => western.decode(bytes)),
  );

/** What a file says, one statement for each account that is in it. */
export const read = Effect.fn("BankFiles.read")(function* (bytes: Uint8Array) {
  const text = textOf(bytes);
  const found: Option.Option<BankFile> = String.startsWith("<")(String.trimStart(text))
    ? yield* Camt.read(text)
    : Option.map(Mt940.read(text), (statements) => ({ format: "MT940" as const, statements }));
  if (Option.isNone(found)) return yield* new Refused({ rule: "statement_unreadable" });
  const { format, statements } = found.value;
  return { format, statements: joined(statements) };
});
