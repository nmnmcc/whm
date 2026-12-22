/**
 * The tax numbers of customers, about which the authorities are asked. They
 * decide who buys without taxes, so every answer is kept as evidence. As long
 * as there is none, taxes are charged.
 */
import { eq } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Option, Result } from "effect";

import type { CustomerId } from "#domain/Ids";
import type { AuthorityName } from "#domain/Modules";
import { pageOf, size } from "#domain/Page";
import * as TaxId from "#domain/TaxId";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after } from "./database/Search.ts";
import { askAuthority, mailCustomer } from "./Jobs.ts";
import * as Ledger from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import * as Modules from "./Modules.ts";
import { Authorities, type Finding } from "./modules/Authority.ts";
import { isRefusal } from "./modules/ModuleError.ts";
import {
  Account,
  asked,
  auditAccount,
  first,
  inquiry,
  known,
  office,
  Office,
  operation,
  withAccount,
} from "./Operation.ts";
import * as Taxes from "./Taxes.ts";

const { customers, taxIdChecks } = tables;

type Owner = Pick<typeof customers.$inferSelect, "id" | "taxId">;

/** For so long an answer counts as the state of things. */
const freshFor = Duration.days(30);

const lastAnswer = Effect.fnUntraced(function* (customerId: CustomerId, number: string) {
  const { read } = yield* Database;
  return yield* read.query.taxIdChecks.findFirst({ where: { customerId, number }, orderBy: { id: "desc" } });
});

const stateOf = (last: Pick<TaxId.TaxIdCheck, "isValid"> | undefined): TaxId.TaxIdState =>
  last === undefined || last.isValid ? "awaited" : "unknown";

/** What is known about the number of the account. Nothing if it is none that anyone is asked about. */
export const state = Effect.gen(function* () {
  const { customer } = yield* Account;
  const number = TaxId.read(customer.taxId);
  if (Option.isNone(number)) return null;
  if (Option.isSome(TaxId.confirmed(customer))) return "confirmed" as const;
  const authority = yield* Modules.authorityFor(number.value.prefix);
  if (Option.isNone(authority) || !(yield* Modules.isAsked(authority.value))) return null;
  return stateOf(yield* lastAnswer(customer.id, number.value.text));
}).pipe(Effect.withSpan("TaxIds.state"));

/** Whether the customer would pay no taxes if only their number was confirmed. */
export const isAwaited = Effect.gen(function* () {
  const { customer } = yield* Account;
  const { awaits } = yield* Taxes.now;
  return awaits(customer) && (yield* state) !== null;
}).pipe(Effect.withSpan("TaxIds.isAwaited"));

/** The answers about the numbers that the account has had, the latest first. */
export const list = Effect.fn("TaxIds.list")(function* ({ before }: typeof TaxId.TaxIdCheckFilter.Type) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const found = yield* read.query.taxIdChecks.findMany({
    columns: { customerId: false },
    where: { id: after(before), customerId: customer.id },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  return pageOf<TaxId.TaxIdCheck>(found);
});

/** Keeps an answer, and tells the customer if the number is not valid any more or never was. */
const record = Effect.fnUntraced(function* (
  authority: AuthorityName,
  { text: number }: TaxId.VatNumber,
  finding: Finding,
) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const { customer } = yield* Account;
  // Meanwhile the customer may have entered another one.
  if (!Option.exists(TaxId.read(customer.taxId), ({ text }) => text === number)) return;
  const before = yield* lastAnswer(customer.id, number);
  const { id } = yield* known(
    first(
      writer
        .insert(taxIdChecks)
        .values({ ...finding, customerId: customer.id, number, authority, checkedAt: now })
        .returning({ id: taxIdChecks.id }),
    ),
  );
  const wasConfirmed = customer.confirmedTaxId === number;
  if (wasConfirmed !== finding.isValid) {
    const confirmedTaxId = finding.isValid ? number : null;
    yield* writer.update(customers).set({ confirmedTaxId }).where(eq(customers.id, customer.id));
  }
  if (finding.isValid && !wasConfirmed) yield* auditAccount({ _tag: "TaxIdConfirmed", taxId: number });
  if (!finding.isValid && (wasConfirmed || before === undefined || before.isValid)) {
    yield* auditAccount({ _tag: "TaxIdUnknown", taxId: number });
    yield* mailCustomer(customer.id, { _tag: "TaxIdUnknown", checkId: id });
  }
});

