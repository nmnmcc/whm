/**
 * Changes of plan, cycle, quantity and options of running services, and what
 * add-ons they can get.
 *
 * A change is priced for the time that is paid for: the new plan costs what
 * is left of that time at its price, less what is left of it at the old one.
 * So nothing changes while a renewal is unpaid, and raising a renewal
 * withdraws a change that nobody has paid for. One that staff have come with
 * the renewal is billed by that instead.
 */
import { and, eq, isNull } from "drizzle-orm";
import { Array, Effect, Equal, HashSet, Option, pipe, Predicate, Record, Struct } from "effect";

import * as Amount from "#domain/Amount";
import type * as CalendarDate from "#domain/CalendarDate";
import type { Choices } from "#domain/Choice";
import * as Cycle from "#domain/Cycle";
import { agree, type Agreed, charged, due } from "#domain/Discount";
import { NotFound } from "#domain/Errors";
import type { OptionValueId, ProductId, ServiceId, UpgradeId } from "#domain/Ids";
import type { Currency } from "#domain/Money";
import { rangeFrom } from "#domain/Options";
import type { PlanInOrder } from "#domain/Orders";
import * as Proration from "#domain/Proration";
import * as Tax from "#domain/Tax";
import type {
  CycleShare,
  AddonOffer,
  ChangeQuote,
  PlanOffer,
  ServiceChange,
  ServiceOption,
  StaffPlans,
  StaffServiceChange,
} from "#domain/Upgrades";
import { type ChangeStart, type ExchangeBy, isSold } from "#domain/Vocabulary";
import { during, named } from "#localization/Counted";
import { changeName } from "#localization/Ordered";

import { Actor, columns } from "./Actor.ts";
import * as Blocks from "./Blocks.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Invoices from "./Invoices.ts";
import { changePlan, mailCustomer } from "./Jobs.ts";
import * as Ledger from "./Ledger.ts";
import { Account, accountMoney, accountWording, auditAccount, first, known, Office } from "./Operation.ts";
import * as Ordering from "./Ordering.ts";
import * as PlannedChanges from "./PlannedChanges.ts";
import { isBilled, isPlanned, plannedOn } from "./PlannedChanges.ts";
import * as Pricing from "./Pricing.ts";
import { ofProduct } from "./Reference.ts";
import * as Services from "./Services.ts";
import * as Stock from "./Stock.ts";
import * as Traits from "./Traits.ts";
import * as UsagePrices from "./UsagePrices.ts";

/**
 * The number of the next renewal of a service: its lines so far, of which the
 * first one paid for its beginning. Days until another due day are no renewal.
 */
export const nextRenewal = Effect.fn("Upgrades.nextRenewal")(function* (id: ServiceId) {
  const { read } = yield* Database;
  const lines = yield* read.query.invoiceItems.findMany({
    columns: { id: true },
    where: { serviceId: id, kind: "service", moves: false, standing: { ne: "withdrawn" } },
  });
  return Math.max(1, lines.length);
});

/** The unused part of what was really paid for a service, which a promotion may have made less than its price. */
const paidAhead = (id: ServiceId, today: CalendarDate.CalendarDate) =>
  Effect.map(Services.unusedLines(id, today), (lines) => Amount.sumAll(Array.map(lines, Struct.get("amount"))));

interface Situation {
  /** Who wants to change it. Staff can make some changes that customers cannot. */
  readonly by: ExchangeBy;
  readonly service: Services.Service;
  readonly product: Pricing.Product;
  /** The service that it is an add-on for. */
  readonly parent: Services.Service | undefined;
  readonly buyer: Pricing.Buyer;
  readonly renewal: number;
}

/** The product of a service. What is none of the products is as staff have written it, and changes only with them. */
const productOf = Effect.fnUntraced(function* ({ productId }: Services.Service) {
  const { customer } = yield* Account;
  return Predicate.isNull(productId)
    ? yield* Ledger.refuse("upgrade_not_offered")
    : yield* known(Pricing.findProduct(productId, customer.currency));
});

/** The change that a service gets with its next renewal. */
const plannedOf = Effect.fnUntraced(function* (id: ServiceId) {
  const { read } = yield* Database;
  return yield* read.query.upgrades.findFirst({ where: { serviceId: id, ...isPlanned } });
});
type Upgrade = NonNullable<Effect.Success<ReturnType<typeof plannedOf>>>;

