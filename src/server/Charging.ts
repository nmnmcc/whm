/** How the invoices of an account are paid by themselves, which its customer decides. */
import { eq } from "drizzle-orm";
import { Effect, Equal, Struct } from "effect";

import type { Charging, OwnCharging } from "#domain/Payments";

import { Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Invoices from "./Invoices.ts";
import { Account, auditAccount } from "./Operation.ts";

const now = Effect.gen(function* () {
  const { chargeExempt, chargeLimit, chargeNoticeDays, chargesNext } = (yield* Account).customer;
  const rules: Charging = {
    usesCredit: yield* Invoices.appliesCredit,
    isAutomatic: !chargeExempt,
    limit: chargeLimit,
    noticeDays: chargeNoticeDays,
    chargesNext,
  };
  return rules;
});

export const view = Effect.gen(function* () {
  const { currency } = yield* Account;
  const own: OwnCharging = { ...(yield* now), currency: Struct.pick(currency, ["code", "decimals"]) };
  return own;
}).pipe(Effect.withSpan("Charging.view"));

/** Changes how they are. What was paid already stays so, and what is as it was is not noted. */
export const choose = Effect.fn("Charging.choose")(function* ({ usesCredit, ...rules }: Charging) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { usesCredit: usedCredit, ...before } = yield* now;
  const { chargesNext, isAutomatic, limit: chargeLimit, noticeDays: chargeNoticeDays } = rules;
  const { customers } = tables;
  yield* writer
    .update(customers)
    .set({
      chargeExempt: !isAutomatic,
      chargeLimit,
      chargeNoticeDays,
      chargesNext,
      // Until the customer decides, it is as the operator has set it, and stays so if that changes.
      ...(usesCredit === usedCredit ? {} : { appliesCredit: usesCredit }),
    })
    .where(eq(customers.id, customer.id));
  if (usesCredit !== usedCredit) yield* auditAccount({ _tag: "CreditUseChosen", isAutomatic: usesCredit });
  if (!Equal.equals(rules, before)) yield* auditAccount({ _tag: "ChargingChosen" });
});

/** Has them paid by themselves, or no more, and leaves the rest as the customer has it. */
export const setAutomatic = (isAutomatic: boolean) =>
  Effect.flatMap(now, (rules) => choose({ ...rules, isAutomatic })).pipe(Effect.withSpan("Charging.setAutomatic"));
