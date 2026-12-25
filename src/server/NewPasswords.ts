/** Judges the passwords that people choose, and keeps those that they had. */
import { and, desc, notInArray } from "drizzle-orm";
import { Array, Effect, Option, Predicate, Redacted } from "effect";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import * as Logins from "./Logins.ts";
import { inquiry, Office, office } from "./Operation.ts";
import { Leaks } from "./security/Leaks.ts";
import { Passwords } from "./security/Passwords.ts";

/** The hashes of the password that someone has and of those that count before it. */
const hashesOf = Effect.fnUntraced(function* (login: Logins.Login) {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const former = yield* read
    .select({ passwordHash: tables.formerPasswords.passwordHash })
    .from(tables.formerPasswords)
    .where(Logins.isOf(tables.formerPasswords, login.person))
    .orderBy(desc(tables.formerPasswords.replacedAt))
    .limit(settings.passwordHistory);
  return Array.filter(
    [login.passwordHash, ...Array.map(former, ({ passwordHash }) => passwordHash)],
    Predicate.isNotNull,
  );
});

/** Refuses a password that is easily guessed. */
export const judge = Effect.fn("NewPasswords.judge")(function* (password: Redacted.Redacted) {
  const leaks = yield* Leaks;
  const { settings } = yield* office;
  if (Redacted.value(password).length < settings.passwordLength) return yield* refuse("password_short");
  const isLeaked = (yield* leaks.isKnown(password)) || (settings.askForLeaks && (yield* leaks.isReported(password)));
  return isLeaked ? yield* refuse("password_leaked") : undefined;
});

/**
 * Hashes a password that someone wants to have from now on, unless it is one that
 * is easily guessed or that they had.
 */
export const hash = Effect.fn("NewPasswords.hash")(function* (
  password: Redacted.Redacted,
  before: Option.Option<Logins.Login>,
) {
  const passwords = yield* Passwords;
  yield* judge(password);
  const hashes = yield* Option.match(before, {
    onNone: () => Effect.succeed([]),
    onSome: (login) => inquiry(hashesOf(login)),
  });
  const same = yield* Effect.findFirst(hashes, (former) => passwords.verify(password, Option.some(former)));
  if (Option.isSome(same)) return yield* refuse("password_used");
  return yield* passwords.hash(password);
});

/** Gives someone a new password, or none, and keeps the hash of the one before. */
export const replace = Effect.fn("NewPasswords.replace")(function* (login: Logins.Held, passwordHash: string | null) {
  const writer = yield* Writer;
  const { now, settings } = yield* Office;
  const { person } = login;
  yield* Logins.change(login, passwordHash === null ? Logins.withoutPassword : { passwordHash, passwordSince: now });
  if (Predicate.isNotNull(login.passwordHash)) {
    yield* writer
      .insert(tables.formerPasswords)
      .values({ ...Logins.subjectOf(person), passwordHash: login.passwordHash });
  }
  const isTheirs = Logins.isOf(tables.formerPasswords, person);
  const kept = writer
    .select({ id: tables.formerPasswords.id })
    .from(tables.formerPasswords)
    .where(isTheirs)
    .orderBy(desc(tables.formerPasswords.replacedAt))
    .limit(settings.passwordHistory);
  yield* writer.delete(tables.formerPasswords).where(and(isTheirs, notInArray(tables.formerPasswords.id, kept)));
});
