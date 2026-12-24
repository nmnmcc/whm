/**
 * Closes the way in with a password for a while when too many wrong ones were
 * tried for an address. It is the same for an address that is nobody's, so
 * that nobody learns whose is one. The ways without a password stay open.
 *
 * Whoever wants to shut somebody out could try wrong passwords for their
 * address. So the browsers with which they have signed in before are counted
 * by themselves. Staff have no codes by mail to fall back on. There a network is
 * closed for all addresses, or else strangers are counted for each network.
 */
import { eq, lte, sql } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Option, Redacted } from "effect";
import { IpNetwork } from "effect/net";

import type { Realm } from "#domain/Access";
import { passwordPolicy, TooMany } from "#domain/Errors";
import type { Person } from "#domain/Person";
import type { Email } from "#domain/Text";

import { Actor, columns } from "./Actor.ts";
import { Arrival } from "./Arrivals.ts";
import * as Blocks from "./Blocks.ts";
import { Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { mail } from "./Jobs.ts";
import * as Limits from "./Limits.ts";
import type { Login } from "./Logins.ts";
import * as Logins from "./Logins.ts";
import { asked, auditPerson, first, Office } from "./Operation.ts";
import * as Tokens from "./security/Tokens.ts";

const { wrongPasswords } = tables;

interface Lock {
  /** What is counted, by a digest, as it has the address of a person. */
  readonly subject: Uint8Array;
  /** So many wrong ones within that time close it, for as long. */
  readonly most: number;
  readonly pause: Duration.Duration;
  /** From where nobody comes in then, if it is not only about one address. */
  readonly network: IpNetwork.IpNetwork | null;
}

/** What a password that cannot be tried now is refused with. */
export const closed = ({ most, pause }: Lock, until: DateTime.Utc) =>
  new TooMany({ policy: passwordPolicy, limit: most, seconds: Duration.toSeconds(pause), until });

/** Who tries: somebody with a browser of the one whose address it is, or anybody else. */
export const triedBy = Effect.fnUntraced(function* (login: Option.Option<Login>) {
  const { before } = yield* Arrival;
  return Option.exists(login, ({ person }) => Array.contains(before, person.id)) ? "known" : "anybody";
});

/** What counts the wrong passwords for an address, from where a visitor is. */
export const of = Effect.fn("PasswordLocks.of")(function* (realm: Realm, email: Email, login: Option.Option<Login>) {
  const { ip } = columns(yield* Actor);
  const shared = realm === "staff" ? yield* Blocks.pauseFor(ip) : null;
  const who = yield* triedBy(login);
  const counted =
    shared === null
      ? [realm, email, realm === "staff" && who === "anybody" ? Limits.visitorOf(ip) : who]
      : [realm, IpNetwork.format(shared.network)];
  const subject = yield* Tokens.digestOf(Redacted.make(Array.join(counted, " ")));
  const lock: Lock = { most: 10, pause: Duration.minutes(15), network: null, ...shared, subject };
  return lock;
});

/**
 * Counts a try before the password is looked at, so that nobody gets more of
 * them by trying several at once. Answers how many are left if it is wrong,
 * and until when nobody can try again if there are none.
 */
export const count = Effect.fn("PasswordLocks.count")(function* ({ most, pause, subject }: Lock) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const isOver = lte(wrongPasswords.until, now);
  const taken = yield* first(
    writer
      .insert(wrongPasswords)
      .values({ subject, tries: 1, until: DateTime.addDuration(now, pause) })
      .onConflictDoUpdate({
        target: wrongPasswords.subject,
        set: {
          tries: sql<number>`case when ${isOver} then 1 else ${wrongPasswords.tries} + 1 end`,
          until: sql<DateTime.Utc>`case when ${isOver} or ${wrongPasswords.tries} + 1 >= ${most} then excluded.until else ${wrongPasswords.until} end`,
        },
        setWhere: sql`${isOver} or ${wrongPasswords.tries} < ${most}`,
      })
      .returning(),
  );
  if (taken !== undefined) return { isOpen: true, triesLeft: Math.max(0, most - taken.tries), until: taken.until };
  const { until } = yield* asked(
    first(writer.select().from(wrongPasswords).where(eq(wrongPasswords.subject, subject))),
  );
  return { isOpen: false, triesLeft: 0, until };
});

/** Begins to count anew, as somebody has come in. */
export const clear = ({ subject }: Lock) =>
  Writer.use((writer) => writer.delete(wrongPasswords).where(eq(wrongPasswords.subject, subject)));

/** Tells somebody that their password was closed because of wrong tries. An attack that goes on fills no mailbox. */
const tell = Effect.fnUntraced(function* (person: Person, until: DateTime.Utc) {
  if (!(yield* Limits.isFirst(["password closed", person.id], "1 day"))) return;
  const { device } = yield* Arrival;
  const { ip } = columns(yield* Actor);
  yield* mail({ _tag: "Person", person }, { _tag: "PasswordLocked", until, device, ip });
});

/** Writes down that a password was wrong, and what follows from that if it was the last try. */
export const noteWrong = Effect.fn("PasswordLocks.noteWrong")(function* (
  lock: Lock,
  { triesLeft, until }: Effect.Success<ReturnType<typeof count>>,
  email: Email,
  login: Option.Option<Login>,
) {
  const { device } = yield* Arrival;
  if (Option.isSome(login)) yield* auditPerson(login.value.person, { _tag: "SignInFailed", device });
  if (triesLeft > 0) return;
  if (lock.network !== null) {
    yield* Blocks.shut(lock.network, email, until);
    // From now on the list says it, from which staff can take it.
    yield* clear(lock);
  } else if (Option.isSome(login)) yield* tell(login.value.person, until);
});

/**
 * Writes down that a second step was wrong. Those of one person are limited
 * anyway. For the network of a member of staff it counts like a password.
 */
export const noteWrongStep = Effect.fn("PasswordLocks.noteWrongStep")(function* (login: Login) {
  const { email, person } = login;
  const lock = yield* of(Logins.realmOf(person), email, Option.some(login));
  const { device } = yield* Arrival;
  const counted = lock.network === null ? null : yield* count(lock);
  yield* counted?.isOpen === true
    ? noteWrong(lock, counted, email, Option.some(login))
    : auditPerson(person, { _tag: "SignInFailed", device });
});
