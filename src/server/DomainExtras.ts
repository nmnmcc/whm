/**
 * What domains have beside their name: a hidden registrant, records at the
 * registrar, and forwarded mail. An extra runs for as long as its domain is
 * paid. In the middle of a term it costs a share of its price, and from then
 * on it is billed with each renewal (see `Renewals.ts`).
 */
import { eq } from "drizzle-orm";
import { Array, Effect, Option, Predicate, Result } from "effect";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import { agree as agreed, charged, due } from "#domain/Discount";
import type { DomainEdit } from "#domain/Domains";
import type { DomainExtraId, DomainId } from "#domain/Ids";
import { canHave } from "#domain/Modules";
import * as Proration from "#domain/Proration";
import * as Tax from "#domain/Tax";
import type { DomainExtra } from "#domain/Vocabulary";

import * as Blocks from "./Blocks.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Domains from "./Domains.ts";
import * as Invoices from "./Invoices.ts";
import { registrar } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import { Account, accountMoney, accountWording, auditAccount, known, Office } from "./Operation.ts";
import { abilitiesOf } from "./plugins/Registry.ts";
import * as Pricing from "./Pricing.ts";

const { domainExtras } = tables;

const update = (id: DomainExtraId, values: Partial<typeof domainExtras.$inferInsert>) =>
  Writer.use((writer) => writer.update(domainExtras).set(values).where(eq(domainExtras.id, id)));

/**
 * Has the registrar do what a domain has from now on. Records stay as they
 * are when their extra ends, as a domain that leads nowhere helps nobody.
 * They cannot be changed any more.
 */
const follow = (domain: Domains.Domain, extra: DomainExtra, isOn: boolean) =>
  Domains.isInState("idProtection", domain) && (extra === "idProtection" || (extra === "forwards" && !isOn))
    ? registrar(domain.id, extra)
    : Effect.void;

const isKept = ({ endsOn }: Domains.Extra) => Predicate.isNull(endsOn);

/** What a domain can get, with what its customer pays until it is renewed. */
const offered = Effect.fnUntraced(function* (domain: Domains.Domain) {
  const { customer } = yield* Account;
  const { settings, today } = yield* Office;
  const buyer = yield* Pricing.buyerOf(customer);
  if (domain.status !== "active") return [];
  const extension = yield* Pricing.findExtension(buyer, domain.extension);
  const period = { start: today, end: domain.nextDue };
  const taxed = { taxable: settings.taxDomains };
  const sold = yield* Pricing.extrasAt(domain.registrar, extension);
  return yield* Effect.forEach(
    Array.filter(sold, ({ extra }) => !Array.some(domain.extras, (held) => held.extra === extra && isKept(held))),
    Effect.fnUntraced(function* ({ extra, price }: (typeof sold)[number]) {
      const held = Array.findFirst(domain.extras, (one) => one.extra === extra);
      const yearly = charged(price, buyer.terms, taxed);
      const rest = Proration.shares(yearly, "annually", domain.nextDue, CalendarDate.dayOfMonth(domain.nextDue), today);
      // What is about to end is paid until then. The domain may be invoiced for longer.
      const now = Option.isSome(held)
        ? Amount.times(
            due(held.value.recurringAmount, buyer.terms, taxed),
            Math.max(0, Domains.yearsOwed(held.value.endsOn ?? domain.nextDue, domain.nextInvoice)),
          )
        : Proration.sum(rest);
      const line = {
        ...(yield* Pricing.extraLine(buyer.wording, { extra, name: domain.name, period }, now)),
        parts: Option.isSome(held)
          ? []
          : Proration.explained(Proration.named(buyer.wording.messages.vocabulary.domainExtra[extra], rest)),
      };
      return {
        extra,
        price,
        held: Option.getOrUndefined(held),
        line,
        yearly: Option.match(held, {
          onNone: () => yearly,
          onSome: ({ recurringAmount }) => due(recurringAmount, buyer.terms, taxed),
        }),
        due: Tax.compute(buyer.taxes, [{ amount: now, ...taxed }]).total,
      };
    }),
  );
});