/** Asks about the number of a customer. Answers whether there was someone to ask. */
const ask = Effect.fn("TaxIds.ask")(function* ({ id, taxId }: Owner) {
  const number = TaxId.read(taxId);
  if (Option.isNone(number)) return false;
  const name = yield* Modules.authorityFor(number.value.prefix);
  if (Option.isNone(name)) return false;
  const authority = yield* Modules.authority(name.value);
  if (Option.isNone(authority)) return false;
  const { settings } = yield* office;
  const own = TaxId.read(settings.companyTaxId);
  const ownAuthority = Option.isSome(own) ? yield* Modules.authorityFor(own.value.prefix) : Option.none();
  const asker = Option.isSome(ownAuthority) && ownAuthority.value === name.value ? Option.getOrNull(own) : null;
  const { text } = number.value;
  const finding = yield* authority.value.check(number.value, asker).pipe(Modules.logged(name.value, "check", text, id));
  yield* operation(withAccount(id)(record(name.value, number.value, finding)));
  return true;
});

const find = (id: CustomerId) =>
  Database.use(({ read }) =>
    read.query.customers.findFirst({ where: { id }, columns: { id: true, taxId: true } }),
  ).pipe(asked, inquiry);

/** Asks about a number that a customer has entered, unless they have changed it since. */
export const check = Effect.fnUntraced(function* (id: CustomerId, number: string) {
  const owner = yield* find(id);
  if (Option.exists(TaxId.read(owner.taxId), ({ text }) => text === number)) yield* ask(owner);
});

/** Asks again because staff want to know it now. */
export const checkNow = Effect.fn("TaxIds.checkNow")(function* (id: CustomerId) {
  const isAnswered = yield* ask(yield* find(id));
  yield* Effect.when(Ledger.refuse("module_unavailable"), Effect.succeed(!isAnswered));
});

/** The customers with open accounts for whom there is no answer of an authority, or only an old one. */
export const waiting = Effect.fnUntraced(function* (name: AuthorityName) {
  const { read } = yield* Database;
  const prefixes = Option.match(Option.fromNullishOr((yield* Authorities).get(name)), {
    onNone: () => [],
    onSome: ({ nature }) => nature.prefixes,
  });
  const oldest = DateTime.subtractDuration(yield* DateTime.now, freshFor);
  const found = yield* read.query.customers.findMany({
    columns: { id: true, taxId: true },
    where: { status: "active", taxId: { ne: "" } },
    with: { taxIdChecks: { columns: { number: true, checkedAt: true }, orderBy: { id: "desc" }, limit: 1 } },
  });
  return Array.filter(found, ({ taxId, taxIdChecks: [last] }) =>
    Option.exists(
      TaxId.read(taxId),
      ({ prefix, text }) =>
        Array.contains(prefixes, prefix) &&
        (last === undefined || last.number !== text || DateTime.isLessThan(last.checkedAt, oldest)),
    ),
  );
});

/**
 * Asks an authority about every number that it has not answered for lately,
 * one after the other, as it lets nobody ask much at once. If it does not
 * answer for some of them, the whole is tried again for those.
 */
export const checkAll = Effect.fn("TaxIds.checkAll")(function* (name: AuthorityName) {
  const answers = yield* Effect.forEach(yield* inquiry(waiting(name)), (owner) =>
    Effect.result(ask(owner)).pipe(
      // Whoever is not let in does not have to ask for the others.
      Effect.tap((answer) =>
        Result.isFailure(answer) && answer.failure._tag === "ModuleError" && isRefusal(answer.failure)
          ? Effect.fail(answer.failure)
          : Effect.void,
      ),
    ),
  );
  yield* Effect.fromResult(Result.all(answers));
});

/** Each question goes to an authority that answers only so many. */
const questions: Limits.Limit = { limit: 10, window: "1 hour" };

/** Has the authority asked about a number that was entered, unless it is confirmed. The daily work asks for what is left out. */
export const order = Effect.fn("TaxIds.order")(function* (owner: Owner & TaxId.Confirmable) {
  const number = TaxId.read(owner.taxId);
  if (Option.isNone(number) || Option.isSome(TaxId.confirmed(owner))) return;
  const authority = yield* Modules.authorityFor(number.value.prefix);
  if (Option.isNone(authority) || !(yield* Modules.isAsked(authority.value))) return;
  if (yield* Limits.isWithin(["taxId", owner.id], questions)) yield* askAuthority(owner.id, number.value.text);
});