const situationOf = Effect.fnUntraced(function* (service: Services.Service, by: ExchangeBy) {
  const { customer } = yield* Account;
  yield* Services.requireChangeable(service);
  const planned = yield* plannedOf(service.id);
  if (planned !== undefined && isBilled(planned, service)) return yield* Ledger.refuse("change_billed");
  return {
    by,
    service,
    product: yield* productOf(service),
    parent: Predicate.isNull(service.parentId) ? undefined : yield* Services.serviceFrom(service.parentId),
    buyer: yield* Pricing.buyerOf(customer),
    renewal: yield* nextRenewal(service.id),
  } satisfies Situation;
});

/** What the catalogue asks for each period of a service as it is, if that were billed in the cycle. */
export const listedIn = Effect.fn("Upgrades.listedIn")(function* (service: Services.Service, cycle: Cycle.Recurring) {
  const { customer } = yield* Account;
  const product = yield* productOf(service);
  const { choices, quantity } = service;
  const buyer = yield* Pricing.buyerOf(customer);
  const listed = yield* Pricing.list(product, buyer, { cycle, choices, quantity, has: choices });
  const renewal = yield* Pricing.renewalOf(service.promotionId, product, listed, yield* nextRenewal(service.id), buyer);
  return agree(renewal.price);
});

/** The choices that another product has too. */
const choicesIn = (product: Pricing.Product, choices: Choices): Choices => {
  const values = pipe(
    product.optionGroups,
    Array.flatMap(Struct.get("options")),
    Array.flatMap(Struct.get("values")),
    Array.map(Struct.get("id")),
    HashSet.fromIterable,
  );
  return Array.filter(choices, ({ value }) => HashSet.has(values, value));
};

/** How an amount comes about that is for no days. */
const whole = (amount: Amount.Amount): ReadonlyArray<Proration.Share> =>
  amount === 0 ? [] : [{ price: amount, days: 1, of: 1, amount }];

/** How many more of a product a service has after a change. */
const moreOf = (
  service: Pick<Services.Service, "productId" | "quantity">,
  to: { readonly productId: ProductId; readonly quantity: number },
) => Math.max(0, to.quantity - (to.productId === service.productId ? service.quantity : 0));

/**
 * What a change costs now and from then on. A negative `due` is what the
 * customer gets back as credit. What comes with the renewal or for nothing
 * leaves the time as it is that is paid for.
 */