/** The extras that a domain of the account can still get. */
export const offers = Effect.fn("DomainExtras.offers")(function* (id: DomainId) {
  const found = yield* offered(yield* Domains.domainOf(id));
  return yield* Effect.forEach(found, (offer) =>
    Effect.gen(function* () {
      return {
        extra: offer.extra,
        yearly: yield* accountMoney(offer.yearly),
        due: yield* accountMoney(offer.due),
      };
    }),
  );
});

/** Bills an extra for the years that its domain was invoiced for without it. */
const catchUp = Effect.fnUntraced(function* (
  domain: Domains.Domain,
  { extra, id, recurringAmount }: Domains.Extra,
  from: CalendarDate.CalendarDate,
) {
  const years = Domains.yearsOwed(from, domain.nextInvoice);
  if (years <= 0 || recurringAmount === 0) return undefined;
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  const { terms, wording } = yield* Pricing.buyerOf(customer);
  const period = { start: from, end: domain.nextInvoice };
  const amount = Amount.times(due(recurringAmount, terms, { taxable: settings.taxDomains }), years);
  const line = yield* Pricing.extraLine(wording, { extra, name: domain.name, period }, amount);
  return yield* Invoices.raise({
    lines: [{ ...line, domainExtraId: id }],
    due: from,
    owed: true,
    announce: true,
  });
});

/** Orders an extra for a domain. Nothing is to be paid for one that is free, or that was about to end. */
export const order = Effect.fn("DomainExtras.order")(function* (id: DomainId, extra: DomainExtra) {
  const { customer } = yield* Account;
  const { today } = yield* Office;
  yield* Blocks.admitOrder(customer.id);
  const domain = yield* Domains.domainOf(id);
  const offer = Array.findFirst(yield* offered(domain), (one) => one.extra === extra);
  if (Option.isNone(offer)) return yield* refuse("domain_extra_not_offered");
  const { held, line, price } = offer.value;
  yield* auditAccount({ _tag: "DomainExtraOrdered", ...Domains.reference(domain), extra });
  if (held !== undefined) {
    yield* update(held.id, { endsOn: null });
    return yield* catchUp(domain, held, held.endsOn ?? domain.nextDue);
  }
  const isFree = price === 0;
  const domainExtraId = yield* Domains.addExtra(
    id,
    { extra, recurringAmount: agreed(price) },
    isFree ? "active" : "pending",
  );
  if (isFree) {
    yield* follow(domain, extra, true);
    return undefined;
  }
  return yield* Invoices.raise({ lines: [{ ...line, domainExtraId }], due: today, announce: true });
});

/** Switches an extra on that is paid for, or off again if nothing of it is paid for after all. */
const turn = Effect.fnUntraced(function* (extra: Domains.Extra, status: "active" | "pending") {
  yield* update(extra.id, { status });
  const domain = yield* Domains.domainFrom(extra.domainId);
  yield* follow(domain, extra.extra, status === "active");
  return domain;
});

/** Has an extra begin that is paid for, and bills it for as long as its domain. */
export const paid = Effect.fn("DomainExtras.paid")(function* (id: DomainExtraId) {
  const { read } = yield* Database;
  const { lines, ...extra } = yield* known(
    read.query.domainExtras.findFirst({
      where: { id },
      with: { lines: { where: { OR: [Invoices.settled, Invoices.unpaid] } } },
    }),
  );
  if (extra.status !== "pending") return;
  const domain = yield* turn(extra, "active");
  const ends = Array.filterMap(lines, ({ periodEnd }) => Result.fromNullishOr(periodEnd, () => undefined));
  yield* catchUp(
    domain,
    extra,
    Array.isReadonlyArrayNonEmpty(ends) ? Array.reduce(ends, ends[0], CalendarDate.max) : domain.nextDue,
  );
});

/** Has an extra wait for its payment again if nothing of it is paid for after all. */
export const retract = Effect.fn("DomainExtras.retract")(function* (id: DomainExtraId) {
  const { read } = yield* Database;
  const { lines, ...extra } = yield* known(
    read.query.domainExtras.findFirst({ where: { id }, with: { lines: { where: Invoices.settled } } }),
  );
  if (extra.status === "active" && Array.isReadonlyArrayEmpty(lines)) yield* turn(extra, "pending");
});

