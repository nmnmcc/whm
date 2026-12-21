/**
 * What is known of everyone who signs in, and how it is changed. Administrators
 * and those who sign in on the side of customers have an address, a password
 * and, if they want, more to show than that, and everything that builds on
 * this treats them alike.
 *
 * Hashing a password takes long on purpose, so that it is never done inside
 * of a transaction. A change that depends on a password is made only if the
 * hash is still the one that was checked.
 */
import { and, eq, isNull, lt } from "drizzle-orm";
import { Array, DateTime, type Duration, Effect, Option, Predicate, Redacted } from "effect";

import type { Realm } from "#domain/Access";
import { NotFound } from "#domain/Errors";
import type { AdminId, UserId } from "#domain/Ids";
import { Person } from "#domain/Person";
import type { Email } from "#domain/Text";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import { inquiry, Office } from "./Operation.ts";
import { Passwords } from "./security/Passwords.ts";
import * as Tokens from "./security/Tokens.ts";

const { admins, tokens, users } = tables;

/** What is known of someone who signs in. */
export interface Login {
  readonly person: Person;
  readonly name: string;
  readonly email: Email;
  readonly passwordHash: string | null;
  readonly totpSecret: Uint8Array | null;
  /** The names that their devices know their passkeys by. */
  readonly passkeys: ReadonlyArray<Uint8Array>;
  readonly verifiedAt: DateTime.Utc | null;
  /** Whether they may sign in at all. */
  readonly isOpen: boolean;
}

/** Whether someone has to show more than the password to sign in. */
export const isTwoStep = ({
  passkeys,
  totpSecret,
}: Pick<Login, "totpSecret"> & { readonly passkeys: ReadonlyArray<unknown> }) =>
  Predicate.isNotNull(totpSecret) || Array.isReadonlyArrayNonEmpty(passkeys);

const columns = { id: true, name: true, email: true, passwordHash: true, totpSecret: true } as const;
const devices = { passkeys: { columns: { credential: true } } } as const;

type Key<Id> = { readonly email: Email } | { readonly id: Id };

const credentialsOf = (passkeys: ReadonlyArray<{ readonly credential: Uint8Array }>) =>
  Array.map(passkeys, ({ credential }) => credential);

export const adminBy = Effect.fnUntraced(function* (where: Key<AdminId>) {
  const { read } = yield* Database;
  const found = yield* read.query.admins.findFirst({ where, columns: { ...columns, disabled: true }, with: devices });
  return Option.map(Option.fromUndefinedOr(found), ({ id, disabled, passkeys, ...rest }): Login => ({
    ...rest,
    person: { _tag: "Admin", id },
    passkeys: credentialsOf(passkeys),
    verifiedAt: null,
    isOpen: !disabled,
  }));
});

export const userBy = Effect.fnUntraced(function* (where: Key<UserId>) {
  const { read } = yield* Database;
  const found = yield* read.query.users.findFirst({ where, columns: { ...columns, verifiedAt: true }, with: devices });
  return Option.map(Option.fromUndefinedOr(found), ({ id, passkeys, ...rest }): Login => ({
    ...rest,
    person: { _tag: "User", id },
    passkeys: credentialsOf(passkeys),
    isOpen: true,
  }));
});

/** Whoever signs in with an address. No two of one realm share one. */
export const byEmail = (realm: Realm, email: Email) => (realm === "staff" ? adminBy({ email }) : userBy({ email }));

export const byPerson = (person: Person) =>
  Effect.flatMap(
    Person.match(person, { Admin: ({ id }) => adminBy({ id }), User: ({ id }) => userBy({ id }) }),
    Option.match({ onNone: () => new NotFound(), onSome: Effect.succeed }),
  );

export const realmOf = ({ _tag }: Person): Realm => (_tag === "Admin" ? "staff" : "customer");

interface Change {
  readonly passwordHash?: string | undefined;
  readonly totpSecret?: Uint8Array | null | undefined;
}

/** Changes how someone signs in, unless their password has changed since it was checked. Answers whether it did. */
export const change = Effect.fnUntraced(function* ({ passwordHash, person }: Login, values: Change) {
  const writer = yield* Writer;
  const isSame = (column: typeof admins.passwordHash | typeof users.passwordHash) =>
    Predicate.isNull(passwordHash) ? isNull(column) : eq(column, passwordHash);
  const changed = yield* Person.match(person, {
    Admin: ({ id }) =>
      Effect.map(
        writer
          .update(admins)
          .set(values)
          .where(and(eq(admins.id, id), isSame(admins.passwordHash)))
          .returning({ id: admins.id }),
        Array.length,
      ),
    User: ({ id }) =>
      Effect.map(
        writer
          .update(users)
          .set(values)
          .where(and(eq(users.id, id), isSame(users.passwordHash)))
          .returning({ id: users.id }),
        Array.length,
      ),
  });
  return changed > 0;
});

/** The columns with which a record says whose it is. */
export const subjectOf = Person.match({
  Admin: ({ id }): { readonly adminId?: AdminId; readonly userId?: UserId } => ({ adminId: id }),
  User: ({ id }): { readonly adminId?: AdminId; readonly userId?: UserId } => ({ userId: id }),
});

type Owned = typeof tables.formerPasswords | typeof tables.passkeys | typeof tables.recoveryCodes | typeof tokens;

/** Those records of a table that are someone's. */
export const isOf = (table: Owned, person: Person) =>
  Person.match(person, {
    Admin: ({ id }) => eq(table.adminId, id),
    User: ({ id }) => eq(table.userId, id),
  });

const guesses: Limits.Limit = { limit: 10, window: "15 minutes" };

/** Has someone who is signed in show that they are not just passing by an unattended screen. */
export const confirm = Effect.fn("Logins.confirm")(function* (person: Person, password: Redacted.Redacted) {
  const passwords = yield* Passwords;
  yield* Limits.allow(["password", person.id], guesses);
  const login = yield* inquiry(byPerson(person));
  if (yield* passwords.verify(password, Option.fromNullOr(login.passwordHash))) return login;
  return yield* refuse("password_wrong");
});

/**
 * Takes out of use what someone has shown once, so that nobody who saw it can
 * show it again. It has to be remembered for longer than it is valid. Answers
 * whether this is the first time.
 */
export const burn = Effect.fnUntraced(function* (
  person: Person,
  purpose: "passkey" | "totp",
  shown: string,
  longer: Duration.Duration,
) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const expiresAt = DateTime.addDuration(now, longer);
  const burned = yield* writer
    .insert(tokens)
    .values({
      ...subjectOf(person),
      digest: yield* Tokens.digestOf(Redacted.make(`${person.id} ${shown}`)),
      purpose,
      expiresAt,
    })
    .onConflictDoUpdate({ target: tokens.digest, set: { expiresAt }, setWhere: lt(tokens.expiresAt, now) })
    .returning();
  return Array.isReadonlyArrayNonEmpty(burned);
});