const price = Effect.fn("Upgrades.price")(function* (
  { service, product: old, parent, buyer, renewal }: Situation,
  product: Pricing.Product,
  wanted: Pick<ServiceChange, "choices" | "cycle" | "quantity">,
  starts: ChangeStart,
) {
  const { settings, today } = yield* Office;
  const isSame = product.id === old.id;
  // There is no price left that could change.
  if (service.status === "completed") return yield* Ledger.refuse("upgrade_not_offered");
  if (!isSame && !isSold(product.status)) return yield* Ledger.refuse("product_not_available");
  const more = moreOf(service, { productId: product.id, quantity: wanted.quantity });
  if (Predicate.isNotNull(product.stock) && product.stock < more) return yield* Ledger.refuse("products_in_stock");
  if (wanted.quantity > 1 && product.quantities !== "scaling") return yield* Ledger.refuse("quantity_not_offered");
  const listed = yield* Pricing.list(product, buyer, { ...wanted, has: service.choices });
  const { cycle, choices, quantity } = listed;
  const isUnchanged =
    isSame &&
    cycle === service.cycle &&
    quantity === service.quantity &&
    Equal.equals(HashSet.fromIterable(choices), HashSet.fromIterable(service.choices));
  if (isUnchanged) return yield* Ledger.refuse("upgrade_changes_nothing");
  if ((cycle === "onetime") !== (service.cycle === "onetime")) return yield* Ledger.refuse("upgrade_not_offered");
  // An add-on is paid together with its service, so it can only follow that one.
  if (parent !== undefined && cycle !== service.cycle && cycle !== parent.cycle) {
    return yield* Ledger.refuse("upgrade_not_offered");
  }

  const { price: full } = yield* Pricing.renewalOf(service.promotionId, product, listed, renewal, buyer);
  const recurring = charged(full, buyer.terms, product);
  const before = due(service.recurringAmount, buyer.terms, old);
  const quote = {
    product,
    cycle,
    quantity,
    choices,
    labels: listed.labels,
    recurringAmount: agree(Cycle.isRecurring(cycle) ? full : Amount.zero),
  };
  if (starts !== "paid") {
    if (starts === "renewal" && Predicate.isNull(service.nextInvoice))
      return yield* Ledger.refuse("upgrade_not_offered");
    return {
      ...quote,
      anchorDay: service.anchorDay,
      period: undefined,
      shares: { credit: [], charge: [] },
      credit: Amount.zero,
      charge: Amount.zero,
      due: Amount.zero,
    };
  }

  const remaining = (amount: Amount.Amount): ReadonlyArray<Proration.Share> =>
    Cycle.isRecurring(service.cycle) && Predicate.isNotNull(service.nextDue)
      ? Proration.shares(amount, service.cycle, service.nextDue, service.anchorDay, today)
      : [];
  const begun = parent === undefined ? Pricing.begin(product, buyer, cycle, today) : Pricing.join(parent, cycle, today);
  const settle = Effect.fnUntraced(function* () {
    if (cycle !== service.cycle) {
      const { amount, period, shares = whole(amount) } = begun.first(recurring);
      return { shares: { credit: remaining(before), charge: shares }, period };
    }
    if (cycle === "onetime") {
      const { fees } = yield* Pricing.list(old, buyer, { ...service, has: service.choices });
      const { price: paid } = Pricing.charged(fees, buyer, old);
      return { shares: { credit: whole(paid), charge: whole(recurring) }, period: undefined };
    }
    return {
      shares: { credit: remaining(before), charge: remaining(recurring) },
      period:
        Predicate.isNotNull(service.nextDue) && service.nextDue > today
          ? { start: today, end: service.nextDue }
          : undefined,
    };
  });
  const { period, shares } = yield* settle();
  const [credit, charge] = [Proration.sum(shares.credit), Proration.sum(shares.charge)];
  const priced = {
    ...quote,
    anchorDay: cycle === service.cycle ? service.anchorDay : begun.anchorDay,
    period,
    shares,
    credit,
    charge,
  };
  const owed = Amount.subtract(charge, credit);
  if (owed >= 0) return { ...priced, due: owed };
  if (!settings.creditDowngrades) {
    return cycle === service.cycle ? { ...priced, due: Amount.zero } : yield* Ledger.refuse("upgrade_paid_ahead");
  }
  const refundable = Amount.subtract(yield* paidAhead(service.id, today), charge);
  return { ...priced, due: Amount.negate(Amount.max(Amount.zero, Amount.min(Amount.negate(owed), refundable))) };
});
type Priced = Effect.Success<ReturnType<typeof price>>;

/** What an invoice for it would come to. */
const invoiced = Effect.fnUntraced(function* (
  { buyer: { taxes } }: Situation,
  amount: Amount.Amount,
  { taxable }: { readonly taxable: boolean },
) {
  const { translate } = yield* accountWording;
  const lines = [{ amount, taxable }];
  const { subtotal, total } = Tax.compute(taxes, lines);
  return {
    due: yield* accountMoney(total),
    subtotal: yield* accountMoney(subtotal),
    taxes: Tax.charges(taxes, lines, translate),
    taxInclusive: taxes.inclusive,
  };
});

const inMoney = Effect.fnUntraced(function* ({ amount, price: full, ...days }: Proration.Share) {
  return { ...days, price: yield* accountMoney(full), amount: yield* accountMoney(amount) } satisfies CycleShare;
});

/** What a customer sees of a change. */
const shown = Effect.fnUntraced(function* (situation: Situation, priced: Priced) {
  return {
    ...Struct.pick(priced, ["cycle", "quantity", "choices", "labels"]),
    product: Struct.pick(priced.product, ["id", "name"]),
    recurring: yield* accountMoney(due(priced.recurringAmount, situation.buyer.terms, priced.product)),
    credit: yield* accountMoney(priced.credit),
    charge: yield* accountMoney(priced.charge),
    shares: {
      credit: yield* Effect.forEach(priced.shares.credit, inMoney),
      charge: yield* Effect.forEach(priced.shares.charge, inMoney),
    },
    ...(yield* invoiced(situation, priced.due, priced.product)),
    period: priced.period ?? null,
    usage: yield* UsagePrices.offersFor(priced.product, situation.buyer),
  } satisfies ChangeQuote;
});

/** The products that a service can be changed to by whoever wants that. */
const exchangesOf = ({ by, product }: Situation): ReadonlyArray<ProductId> =>
  Array.flatMap(product.exchanges, (exchange) =>
    by === "staff" || exchange.by === "customer" ? [exchange.upgradeId] : [],
  );

