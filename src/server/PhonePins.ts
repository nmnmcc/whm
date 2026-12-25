/**
 * The PIN with which people show on the phone who they are. They see it where
 * they are signed in. Staff do not: they enter what they hear, and learn only
 * whether it is right.
 */
import { eq } from "drizzle-orm";
import { Effect, Option, Predicate, Redacted, String } from "effect";

import type { UserId } from "#domain/Ids";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import * as Logins from "./Logins.ts";
import { asked, auditPerson, first, Office } from "./Operation.ts";
import { isSame } from "./security/Sameness.ts";
import * as Tokens from "./security/Tokens.ts";
import { Vault } from "./security/Vault.ts";

const { users } = tables;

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

/** Whether what somebody has said is the PIN of someone. */
export const compare = Effect.fn("PhonePins.compare")(function* (id: UserId, heard: Redacted.Redacted) {
  const pin = yield* of(id);
  yield* Limits.allow(["phone pin", id], tries);
  const said = Redacted.make(String.replace(/\s/g, "")(Redacted.value(heard)));
  const isRight = Option.exists(pin, (known) => isSame(known, said));
  yield* auditPerson({ _tag: "User", id }, { _tag: "PhonePinCompared", isRight });
  return isRight;
});