const unbill = Effect.fnUntraced(function* ({ id }: Domains.Extra) {
  const { read } = yield* Database;
  const { messages } = yield* accountWording;
  yield* Invoices.unbill(
    yield* read.query.invoiceItems.findMany({ where: { domainExtraId: id, ...Invoices.unpaid } }),
    messages.invoice.extraEnds,
  );
});

const finish = Effect.fnUntraced(function* (domain: Domains.Domain, { extra, id }: Domains.Extra) {
  yield* update(id, { status: "ended" });
  yield* follow({ ...domain, extras: Array.filter(domain.extras, (one) => one.id !== id) }, extra, false);
});

/** Has an extra end on a day. What was not paid for yet ends at once. */
const stop = Effect.fnUntraced(function* (
  domain: Domains.Domain,
  extra: Domains.Extra,
  day: CalendarDate.CalendarDate,
) {
  const { today } = yield* Office;
  const endsOn = extra.status === "pending" ? today : CalendarDate.max(day, today);
  yield* update(extra.id, { endsOn });
  if (endsOn === today) yield* finish(domain, extra);
  yield* auditAccount({ _tag: "DomainExtraEnded", ...Domains.reference(domain), extra: extra.extra, endsOn });
});

/** Ends an extra: with the term that is paid for, or at once if it costs nothing. */
export const end = Effect.fn("DomainExtras.end")(function* (id: DomainId, extra: DomainExtra) {
  const { today } = yield* Office;
  const domain = yield* Domains.domainOf(id);
  const held = Array.findFirst(domain.extras, (one) => one.extra === extra && isKept(one));
  if (Option.isNone(held)) return yield* refuse("domain_extra_missing");
  yield* unbill(held.value);
  return yield* stop(domain, held.value, held.value.recurringAmount === 0 ? today : domain.nextDue);
});

/**
 * Ends an extra whose line was taken off an invoice on the day from which it
 * was not paid for. If the domain itself is billed again, so is its extra.
 */
export const dropped = Effect.fn("DomainExtras.dropped")(function* (
  id: DomainExtraId,
  { periodStart }: Invoices.Item,
  withdrawn: ReadonlyArray<Invoices.Item>,
) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const extra = yield* known(read.query.domainExtras.findFirst({ where: { id } }));
  if (extra.status === "ended" || Array.some(withdrawn, ({ domainId }) => domainId === extra.domainId)) return;
  yield* stop(yield* Domains.domainFrom(extra.domainId), extra, periodStart ?? today);
});

/** Gives a domain just these extras at these prices, as staff have agreed with its customer. Nothing is invoiced for now. */
export const settle = Effect.fn("DomainExtras.settle")(function* (id: DomainId, wanted: DomainEdit["agreedExtras"]) {
  const { today } = yield* Office;
  const domain = yield* Domains.domainOf(id);
  const isWanted = (held: Domains.Extra) => Array.some(wanted, ({ extra }) => extra === held.extra);
  yield* Effect.forEach(
    Array.filter(domain.extras, (held) => !isWanted(held)),
    (held) => Effect.andThen(unbill(held), stop(domain, held, today)),
    { discard: true },
  );
  yield* Effect.forEach(
    wanted,
    Effect.fnUntraced(function* ({ agreed: recurringAmount, extra }) {
      const held = Array.findFirst(domain.extras, (one) => one.extra === extra);
      if (Option.isSome(held)) return yield* update(held.value.id, { recurringAmount });
      if (!canHave(yield* abilitiesOf(domain.registrar), extra)) return yield* refuse("domain_extra_not_offered");
      yield* Domains.addExtra(id, { extra, recurringAmount }, "active");
      return yield* follow(domain, extra, true);
    }),
    { discard: true },
  );
});

/** Ends an extra whose last day has come. */
export const over = Effect.fn("DomainExtras.over")(function* (id: DomainId, extraId: DomainExtraId) {
  const domain = yield* Domains.domainFrom(id);
  const extra = Array.findFirst(domain.extras, (one) => one.id === extraId);
  if (Option.isSome(extra)) yield* finish(domain, extra.value);
});
