/**
 * The PIN with which people show on the phone who they are. They see it where
 * they are signed in. Staff do not: they enter what they hear, and learn only
 * whether it is right. Who has no PIN can be sent a code by mail instead.
 */
import { and, eq, gt } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Option, Predicate, Redacted, String } from "effect";

import type { UserId } from "#domain/Ids";
import type { CallerProof } from "#domain/Users";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { mail } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import * as Logins from "./Logins.ts";
import { asked, auditPerson, first, Office } from "./Operation.ts";
import { isSame } from "./security/Sameness.ts";
import * as Tokens from "./security/Tokens.ts";
import { Vault } from "./security/Vault.ts";

const { tokens, users } = tables;

/** Enough for a PIN that was misheard, and too few to find one of a million by trying. */
const tries: Limits.Limit = { limit: 5, window: "1 hour" };

const requireUse = Effect.gen(function* () {
  const { settings } = yield* Office;
  return settings.phonePin ? undefined : yield* refuse("phone_pin_off");
});

/** The PIN of someone, if they have made one. */
export const of = Effect.fn("PhonePins.of")(function* (id: UserId) {
  const { read } = yield* Database;
  yield* requireUse;
  const { phonePin } = yield* asked(read.query.users.findFirst({ where: { id }, columns: { phonePin: true } }));
  if (Predicate.isNull(phonePin)) return Option.none<Redacted.Redacted>();
  return Option.some(yield* Vault.use((vault) => vault.open("phonePin", phonePin)));
});

/** Makes another PIN for someone. */
export const renew = Effect.fn("PhonePins.renew")(function* (id: UserId) {
  const writer = yield* Writer;
  yield* requireUse;
  yield* Logins.holdProven({ _tag: "User", id });
  const pin = Redacted.make(yield* Tokens.text(6, "0123456789"));
  const phonePin = yield* Vault.use((vault) => vault.seal("phonePin", pin));
  yield* asked(first(writer.update(users).set({ phonePin }).where(eq(users.id, id)).returning({ id: users.id })));
  yield* auditPerson({ _tag: "User", id }, { _tag: "PhonePinMade" });
});

/** How long a code from a mail can be said on the phone. */
const lifeOfCode = Duration.minutes(10);
/** Nobody gets more of these mails because somebody calls again and again as them. */
const codes: Limits.Limit = { limit: 5, window: "1 hour" };

const digestOf = (id: UserId, code: Redacted.Redacted) =>
  Tokens.digestOf(Redacted.make(`${id} ${Redacted.value(code)}`));

/** Sends someone a code that they can say on the phone in place of the PIN. The one before is worth nothing then. */
export const sendCode = Effect.fn("PhonePins.sendCode")(function* (id: UserId) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  yield* requireUse;
  const person = { _tag: "User", id } as const;
  const { email: address } = yield* Logins.byPerson(person);
  yield* Limits.allow(["phone code", id], codes);
  const code = Redacted.make(yield* Tokens.text(6, "0123456789"));
  const until = DateTime.addDuration(now, lifeOfCode);
  yield* writer.delete(tokens).where(and(Logins.isOf(tokens, person), eq(tokens.purpose, "phone")));
  yield* writer.insert(tokens).values({
    ...Logins.subjectOf(person),
    purpose: "phone",
    digest: yield* digestOf(id, code),
    expiresAt: until,
  });
  yield* auditPerson(person, { _tag: "PhoneCodeSent" });
  yield* mail({ _tag: "PersonAt", person, address }, { _tag: "PhoneCode", code, until });
});

/** Whether it is the code that someone was sent last. It is good once. */
const takeCode = Effect.fnUntraced(function* (id: UserId, said: Redacted.Redacted) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const isIt = and(
    eq(tokens.digest, yield* digestOf(id, said)),
    eq(tokens.purpose, "phone"),
    gt(tokens.expiresAt, now),
  );
  return Array.isReadonlyArrayNonEmpty(yield* writer.delete(tokens).where(isIt).returning({ of: tokens.userId }));
});

/** What of someone it is that somebody has said on the phone, if it is anything. */
export const compare = Effect.fn("PhonePins.compare")(function* (id: UserId, heard: Redacted.Redacted) {
  const pin = yield* of(id);
  yield* Limits.allow(["phone pin", id], tries);
  const said = Redacted.make(String.replace(/\s/g, "")(Redacted.value(heard)));
  const isPin = Option.exists(pin, (known) => isSame(known, said));
  const shown: CallerProof | null = isPin ? "pin" : (yield* takeCode(id, said)) ? "code" : null;
  yield* auditPerson(
    { _tag: "User", id },
    shown === "code" ? { _tag: "PhoneCodeHeard" } : { _tag: "PhonePinCompared", isRight: isPin },
  );
  return shown;
});
