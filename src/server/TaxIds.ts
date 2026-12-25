/**
 * The tax numbers of customers, about which the authorities are asked. They
 * decide who buys without taxes, so every answer is kept as evidence. As long
 * as there is none, taxes are charged.
 */
import { eq } from "drizzle-orm";
import { Array, Cache, Context, DateTime, Duration, Effect, Exit, Layer, Option, Result } from "effect";

import type { CustomerId } from "#domain/Ids";
import type { AuthorityName } from "#domain/Modules";
import { pageOf, size } from "#domain/Page";
import * as TaxId from "#domain/TaxId";
import type { Taxed } from "#domain/TaxRules";

import { Actor, columns } from "./Actor.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after } from "./database/Search.ts";
import { askAuthority, mailCustomer } from "./Jobs.ts";
import * as Ledger from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import * as Modules from "./Modules.ts";
import type { Finding } from "./modules/Authority.ts";
import { isRefusal } from "./modules/ModuleError.ts";
import { Account, asked, auditAccount, first, inquiry, known, office, operation, withAccount } from "./Operation.ts";
import { Registry } from "./plugins/Registry.ts";
import * as Rewriting from "./Rewriting.ts";
import { isKnowable, lastAnswer, missing } from "./TaxIdStates.ts";

const { customers, taxIdChecks } = tables;

type Owner = Pick<typeof customers.$inferSelect, "id" | "taxId">;

/** What an authority said of a number, and when. */
interface Answer extends Finding {
  readonly authority: AuthorityName;
  readonly checkedAt: DateTime.Utc;
}

/** For so long an answer counts as the state of things. */
const freshFor = Duration.days(30);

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
const record = Effect.fnUntraced(function* (number: string, answer: Answer) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  // Meanwhile the customer may have entered another one.
  if (!Option.exists(TaxId.read(customer.taxId), ({ text }) => text === number)) return;
  const before = yield* lastAnswer(customer.id, number);
  const { id } = yield* known(
    first(
      writer
        .insert(taxIdChecks)
        .values({ ...answer, customerId: customer.id, number })
        .returning({ id: taxIdChecks.id }),
    ),
  );
  const wasConfirmed = customer.confirmedTaxId === number;
  if (wasConfirmed !== answer.isValid) {
    const confirmedTaxId = answer.isValid ? number : null;
    yield* writer.update(customers).set({ confirmedTaxId }).where(eq(customers.id, customer.id));
  }
  if (answer.isValid && !wasConfirmed) yield* auditAccount({ _tag: "TaxIdConfirmed", taxId: number });
  if (!answer.isValid && (wasConfirmed || before === undefined || before.isValid)) {
    yield* auditAccount({ _tag: "TaxIdUnknown", taxId: number });
    yield* mailCustomer(customer.id, { _tag: "TaxIdUnknown", checkId: id });
  }
});

/** Keeps an answer about the number of an account, and settles the invoices that were waiting for one. */
const settle = Effect.fnUntraced(function* (id: CustomerId, { text }: TaxId.VatNumber, answer: Answer) {
  yield* withAccount(id)(record(text, answer));
  yield* withAccount(id)(Rewriting.relieve());
});

/** Asks about a number, on behalf of an account if there is one. There is no answer if there is nobody to ask. */
const answerTo = Effect.fnUntraced(function* (number: TaxId.VatNumber, customerId: CustomerId | null) {
  const name = yield* Modules.authorityFor(number.prefix);
  if (Option.isNone(name)) return Option.none<Answer>();
  const authority = yield* Modules.authority(name.value);
  if (Option.isNone(authority)) return Option.none<Answer>();
  const { now, settings } = yield* office;
  const own = TaxId.read(settings.companyTaxId);
  const ownAuthority = Option.isSome(own) ? yield* Modules.authorityFor(own.value.prefix) : Option.none();
  const asker = Option.isSome(ownAuthority) && ownAuthority.value === name.value ? Option.getOrNull(own) : null;
  const finding = yield* authority.value
    .check(number, asker)
    .pipe(Modules.logged(name.value, "check", number.text, { customerId, matters: [] }));
  return Option.some<Answer>({ ...finding, authority: name.value, checkedAt: now });
});

