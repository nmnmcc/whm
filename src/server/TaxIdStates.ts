/**
 * What is known about the tax numbers of those who buy. One that an authority
 * has confirmed can decide that they owe the taxes themselves. As long as it
 * has not, taxes are charged.
 */
import { Effect, Option, Struct } from "effect";

import type { CustomerId } from "#domain/Ids";
import type { CartQuote } from "#domain/Store";
import * as TaxId from "#domain/TaxId";
import type { Taxed } from "#domain/TaxRules";

import { Database } from "./database/Database.ts";
import * as Modules from "./Modules.ts";
import { type Finding, notFound } from "./modules/Authority.ts";
import { Account } from "./Operation.ts";
import { readAddress } from "./Places.ts";
import * as Taxes from "./Taxes.ts";

type Answer = Pick<TaxId.TaxIdCheck, "isValid">;

export const lastAnswer = Effect.fn("TaxIdStates.lastAnswer")(function* (customerId: CustomerId, number: string) {
  const { read } = yield* Database;
  return yield* read.query.taxIdChecks.findFirst({ where: { customerId, number }, orderBy: { id: "desc" } });
});

/** Whether there is an authority that is asked about a number. */
export const isKnowable = Effect.fn("TaxIdStates.isKnowable")(function* ({ prefix }: TaxId.VatNumber) {
  const authority = yield* Modules.authorityFor(prefix);
  return Option.isSome(authority) && (yield* Modules.isAsked(authority.value));
});

const stateAfter = (last: Answer | null | undefined): TaxId.TaxIdState =>
  last === null || last === undefined || last.isValid ? "awaited" : "unknown";

/** What is known about the number of the account. Nothing if it is none that anyone is asked about. */
export const ofAccount = Effect.gen(function* () {
  const { customer } = yield* Account;
  const number = TaxId.read(customer.taxId);
  if (Option.isNone(number)) return null;
  if (Option.isSome(TaxId.confirmed(customer))) return "confirmed" as const;
  if (!(yield* isKnowable(number.value))) return null;
  return stateAfter(yield* lastAnswer(customer.id, number.value.text));
}).pipe(Effect.withSpan("TaxIdStates.ofAccount"));

/** The number that keeps someone from owing the taxes themselves only because it is not confirmed. */
export const missing = Effect.fn("TaxIdStates.missing")(function* (who: Taxed) {
  const { awaits } = yield* Taxes.now;
  const number = TaxId.read(who.taxId);
  if (!awaits(who) || Option.isNone(number)) return null;
  return (yield* isKnowable(number.value)) ? number.value : null;
});

/** What is known of the number of a buyer, if it decides about their taxes. */
const decisive = Effect.fnUntraced(function* <E, R>(
  who: Taxed,
  answerTo: (number: string) => Effect.Effect<Answer | null | undefined, E, R>,
) {
  const { policyFor } = yield* Taxes.now;
  if (policyFor(who).reverseCharge) return "confirmed" as const;
  const number = yield* missing(who);
  return number === null ? null : stateAfter(yield* answerTo(number.text));
});

type Told = CartQuote["taxId"];

/** The same for whoever pays for the account, whose name and address are known already. */
export const ofPayer = Effect.gen(function* () {
  const { customer } = yield* Account;
  const state = yield* decisive(yield* Taxes.taxedOf(customer), (number) => lastAnswer(customer.id, number));
  return state === null ? null : ({ state, name: "", address: null } satisfies Told);
}).pipe(Effect.withSpan("TaxIdStates.ofPayer"));

/**
 * The same for somebody without an account, of whose number an authority may have said something just now. It tells whose
 * number it is, so that they need not write that.
 */
export const ofStranger = Effect.fn("TaxIdStates.ofStranger")(function* (who: Taxed, finding: Finding | null) {
  const state = yield* decisive(who, () => Effect.succeed(finding));
  if (state === null) return null;
  const { address, name } = finding ?? notFound;
  const country = Option.map(TaxId.read(who.taxId), Struct.get("country"));
  return {
    state,
    name,
    address: Option.getOrNull(Option.flatMap(country, (code) => readAddress(code, address))),
  } satisfies Told;
});