const targetOf = Effect.fnUntraced(function* (situation: Situation, id: ProductId) {
  const { buyer, product } = situation;
  if (id === product.id) return product;
  return Array.contains(exchangesOf(situation), id)
    ? yield* known(Pricing.findProduct(id, buyer.currency))
    : yield* Ledger.refuse("upgrade_not_offered");
});

const quoted = Effect.fn("Upgrades.quote")(function* (
  id: ServiceId,
  { starts, ...change }: StaffServiceChange,
  by: ExchangeBy,
) {
  const situation = yield* situationOf(yield* Services.serviceOf(id), by);
  const target = yield* targetOf(situation, change.productId);
  return yield* shown(situation, yield* price(situation, target, change, starts));
});

/** Prices a change without making it. */
export const quote = (id: ServiceId, change: ServiceChange) => quoted(id, { ...change, starts: "paid" }, "customer");

/** The same for staff. */
export const staffQuote = (id: ServiceId, change: StaffServiceChange) => quoted(id, change, "staff");

/** The options that a product has for somebody in a cycle. */
export const optionsIn = (
  product: Pricing.Product,
  cycle: Cycle.Cycle,
  buyer: Pricing.Buyer,
  currency: Currency,
  choices: Choices = [],
): ReadonlyArray<ServiceOption> => {
  const held = (id: OptionValueId) => Array.findFirst(choices, ({ value }) => value === id);
  return pipe(
    Array.flatMap(product.optionGroups, Struct.get("options")),
    Array.map(({ hidden, values, ...option }) => {
      const offered = Array.map(
        Array.filter(values, (value) => buyer.seesHidden || Option.isSome(held(value.id)) || !(hidden || value.hidden)),
        ({ name, prices, ...value }) => {
          const fees = Option.getOrElse(Pricing.feesIn(prices, cycle), () => Pricing.free);
          const { price: amount } = Pricing.charged(fees, buyer, product);
          return { id: value.id, name, price: { amount, currency: Struct.pick(currency, ["code", "decimals"]) } };
        },
      );
      return Array.isReadonlyArrayNonEmpty(offered)
        ? Option.some<ServiceOption>({
            ...Struct.pick(option, ["id", "name", "kind", "unit"]),
            ...rangeFrom(
              option,
              Option.match(held(offered[0].id), { onNone: () => 0, onSome: Struct.get("quantity") }),
            ),
            values: offered,
          })
        : Option.none();
    }),
    Array.getSomes,
  );
};

/** The plans that a service has or can have, in each cycle that they may have, its own plan first. */
const reachable = Effect.fnUntraced(function* (situation: Situation) {
  const { product, service } = situation;
  const products = yield* Effect.forEach([product.id, ...exchangesOf(situation)], (target) =>
    targetOf(situation, target),
  );
  return Array.flatMap(products, (target) =>
    Array.map(target.payType === "recurring" ? Cycle.Recurring.literals : [target.payType], (cycle) => ({
      target,
      cycle,
      quantity: service.quantity,
      choices: choicesIn(target, service.choices),
    })),
  );
});

/** A plan in a cycle, with what it costs once it is there. Nothing if it cannot be had like this. */
const offered = Effect.fnUntraced(
  function* (
    situation: Situation,
    { target, ...wanted }: Effect.Success<ReturnType<typeof reachable>>[number],
    starts: ChangeStart,
  ) {
    const { currency } = yield* Account;
    const { buyer, product, service } = situation;
    const shownIn = Struct.pick(currency, ["code", "decimals"]);
    const isNow = target.id === product.id && wanted.cycle === service.cycle;
    const change = isNow ? null : yield* price(situation, target, wanted, starts);
    return Option.some({
      change,
      offer: {
        product: Struct.pick(target, ["id", "name"]),
        cycle: wanted.cycle,
        quantities: target.quantities,
        recurring: {
          amount: due((change ?? service).recurringAmount, buyer.terms, target),
          currency: shownIn,
        },
        choices: wanted.choices,
        options: optionsIn(target, wanted.cycle, buyer, shownIn, service.choices),
      } satisfies PlanOffer,
    });
  },
  Effect.catchTag("Refused", () => Effect.succeedNone),
);

/** What a service has and can have instead, with the options of each. */
export const plans = Effect.fn("Upgrades.plans")(function* (id: ServiceId) {
  const situation = yield* situationOf(yield* Services.serviceOf(id), "customer");
  const found = yield* Effect.forEach(yield* reachable(situation), (one) => offered(situation, one, "paid"));
  return Array.map(Array.getSomes(found), Struct.get("offer"));
});

