/**
 * What is known of everyone who signs in, and how it is changed. Administrators
 * and those who sign in on the side of customers have an address, a password
 * and, if they want, more to show than that, and everything that builds on
 * this treats them alike.
 *
 * Hashing a password takes long on purpose, so that it is never done inside
 * of a transaction. What depends on a password is done only if the hash is
 * still the one that was checked, once the login is held.
 */
import { eq, lt } from "drizzle-orm";
import { Array, Brand, Context, DateTime, type Duration, Effect, Option, Predicate, Redacted } from "effect";

import type { Realm } from "#domain/Access";
import { NotFound, Refused } from "#domain/Errors";
import type { AdminId, UserId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import { Person } from "#domain/Person";
import type { Email } from "#domain/Text";
import type { SignInNotice, SignInWay } from "#domain/Vocabulary";

import { Actor } from "./Actor.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { first, Office } from "./Operation.ts";
import * as Tokens from "./security/Tokens.ts";

const { admins, sessions, tokens, users } = tables;

/** What is known of someone who signs in. */
export interface Login {
  readonly person: Person;
  readonly name: string;
  readonly email: Email;
  readonly language: Language;
  readonly passwordHash: string | null;
  readonly passwordSince: DateTime.Utc | null;
  readonly totpSecret: Uint8Array | null;
  readonly totpSince: DateTime.Utc | null;
  /** The names that their devices know their passkeys by, and whether each is enough alone. */
  readonly passkeys: ReadonlyArray<{ readonly credential: Uint8Array; readonly isVerified: boolean }>;
  /** The accounts at other services with which they can sign in now. */
  readonly identities: ReadonlyArray<unknown>;
  /** Whether they want to get in with codes from a mail, which nobody of the staff does. */
  readonly mailCodes: boolean;
  /** What they have mails about. */
  readonly signInNotices: ReadonlyArray<SignInNotice>;
  readonly verifiedAt: DateTime.Utc | null;
  /** Since when a browser has to have been used to count as theirs. */
  readonly knownSince: DateTime.Utc | null;
  /** When their second steps are taken away, if staff have seen to that. */
  readonly secondStepsEndAt: DateTime.Utc | null;
  /** Whether they may sign in at all. */
  readonly isOpen: boolean;
}

/** Whether someone has to show more than the password to sign in. */
export const isTwoStep = ({
  passkeys,
  totpSecret,
}: Pick<Login, "totpSecret"> & { readonly passkeys: ReadonlyArray<unknown> }) =>
  Predicate.isNotNull(totpSecret) || Array.isReadonlyArrayNonEmpty(passkeys);

/** What someone has set up with which alone they get in, each as many times as they have it. */
const ownWays = ({ identities, passkeys, passwordHash }: Login): ReadonlyArray<SignInWay> => [
  ...(Predicate.isNull(passwordHash) ? [] : (["password"] as const)),
  ...Array.map(
    Array.filter(passkeys, ({ isVerified }) => isVerified),
    () => "passkey" as const,
  ),
  ...Array.map(identities, () => "service" as const),
];

/** Whether someone has set up nothing yet, so that they need a link that still works. */
export const isInvited = (login: Login): boolean => Array.isReadonlyArrayEmpty(ownWays(login));

/**
 * With what alone someone gets in. A service can go away on any day, and so can
 * what staff take from somebody. So a customer who has nothing else gets in with
 * a code from a mail, whatever they chose.
 */
export const waysIn = (login: Login): ReadonlyArray<SignInWay> => {
  const hasMails = login.person._tag === "User" && (login.mailCodes || isInvited(login));
  return hasMails ? [...ownWays(login), "mail"] : ownWays(login);
};

/** Refuses to take from someone the last thing with which they get in. */
export const requireOther = (login: Held, way: SignInWay) => {
  const ways = waysIn(login);
  return ways.length === 1 && Array.contains(ways, way)
    ? Effect.fail(new Refused({ rule: "last_way_in" }))
    : Effect.void;
};

const columns = {
  id: true,
  name: true,
  email: true,
  language: true,
  passwordHash: true,
  passwordSince: true,
  totpSecret: true,
  totpSince: true,
  signInNotices: true,
  knownSince: true,
} as const;
const devices = { passkeys: { columns: { credential: true, isVerified: true } } } as const;

/** What tells whether the address of someone is theirs. */
export const proof = {
  columns: { id: true, email: true, verifiedAt: true, passwordHash: true, lastLoginAt: true },
  with: { passkeys: { columns: { id: true } }, identities: { columns: { subject: true } } },
} as const;

interface Proof {
  readonly verifiedAt: DateTime.Utc | null;
  readonly passwordHash: string | null;
  readonly lastLoginAt: DateTime.Utc | null;
  readonly passkeys: ReadonlyArray<unknown>;
  readonly identities: ReadonlyArray<unknown>;
}

/**
 * Whether an address is that of whoever signs in with it. Anybody can order
 * with the address of somebody else, so it says nothing of who they are until
 * they have shown that they read what is sent there. Who was never here and has
 * nothing to sign in with can come in only by a link that is sent there.
 */
export const isProven = ({ identities, lastLoginAt, passkeys, passwordHash, verifiedAt }: Proof): boolean =>
  Predicate.isNotNull(verifiedAt) ||
  (Predicate.isNull(lastLoginAt) &&
    Predicate.isNull(passwordHash) &&
    Array.isReadonlyArrayEmpty(passkeys) &&
    Array.isReadonlyArrayEmpty(identities));

/**
 * Whether the address of an account is that of its owner, so that what else has
 * this address, at a panel for example, is the customer's as well. An account
 * can have any other address, which nobody has shown to be theirs.
 */
export const isReached = (email: Email | null, owner: (Proof & { readonly email: Email }) | null): boolean =>
  Predicate.isNotNull(owner) && owner.email === email && isProven(owner);

type Key<Id> = { readonly email: Email } | { readonly id: Id };

export const adminBy = Effect.fnUntraced(function* (where: Key<AdminId>) {
  const { read } = yield* Database;
  const found = yield* read.query.admins.findFirst({ where, columns: { ...columns, disabled: true }, with: devices });
  return Option.map(Option.fromUndefinedOr(found), ({ id, disabled, ...rest }): Login => ({
    ...rest,
    person: { _tag: "Admin", id },
    identities: [],
    mailCodes: false,
    verifiedAt: null,
    secondStepsEndAt: null,
    isOpen: !disabled,
  }));
});

export const userBy = Effect.fnUntraced(function* (where: Key<UserId>) {
  const { read } = yield* Database;
  const found = yield* read.query.users.findFirst({
    where,
    columns: { ...columns, mailCodes: true, verifiedAt: true, secondStepsEndAt: true },
    with: { ...devices, identities: { columns: { subject: true }, where: { provider: { enabled: true } } } },
  });
  return Option.map(Option.fromUndefinedOr(found), ({ id, ...rest }): Login => ({
    ...rest,
    person: { _tag: "User", id },
    isOpen: true,
  }));
});

/** Whether someone has mails about something that concerns how they sign in. */
export const wants = (person: Person, notice: SignInNotice) =>
  Effect.map(byPerson(person), ({ signInNotices }) => Array.contains(signInNotices, notice));

/** Whoever signs in with an address. No two of one realm share one. */
export const byEmail = (realm: Realm, email: Email) => (realm === "staff" ? adminBy({ email }) : userBy({ email }));

export const byPerson = (person: Person) =>
  Effect.flatMap(
    Person.match(person, { Admin: ({ id }) => adminBy({ id }), User: ({ id }) => userBy({ id }) }),
    Option.match({ onNone: () => new NotFound(), onSome: Effect.succeed }),
  );

/**
 * A login as it stays until the operation is over. Checking a password or a code takes a while, in which somebody may
 * change with what they sign in. So who is let in, and what is changed of it, is decided only by one that is held.
 */
export type Held = Brand.Branded<Login, "Held">;
const held = Brand.nominal<Held>();

/** Holds a login. This comes before all else that an operation changes, as two that wait for each other both fail. */
export const hold = Effect.fnUntraced(function* (person: Person) {
  const writer = yield* Writer;
  const table = person._tag === "Admin" ? admins : users;
  yield* writer.select({ id: table.id }).from(table).where(eq(table.id, person.id)).for("no key update");
  return held(yield* byPerson(person));
});

/** The same for somebody whose password was looked at before. Refuses it if they have another by now. */
export const holdSame = Effect.fnUntraced(function* (
  { passwordHash, person }: Login,
  rule: "credentials_wrong" | "password_wrong",
) {
  const login = yield* hold(person);
  return login.passwordHash === passwordHash ? login : yield* new Refused({ rule });
});

/** The token of the session with which somebody acts, if they do so with one. */
export const OwnSession = Context.Reference<Redacted.Redacted | null>("wsctl/server/Logins/OwnSession", {
  defaultValue: () => null,
});

/** Refuses who was signed out while their request was on its way. Nobody is signed out before the operation is over. */
const requireSession = Effect.gen(function* () {
  const token = yield* OwnSession;
  if (token === null) return undefined;
  const writer = yield* Writer;
  const digest = yield* Tokens.digestOf(token);
  const session = yield* first(
    writer.select({ id: sessions.id }).from(sessions).where(eq(sessions.digest, digest)).for("key share"),
  );
  return session === undefined ? yield* new Refused({ rule: "sign_in_expired" }) : undefined;
});

/** The same as `hold` for somebody who changes how they sign in themselves. */
export const holdOwn = (person: Person) => Effect.tap(hold(person), requireSession);

/**
 * Refuses what sets up another way to get in, for oneself or for others, or
 * has mails go to somebody else, as long as nobody has shown whose the address
 * is. Anybody can sign up with that of somebody else, who gets the account
 * once they show that they read the mails there. Nothing that was set up
 * before may let anybody in then, and what cannot be set up need not be found.
 */
export const requireProven = ({ person, verifiedAt }: Pick<Login, "person" | "verifiedAt">) =>
  person._tag === "User" && Predicate.isNull(verifiedAt)
    ? Effect.fail(new Refused({ rule: "email_not_verified" }))
    : Effect.void;

/** The same for somebody who sets it up now. */
export const holdProven = (person: Person) => hold(person).pipe(Effect.tap(requireProven), Effect.tap(requireSession));

/**
 * The same for whoever changes something in an account, if that is somebody
 * who signs in on the side of customers. Staff know whom they help. The
 * address is looked at first: if it was just proven by somebody else, that has
 * ended the session as well. So nobody has to wait while an account is locked.
 */
export const requireProvenActor = Effect.gen(function* () {
  const actor = yield* Actor;
  if (actor._tag !== "User") return;
  yield* requireProven(yield* byPerson({ _tag: "User", id: actor.id }));
  yield* requireSession;
});

export const realmOf = ({ _tag }: Person): Realm => (_tag === "Admin" ? "staff" : "customer");

type Change =
  | { readonly passwordHash: string }
  | { readonly passwordHash: string; readonly passwordSince: DateTime.Utc }
  | typeof withoutPassword
  | { readonly totpSecret: Uint8Array; readonly totpSince: DateTime.Utc }
  | typeof withoutTotp;

/** For who signs in without a password, or has to choose another. */
export const withoutPassword = { passwordHash: null, passwordSince: null };

/** For who is not asked for the codes of an authenticator any more. */
export const withoutTotp = { totpSecret: null, totpSince: null };

/** Changes how someone signs in. */
export const change = Effect.fnUntraced(function* ({ person }: Held, values: Change) {
  const writer = yield* Writer;
  yield* Person.match(person, {
    Admin: ({ id }) => Effect.asVoid(writer.update(admins).set(values).where(eq(admins.id, id))),
    User: ({ id }) => Effect.asVoid(writer.update(users).set(values).where(eq(users.id, id))),
  });
});

/** Notes what someone has mails about that concerns how they sign in. */
export const chooseNotices = Effect.fnUntraced(function* (person: Person, signInNotices: ReadonlyArray<SignInNotice>) {
  const writer = yield* Writer;
  yield* Person.match(person, {
    Admin: ({ id }) => Effect.asVoid(writer.update(admins).set({ signInNotices }).where(eq(admins.id, id))),
    User: ({ id }) => Effect.asVoid(writer.update(users).set({ signInNotices }).where(eq(users.id, id))),
  });
});

/** The columns with which a record says whose it is. */
export const subjectOf = Person.match({
  Admin: ({ id }): { readonly adminId?: AdminId; readonly userId?: UserId } => ({ adminId: id }),
  User: ({ id }): { readonly adminId?: AdminId; readonly userId?: UserId } => ({ userId: id }),
});

/** Whose a record with these columns is, if it is somebody's. */
export const subjectIn = ({
  adminId,
  userId,
}: {
  readonly adminId: AdminId | null;
  readonly userId: UserId | null;
}): Person | null =>
  Predicate.isNotNull(adminId)
    ? { _tag: "Admin", id: adminId }
    : Predicate.isNotNull(userId)
      ? { _tag: "User", id: userId }
      : null;

type Owned =
  | typeof tables.formerPasswords
  | typeof tables.passkeys
  | typeof tables.recoveryCodes
  | typeof tables.sessions
  | typeof tables.signIns
  | typeof tokens;

/** Those records of a table that are someone's. */
export const isOf = (table: Owned, person: Person) =>
  Person.match(person, {
    Admin: ({ id }) => eq(table.adminId, id),
    User: ({ id }) => eq(table.userId, id),
  });

/**
 * Takes out of use what someone has shown once, so that nobody who saw it can
 * show it again. It has to be remembered for longer than it is valid. Answers
 * whether this is the first time.
 */
export const burn = Effect.fnUntraced(function* (
  person: Person,
  purpose: "passkey" | "recovery_codes" | "totp",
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