/** Asks about the number of a customer. Answers whether there was someone to ask. */
const ask = Effect.fn("TaxIds.ask")(function* ({ id, taxId }: Owner) {
  const number = TaxId.read(taxId);
  if (Option.isNone(number)) return false;
  const answer = yield* answerTo(number.value, id);
  if (Option.isNone(answer)) return false;
  yield* operation(settle(id, number.value, answer.value));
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

/**
 * The customers with open accounts for whom there is no answer of an authority, or only an old one. One with an invoice
 * that was on hold when the answer came is asked about again, which settles it.
 */
export const waiting = Effect.fnUntraced(function* (name: AuthorityName) {
  const { read } = yield* Database;
  const prefixes = Option.match(Option.fromNullishOr((yield* Registry).authority.get(name)), {
    onNone: () => [],
    onSome: ({ nature }) => nature.prefixes,
  });
  const oldest = DateTime.subtractDuration(yield* DateTime.now, freshFor);
  const found = yield* read.query.customers.findMany({
    columns: { id: true, taxId: true },
    where: { status: "active", taxId: { ne: "" } },
    with: {
      taxIdChecks: { columns: { number: true, checkedAt: true }, orderBy: { id: "desc" }, limit: 1 },
      invoices: {
        columns: { id: true },
        where: { awaitsTaxId: true, status: { in: ["unpaid", "paid"] }, hold: { isNull: true } },
        limit: 1,
      },
    },
  });
  return Array.filter(found, ({ invoices, taxId, taxIdChecks: [last] }) =>
    Option.exists(
      TaxId.read(taxId),
      ({ prefix, text }) =>
        Array.contains(prefixes, prefix) &&
        (last === undefined ||
          last.number !== text ||
          DateTime.isLessThan(last.checkedAt, oldest) ||
          Array.isReadonlyArrayNonEmpty(invoices)),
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

type Asked = Effect.Error<ReturnType<typeof answerTo>>;

/**
 * What authorities have said of the numbers of people who had no account yet, for as long as it takes to order. So
 * what a cart costs them is what the order bills, and the answer becomes evidence as soon as there is an account.
 */
export class Vouched extends Context.Service<Vouched, Cache.Cache<string, Option.Option<Answer>, Asked>>()(
  "wsctl/server/TaxIds/Vouched",
) {
  static readonly layer = Layer.effect(
    this,
    Cache.makeWith(
      (taxId: string) =>
        Option.match(TaxId.read(taxId), {
          onNone: () => Effect.succeed(Option.none<Answer>()),
          onSome: (number) => answerTo(number, null),
        }),
      {
        capacity: 1000,
        timeToLive: (exit) =>
          Exit.isSuccess(exit) && Option.exists(exit.value, ({ isValid }) => isValid) ? "1 hour" : "1 minute",
      },
    ),
  );
}

/** For so long somebody waits to hear what their order costs. */
const patience = Duration.seconds(8);

/** Somebody who has no account yet, with what an authority has just said of their number. */
export interface Vouch {
  readonly stranger: Taxed;
  readonly finding: Finding | null;
}

/**
 * Asks at once about the number of somebody who has no account yet, if it decides about their taxes. As long as nobody
 * confirms it, they pay them.
 */
export const vouch = Effect.fn("TaxIds.vouch")(function* ({ address, taxId }: Pick<Taxed, "address" | "taxId">) {
  const stranger: Taxed = { address, taxId, confirmedTaxId: null, taxExempt: false };
  const unanswered: Vouch = { stranger, finding: null };
  const number = yield* inquiry(missing(stranger));
  if (number === null) return unanswered;
  const vouched = yield* Vouched;
  const { ip } = columns(yield* Actor);
  const isAsked =
    (yield* Cache.has(vouched, taxId)) || (yield* Limits.isWithin(["taxId", Limits.visitorOf(ip)], questions));
  if (!isAsked) return unanswered;
  const answer = yield* Cache.get(vouched, taxId).pipe(
    Effect.timeout(patience),
    // That it did not answer is in the log already.
    Effect.orElseSucceed(() => Option.none<Answer>()),
    // Nor is a mistake of its plugin a reason to sell nothing.
    Effect.catchCause((cause) =>
      Effect.as(Effect.logError("A tax authority could not be asked.", cause), Option.none<Answer>()),
    ),
  );
  return Option.match(answer, {
    onNone: () => unanswered,
    onSome: (finding): Vouch => ({
      stranger: { ...stranger, confirmedTaxId: finding.isValid ? number.text : null },
      finding,
    }),
  });
});

/**
 * Has the authority asked about a number that was entered, unless it is confirmed, or was just before there was an
 * account. The daily work asks for what is left out.
 */
export const order = Effect.fn("TaxIds.order")(function* (owner: Owner & TaxId.Confirmable) {
  const number = TaxId.read(owner.taxId);
  if (Option.isNone(number) || Option.isSome(TaxId.confirmed(owner))) return;
  const vouched = Option.flatten(yield* Cache.getSuccess(yield* Vouched, owner.taxId));
  if (Option.isSome(vouched)) {
    yield* settle(owner.id, number.value, vouched.value);
    return;
  }
  if (!(yield* isKnowable(number.value))) return;
  if (yield* Limits.isWithin(["taxId", owner.id], questions)) yield* askAuthority(owner.id, number.value.text);
});