/** The same for staff, who can also have it come with the renewal, and compare the plans as in the store. */
export const staffPlans = Effect.fn("Upgrades.staffPlans")(function* (id: ServiceId) {
  const situation = yield* situationOf(yield* Services.serviceOf(id), "staff");
  const found = Array.getSomes(
    yield* Effect.forEach(
      yield* reachable(situation),
      Effect.fnUntraced(function* (one) {
        const atOnce = yield* offered(situation, one, "paid");
        return Option.isSome(atOnce)
          ? Option.some({ ...atOnce.value, isAtOnce: true })
          : Option.map(yield* offered(situation, one, "renewal"), (later) => ({ ...later, isAtOnce: false }));
      }),
    ),
  );
  const traits = yield* Traits.ofProducts(Array.map(found, ({ offer }) => offer.product.id));
  return {
    renewal: situation.service.nextInvoice,
    traits: Array.map(traits, Struct.pick(["id", "name"])),
    plans: yield* Effect.forEach(
      found,
      Effect.fnUntraced(function* ({ change, isAtOnce, offer }) {
        const costs = isAtOnce && change !== null;
        return {
          ...offer,
          due: costs ? (yield* invoiced(situation, change.due, change.product)).due : null,
          traits: Record.fromEntries(
            Array.flatMap(traits, ({ had, id: trait }) =>
              Option.match(Record.get(had, offer.product.id), {
                onNone: () => [],
                onSome: (value) => [[trait, value] as const],
              }),
            ),
          ),
        };
      }),
    ),
  } satisfies StaffPlans;
});

/** Withdraws the changes of a service that wait for payment. One that was made stays, and is owed for. */
export const withdraw = Effect.fn("Upgrades.withdraw")(function* (id: ServiceId) {
  const lines = Array.filter(
    yield* Services.unpaidLines(id),
    (line) => line.kind === "upgrade" && !Services.isMade(line),
  );
  const { messages } = yield* accountWording;
  yield* Invoices.unbill(lines, messages.invoice.changeWithdrawn);
  return Array.isReadonlyArrayNonEmpty(lines);
});

/** Has a service stay as it is, whether what was to come waits for its payment or for the renewal. */
export const giveUp = Effect.fn("Upgrades.giveUp")(function* (id: ServiceId) {
  const service = yield* Services.serviceOf(id);
  const planned = yield* plannedOf(id);
  if (planned !== undefined && isBilled(planned, service)) return yield* Ledger.refuse("change_billed");
  const wasPlanned = yield* PlannedChanges.giveUp(id);
  const wasOrdered = yield* withdraw(id);
  return wasPlanned || wasOrdered
    ? yield* auditAccount({ _tag: "ChangeWithdrawn", ...(yield* Services.reference(service)) })
    : yield* new NotFound();
});

/**
 * When a service is paid for in full and when it ends after a change. With
 * another product or cycle the number of periods is counted anew, from the one
 * that runs then. The days that another product lasts begin with the change.
 */
const limits = Effect.fnUntraced(function* (
  service: Services.Service,
  { anchorDay, cycle, productId }: Pick<Upgrade, "anchorDay" | "cycle" | "productId">,
  begun: {
    readonly on: CalendarDate.CalendarDate;
    /** The first day after the first period that counts. */
    readonly paidUntil: CalendarDate.CalendarDate | null;
  },
) {
  const isSame = productId === service.productId;
  if (isSame && cycle === service.cycle) return {};
  const old = yield* Services.productOf(service);
  const { periods, termDays } = (yield* Services.productOf({ productId })) ?? { periods: null, termDays: null };
  const completesOn =
    Cycle.isRecurring(cycle) && Predicate.isNotNull(begun.paidUntil) && Predicate.isNotNull(periods)
      ? Cycle.after(cycle, begun.paidUntil, periods - 1, anchorDay)
      : null;
  if (isSame) return { completesOn };
  // A day that staff have chosen stays.
  const isFree = Predicate.isNotNullish(old?.termDays) || Predicate.isNull(service.endsOn);
  return { completesOn, ...(isFree ? yield* Services.lasting(begun.on, termDays) : {}) };
});

/** The same for one that comes with the renewal on a day, whose first period is the one that begins then. */
const limitsFrom = (service: Services.Service, change: Upgrade, on: CalendarDate.CalendarDate) =>
  limits(service, change, {
    on,
    paidUntil: Option.getOrNull(Cycle.next(change.cycle, on, change.anchorDay)),
  });

/** A service as its renewals bill it. */
export type Renewed<S = Services.Service> = S & {
  /** The day from which on it is something else than now. */
  readonly changesOn: CalendarDate.CalendarDate | null;
};

/**
 * Services as they are from their next renewal on. One that gets another plan or term with that is billed for it,
 * although it has the old one until the day comes.
 */
export const asRenewed = Effect.fn("Upgrades.asRenewed")(function* <S extends Services.Service>(
  services: ReadonlyArray<S>,
) {
  const { read } = yield* Database;
  const changes = Array.isReadonlyArrayEmpty(services)
    ? []
    : yield* read.query.upgrades.findMany({
        where: { serviceId: { in: Array.map(services, Struct.get("id")) }, ...isPlanned },
        with: { product: { columns: { ...ofProduct.columns, taxable: true } } },
      });
  return yield* Effect.forEach(
    services,
    Effect.fnUntraced(function* (service) {
      const change = Array.findFirst(changes, ({ serviceId }) => serviceId === service.id);
      if (Option.isNone(change) || Predicate.isNull(change.value.startsOn)) {
        return { ...service, changesOn: null } satisfies Renewed<S>;
      }
      const { product, startsOn, ...upgrade } = change.value;
      return {
        ...service,
        ...Struct.pick(upgrade, ["productId", "cycle", "quantity", "choices", "recurringAmount", "anchorDay"]),
        ...(yield* limitsFrom(service, { ...upgrade, startsOn }, startsOn)),
        product,
        // What was planned for its price is about the plan that it has now.
        planned: null,
        changesOn: startsOn,
      } satisfies Renewed<S>;
    }),
  );
});

/** Keeps what a service costs from now on. No promotion lowers it any more. */
export const agreeOn = Effect.fn("Upgrades.agreeOn")(function* (
  { changesOn, id }: Pick<Renewed, "changesOn" | "id">,
  recurringAmount: Agreed,
) {
  if (Predicate.isNull(changesOn)) return yield* Services.update(id, { promotionId: null, recurringAmount });
  const writer = yield* Writer;
  return yield* writer.update(tables.upgrades).set({ recurringAmount }).where(plannedOn(id));
});

/** Makes a change, once. Answers whether it was made only now. */
const apply = Effect.fnUntraced(function* (id: UpgradeId, end: CalendarDate.CalendarDate | null) {
  const writer = yield* Writer;
  const { today } = yield* Office;
  const { upgrades } = tables;
  const upgrade = yield* first(
    writer
      .update(upgrades)
      .set({ appliedOn: today })
      .where(and(eq(upgrades.id, id), isNull(upgrades.appliedOn)))
      .returning(),
  );
  if (upgrade === undefined) return false;
  const { serviceId, productId, cycle, quantity, choices, recurringAmount, anchorDay, starts, startsOn } = upgrade;
  const service = yield* Services.serviceFrom(serviceId);
  // Only what is paid at once begins a period of its own.
  const isAnew = starts === "paid" && cycle !== service.cycle;
  yield* Stock.takeLast([{ productId, quantity: moreOf(service, upgrade) }]);
  const nextDue = isAnew ? end : service.nextDue;
  const ends = Predicate.isNull(startsOn)
    ? yield* limits(service, upgrade, { on: today, paidUntil: nextDue })
    : yield* limitsFrom(service, upgrade, startsOn);
  yield* Services.update(serviceId, {
    productId,
    cycle,
    quantity,
    choices,
    recurringAmount,
    anchorDay,
    ...(isAnew ? { nextDue, nextInvoice: nextDue } : {}),
    ...ends,
    // What is paid for already may be all that the new plan asks for.
    ...(service.status === "active"
      ? { status: Services.runningStatus({ completesOn: service.completesOn, nextDue, ...ends }) }
      : {}),
  });
  yield* changePlan(serviceId, id);
  yield* mailCustomer(service.customerId, { _tag: "ServiceChanged", serviceId });
  yield* auditAccount({ _tag: "UpgradeApplied", ...(yield* Services.reference(service)) });
  return true;
});

/** Makes a change that is paid for. If that was so before, its service may have been suspended for it since. */
export const paid = Effect.fn("Upgrades.paid")(function* (id: UpgradeId, lines: ReadonlyArray<Invoices.Item>) {
  const [line] = lines;
  if (!(yield* apply(id, line?.periodEnd ?? null))) yield* Services.relieve(lines);
});

/** Makes a change on the day of the renewal with which it comes. */
export const begin = Effect.fn("Upgrades.begin")(function* (id: UpgradeId) {
  yield* apply(id, null);
});

const planOf = (
  { name: product }: Pricing.Product,
  { cycle, quantity }: Pick<Services.Service, "cycle" | "quantity">,
): PlanInOrder => ({ product, cycle, quantity });

/** What a change leads to and what the service is until then, as both are written down. */
const exchangeOf = ({ product: old, service }: Situation, { product, ...wanted }: Priced) => ({
  ...Struct.pick(wanted, ["cycle", "quantity", "choices", "recurringAmount"]),
  productId: product.id,
  previousProductId: old.id,
  previousCycle: service.cycle,
  previousQuantity: service.quantity,
  previousChoices: service.choices,
  previousAmount: service.recurringAmount,
});

/** Writes down a change, which takes the place of any other that waits. */
const enter = Effect.fnUntraced(function* (situation: Situation, wanted: Priced, starts: ChangeStart) {
  const writer = yield* Writer;
  const { service } = situation;
  yield* withdraw(service.id);
  yield* PlannedChanges.giveUp(service.id);
  const { id } = yield* known(
    first(
      writer
        .insert(tables.upgrades)
        .values({
          ...exchangeOf(situation, wanted),
          serviceId: service.id,
          anchorDay: wanted.anchorDay,
          starts,
          startsOn: starts === "renewal" ? service.nextInvoice : null,
          askedBy: columns(yield* Actor).actor,
        })
        .returning({ id: tables.upgrades.id }),
    ),
  );
  return id;
});

/** What a change is called on an invoice or a quote. */
const nameOf = (wording: Effect.Success<typeof accountWording>, { product: old, service }: Situation, wanted: Priced) =>
  named(wording, changeName(wording, { from: planOf(old, service), to: planOf(wanted.product, wanted) }), {
    domain: service.domain,
    quantity: 1,
  });

/** The order for a change that is to be paid, and what its invoice says of it. */
const billed = Effect.fnUntraced(function* (
  situation: Situation,
  { due: asked, period, product, shares }: Priced,
  upgradeId: UpgradeId,
  line: Pick<Tax.Line, "amount" | "taxable"> & { readonly description: string },
) {
  const wording = yield* accountWording;
  const { messages, translate } = wording;
  const { due: total } = yield* invoiced(situation, line.amount, line);
  const placed = yield* Ordering.enter({ upgradeId, total: total.amount });
  return {
    line: {
      ...line,
      kind: "upgrade",
      upgradeId,
      description: during(wording, line.description, period),
      period,
      // What was agreed otherwise does not come about by days.
      parts:
        line.amount === asked
          ? Proration.explained([
              ...Proration.named(translate(product.name), shares.charge),
              ...Array.map(
                Proration.named(messages.invoice.unused(translate(situation.product.name)), shares.credit),
                (share) => ({ ...share, amount: Amount.negate(share.amount) }),
              ),
            ])
          : [],
    } as const,
    orderId: placed.id,
    gateway: situation.service.gateway ?? undefined,
  };
});

/** Orders a change. If it is to be paid it is made when its invoice is, or at once if nothing is due. */
const ordered = Effect.fn("Upgrades.order")(function* (
  serviceId: ServiceId,
  { starts, ...asked }: StaffServiceChange,
  by: ExchangeBy,
) {
  const { today } = yield* Office;
  const service = yield* Services.serviceOf(serviceId);
  yield* Blocks.admitOrder(service.customerId);
  const situation = yield* situationOf(service, by);
  const wanted = yield* price(situation, yield* targetOf(situation, asked.productId), asked, starts);
  const { product, period, due: owed } = wanted;
  const id = yield* enter(situation, wanted, starts);
  if (starts === "renewal" && Predicate.isNotNull(service.nextInvoice)) {
    yield* Ordering.enter({ upgradeId: id, total: Amount.zero, isAccepted: true });
    yield* auditAccount({
      _tag: "ChangePlanned",
      ...(yield* Services.reference(service)),
      startsOn: service.nextInvoice,
    });
    return undefined;
  }
  if (owed <= 0) {
    yield* Ordering.enter({ upgradeId: id, total: Amount.zero, isAccepted: true });
    yield* apply(id, period?.end ?? null);
    const { service: name } = yield* Services.reference(service);
    yield* Ledger.grant(Amount.negate(owed), { _tag: "Downgraded", service: name });
    return undefined;
  }
  const { line, ...invoice } = yield* billed(situation, wanted, id, {
    description: nameOf(yield* accountWording, situation, wanted),
    amount: owed,
    taxable: product.taxable,
  });
  return yield* Invoices.raise({ ...invoice, lines: [line], due: today, announce: true });
});

/** What customers order is made when it is paid. */
export const order = (serviceId: ServiceId, asked: ServiceChange) =>
  ordered(serviceId, { ...asked, starts: "paid" }, "customer");

/** Staff say when it is made. */
export const decide = (serviceId: ServiceId, asked: StaffServiceChange) => ordered(serviceId, asked, "staff");

/** A change as a quote offers it, with what it costs today. Nobody has to accept what costs nothing. */
export const offer = Effect.fn("Upgrades.offer")(function* (serviceId: ServiceId, asked: ServiceChange) {
  const service = yield* Services.serviceOf(serviceId);
  const situation = yield* situationOf(service, "staff");
  const wanted = yield* price(situation, yield* targetOf(situation, asked.productId), asked, "paid");
  if (wanted.due <= 0) return yield* Ledger.refuse("quote_of_change");
  const { recurring } = yield* shown(situation, wanted);
  return {
    name: nameOf(yield* accountWording, situation, wanted),
    recurring,
    due: wanted.due,
    taxable: wanted.product.taxable,
    change: { ...exchangeOf(situation, wanted), serviceId: service.id, previousDue: service.nextDue },
  };
});

type Quoted = typeof tables.quoteChanges.$inferSelect;

/** Whether a service is still what it was when a quote was written for it, and paid for as long. */
const isAsBefore = (service: Services.Service, wished: Quoted) =>
  service.productId === wished.previousProductId &&
  service.cycle === wished.previousCycle &&
  service.quantity === wished.previousQuantity &&
  service.recurringAmount === wished.previousAmount &&
  service.nextDue === wished.previousDue &&
  Equal.equals(HashSet.fromIterable(service.choices), HashSet.fromIterable(wished.previousChoices));

/** Orders the change that an accepted quote offers, at the price of the quote. Gives what the invoice needs. */
export const accepted = Effect.fn("Upgrades.accepted")(function* (wished: Quoted, line: Parameters<typeof billed>[3]) {
  const outdated = Ledger.refuse("quote_outdated");
  if (Predicate.isNull(wished.serviceId)) return yield* outdated;
  // It may be somebody else's by now.
  const service = yield* Effect.catchTag(Services.serviceOf(wished.serviceId), "NotFound", () => outdated);
  if (!isAsBefore(service, wished)) return yield* outdated;
  const situation = yield* situationOf(service, "staff");
  const { recurringAmount } = wished;
  const wanted = yield* price(situation, yield* targetOf(situation, wished.productId), wished, "paid");
  const agreed = { ...wanted, recurringAmount };
  return yield* billed(situation, agreed, yield* enter(situation, agreed, "paid"), line);
});

/**
 * The add-ons that a service can get, with what one of each costs until the service is due. One that does not run, or that
 * is to end, can get none.
 */
export const addonOffers = Effect.fn("Upgrades.addonOffers")(
  function* (id: ServiceId) {
    const { today } = yield* Office;
    const situation = yield* situationOf(yield* Services.serviceOf(id), "customer");
    const { buyer, product, service } = situation;
    const addons = Array.flatMap(yield* Pricing.addonsFor(service, product, buyer), (addon) =>
      Option.match(Pricing.offerIn(addon, service.cycle), {
        onNone: () => [],
        onSome: ({ cycle, fees }) => [{ addon, cycle, fees: Pricing.charged(fees, buyer, addon) }],
      }),
    );
    return yield* Effect.forEach(addons, ({ addon, cycle, fees }) =>
      Effect.gen(function* () {
        const { amount, period } = Pricing.join(service, cycle, today).first(fees.price);
        const { due: atOnce } = yield* invoiced(situation, Amount.sum(amount, fees.setup), addon);
        return {
          ...Struct.pick(addon, ["id", "name", "description", "quantities", "stock"]),
          cycle,
          recurring: yield* accountMoney(Cycle.isRecurring(cycle) ? fees.price : Amount.zero),
          due: atOnce,
          period: period ?? null,
        } satisfies AddonOffer;
      }),
    );
  },
  Effect.catchTag("Refused", () => Effect.succeed([])),
);
