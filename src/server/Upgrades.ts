/**
 * Changes of plan, cycle, quantity and options of running services, and what
 * add-ons they can get.
 *
 * A change is priced for the time that is paid for: the new plan costs what
 * is left of that time at its price, less what is left of it at the old one.
 * So nothing changes while a renewal is unpaid, and raising a renewal
 * withdraws a change that nobody has paid for.
 */
import { and, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { Array, Effect, Equal, HashSet, Option, pipe, Predicate, Struct } from "effect";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import type { Choices } from "#domain/Choice";
import * as Cycle from "#domain/Cycle";
import { agree, charged, due } from "#domain/Discount";
import type { ProductId, ServiceId, UpgradeId } from "#domain/Ids";
import type { Currency } from "#domain/Money";
import type { PlanInOrder } from "#domain/Orders";
import { pageOf, size } from "#domain/Page";
import * as Proration from "#domain/Proration";
import * as Tax from "#domain/Tax";
import type { Taxation } from "#domain/TaxRules";
import type {
  AddonOffer,
  ChangeQuote,
  PlanOffer,
  ServiceChange,
  ServiceOption,
  StaffUpgradeEntry,
  StaffUpgradeFilter,
} from "#domain/Upgrades";
import { isSold } from "#domain/Vocabulary";
import { during, named } from "#localization/Counted";
import { changeName } from "#localization/Ordered";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, given } from "./database/Search.ts";
import * as Invoices from "./Invoices.ts";
import { changePlan, mailCustomer } from "./Jobs.ts";
import * as Ledger from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import { Account, accountMoney, accountWording, auditAccount, first, known, Office } from "./Operation.ts";
import * as Ordering from "./Ordering.ts";
import * as Pricing from "./Pricing.ts";
import { ofInvoice, ofPayer, ofProduct, ofService, payerFrom, serviceName } from "./Reference.ts";
import * as Services from "./Services.ts";
import * as Stock from "./Stock.ts";
import * as Taxes from "./Taxes.ts";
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
const paidAhead = Effect.fnUntraced(function* (id: ServiceId, today: CalendarDate.CalendarDate) {
  const { read } = yield* Database;
  const { invoiceItems: items, invoices, upgrades } = tables;
  const isOf = [
    and(eq(items.serviceId, id), inArray(items.kind, ["service", "promo"])),
    inArray(items.upgradeId, read.select({ id: upgrades.id }).from(upgrades).where(eq(upgrades.serviceId, id))),
  ];
  const lines = yield* Effect.forEach(isOf, (condition) =>
    read
      .select({
        amount: sql<Amount.Amount>`${items.amount} - ${items.credited}`.mapWith(items.amount),
        start: items.periodStart,
        end: items.periodEnd,
      })
      .from(items)
      .innerJoin(invoices, eq(invoices.id, items.invoiceId))
      .where(and(eq(invoices.status, "paid"), eq(items.standing, "billed"), gt(items.periodEnd, today), condition)),
  );
  return Amount.sumAll(
    Array.map(Array.flatten(lines), ({ amount, start, end }) =>
      start === null || end === null ? Amount.zero : Proration.since(amount, { start, end }, today),
    ),
  );
});

interface Situation {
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

const situationOf = Effect.fnUntraced(function* (service: Services.Service) {
  const { customer } = yield* Account;
  yield* Services.requireChangeable(service);
  return {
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
  const listed = yield* Pricing.list(product, yield* Pricing.buyerOf(customer), {
    cycle,
    choices,
    quantity,
    has: choices,
  });
  const renewal = yield* Pricing.renewalOf(service.promotionId, product, listed, yield* nextRenewal(service.id));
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

const settled = ({ amount, period }: ReturnType<ReturnType<typeof Pricing.begin>["first"]>) => ({
  charge: amount,
  period,
});

/** How many more of a product a service has after a change. */
const moreOf = (
  service: Pick<Services.Service, "productId" | "quantity">,
  to: { readonly productId: ProductId; readonly quantity: number },
) => Math.max(0, to.quantity - (to.productId === service.productId ? service.quantity : 0));

/**
 * What a change costs now and from then on. A negative `due` is what the
 * customer gets back as credit.
 */
const price = Effect.fn("Upgrades.price")(function* (
  { service, product: old, parent, buyer, renewal }: Situation,
  product: Pricing.Product,
  wanted: Pick<ServiceChange, "choices" | "cycle" | "quantity">,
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

  const { price: full } = yield* Pricing.renewalOf(service.promotionId, product, listed, renewal);
  const recurring = charged(full, buyer.terms, product);
  const before = due(service.recurringAmount, buyer.terms, old);
  const remaining = (amount: Amount.Amount): Amount.Amount =>
    Cycle.isRecurring(service.cycle) && Predicate.isNotNull(service.nextDue)
      ? Proration.remaining(amount, service.cycle, service.nextDue, service.anchorDay, today)
      : Amount.zero;
  const begun = parent === undefined ? Pricing.begin(product, buyer, cycle, today) : Pricing.join(parent, cycle, today);
  const { credit, charge, period } =
    cycle !== service.cycle
      ? { credit: remaining(before), ...settled(begun.first(recurring)) }
      : cycle === "onetime"
        ? {
            credit: Pricing.charged(
              (yield* Pricing.list(old, buyer, { ...service, has: service.choices })).fees,
              buyer,
              old,
            ).price,
            charge: recurring,
            period: undefined,
          }
        : {
            credit: remaining(before),
            charge: remaining(recurring),
            period:
              Predicate.isNotNull(service.nextDue) && service.nextDue > today
                ? { start: today, end: service.nextDue }
                : undefined,
          };
  const quote = {
    product,
    cycle,
    quantity,
    choices,
    labels: listed.labels,
    recurringAmount: agree(Cycle.isRecurring(cycle) ? full : Amount.zero),
    anchorDay: cycle === service.cycle ? service.anchorDay : begun.anchorDay,
    period,
    credit,
    charge,
  };
  const owed = Amount.subtract(charge, credit);
  if (owed >= 0) return { ...quote, due: owed };
  if (!settings.creditDowngrades) {
    return cycle === service.cycle ? { ...quote, due: Amount.zero } : yield* Ledger.refuse("upgrade_paid_ahead");
  }
  const refundable = Amount.subtract(yield* paidAhead(service.id, today), charge);
  return { ...quote, due: Amount.negate(Amount.max(Amount.zero, Amount.min(Amount.negate(owed), refundable))) };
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

/** What a customer sees of a change. */
const shown = Effect.fnUntraced(function* (situation: Situation, priced: Priced) {
  return {
    ...Struct.pick(priced, ["cycle", "quantity", "choices", "labels"]),
    product: Struct.pick(priced.product, ["id", "name"]),
    recurring: yield* accountMoney(due(priced.recurringAmount, situation.buyer.terms, priced.product)),
    credit: yield* accountMoney(priced.credit),
    charge: yield* accountMoney(priced.charge),
    ...(yield* invoiced(situation, priced.due, priced.product)),
    period: priced.period ?? null,
    usage: yield* UsagePrices.offersFor(priced.product, situation.buyer),
  } satisfies ChangeQuote;
});

const targetOf = Effect.fnUntraced(function* ({ product, buyer }: Situation, id: ProductId) {
  if (id === product.id) return product;
  return Array.some(product.upgrades, (upgrade) => upgrade.id === id)
    ? yield* known(Pricing.findProduct(id, buyer.currency))
    : yield* Ledger.refuse("upgrade_not_offered");
});

/** Prices a change without making it. */
export const quote = Effect.fn("Upgrades.quote")(function* (id: ServiceId, change: ServiceChange) {
  const situation = yield* situationOf(yield* Services.serviceOf(id));
  return yield* shown(situation, yield* price(situation, yield* targetOf(situation, change.productId), change));
});

/** The options that a product has for somebody in a cycle. */
export const optionsIn = (
  product: Pricing.Product,
  cycle: Cycle.Cycle,
  buyer: Pricing.Buyer,
  currency: Currency,
  choices: Choices = [],
): ReadonlyArray<ServiceOption> => {
  const has = HashSet.fromIterable(Array.map(choices, Struct.get("value")));
  return pipe(
    Array.flatMap(product.optionGroups, Struct.get("options")),
    Array.map(({ hidden, values, ...option }) => {
      const offered = Array.map(
        Array.filter(values, (value) => buyer.seesHidden || HashSet.has(has, value.id) || !(hidden || value.hidden)),
        ({ name, prices, ...value }) => {
          const fees = Option.getOrElse(Pricing.feesIn(prices, cycle), () => Pricing.free);
          const { price: amount } = Pricing.charged(fees, buyer, product);
          return { id: value.id, name, price: { amount, currency: Struct.pick(currency, ["code", "decimals"]) } };
        },
      );
      return Array.isReadonlyArrayNonEmpty(offered)
        ? Option.some<ServiceOption>({
            ...Struct.pick(option, ["id", "name", "kind", "minimum", "maximum"]),
            values: offered,
          })
        : Option.none();
    }),
    Array.getSomes,
  );
};

/** The options of the plan of a service. What it has already stays on offer, although others cannot get it any more. */
export const options = Effect.fn("Upgrades.options")(function* (id: ServiceId) {
  const { currency, customer } = yield* Account;
  const service = yield* Services.serviceOf(id);
  const product = yield* productOf(service);
  const buyer = yield* Pricing.buyerOf(customer);
  return optionsIn(product, service.cycle, buyer, Struct.pick(currency, ["code", "decimals"]), service.choices);
});

/** The plans that a service has or can have, in each cycle that they may have, its own plan first. */
const reachable = Effect.fnUntraced(function* (situation: Situation) {
  const { product, service } = situation;
  const products = yield* Effect.forEach([product.id, ...Array.map(product.upgrades, Struct.get("id"))], (target) =>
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

/** Prices every plan and cycle that a service can be changed to, its own plan first. */
export const offers = Effect.fn("Upgrades.offers")(function* (id: ServiceId) {
  const situation = yield* situationOf(yield* Services.serviceOf(id));
  const priced = yield* Effect.forEach(
    yield* reachable(situation),
    // What is refused is the plan as it is, or not possible from here.
    ({ target, ...wanted }) =>
      price(situation, target, wanted).pipe(
        Effect.flatMap((change) => shown(situation, change)),
        Effect.asSome,
        Effect.catchTag("Refused", () => Effect.succeedNone),
      ),
  );
  return Array.getSomes(priced);
});

/** What a service has and can have instead, with the options of each. */
export const plans = Effect.fn("Upgrades.plans")(function* (id: ServiceId) {
  const { currency } = yield* Account;
  const situation = yield* situationOf(yield* Services.serviceOf(id));
  const { buyer, product, service } = situation;
  const shownIn = Struct.pick(currency, ["code", "decimals"]);
  const offered = yield* Effect.forEach(yield* reachable(situation), ({ target, ...wanted }) =>
    Effect.gen(function* () {
      const isNow = target.id === product.id && wanted.cycle === service.cycle;
      const { recurringAmount } = isNow ? service : yield* price(situation, target, wanted);
      return Option.some<PlanOffer>({
        product: Struct.pick(target, ["id", "name"]),
        cycle: wanted.cycle,
        quantities: target.quantities,
        recurring: { amount: due(recurringAmount, buyer.terms, target), currency: shownIn },
        choices: wanted.choices,
        options: optionsIn(target, wanted.cycle, buyer, shownIn, service.choices),
      });
    }).pipe(Effect.catchTag("Refused", () => Effect.succeedNone)),
  );
  return Array.getSomes(offered);
});

/** Withdraws the changes of a service that wait for payment. One that was made stays, and is owed for. */
export const withdraw = Effect.fn("Upgrades.withdraw")(function* (id: ServiceId) {
  const lines = yield* Services.unpaidLines(id);
  const { messages } = yield* accountWording;
  yield* Invoices.unbill(
    Array.filter(lines, (line) => line.kind === "upgrade" && !Services.isMade(line)),
    messages.invoice.changeWithdrawn,
  );
});

/**
 * When a service is paid for in full and when it ends after a change. With
 * another product or cycle the number of periods is counted anew, from the one
 * that runs. The days that another product lasts begin today.
 */
const limits = Effect.fnUntraced(function* (
  service: Services.Service,
  { anchorDay, cycle, productId }: Pick<typeof tables.upgrades.$inferSelect, "anchorDay" | "cycle" | "productId">,
  paidUntil: CalendarDate.CalendarDate | null,
) {
  const { today } = yield* Office;
  const isSame = productId === service.productId;
  if (isSame && cycle === service.cycle) return {};
  const old = yield* Services.productOf(service);
  const { periods, termDays } = (yield* Services.productOf({ productId })) ?? { periods: null, termDays: null };
  const completesOn =
    Cycle.isRecurring(cycle) && Predicate.isNotNull(paidUntil) && Predicate.isNotNull(periods)
      ? Cycle.after(cycle, paidUntil, periods - 1, anchorDay)
      : null;
  if (isSame) return { completesOn };
  // A day that staff have chosen stays.
  const isFree = Predicate.isNotNullish(old?.termDays) || Predicate.isNull(service.endsOn);
  const endsOn = Predicate.isNull(termDays) ? null : CalendarDate.addDays(today, termDays);
  return { completesOn, ...(isFree ? { endsOn } : {}) };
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
  const { serviceId, productId, cycle, quantity, choices, recurringAmount, anchorDay } = upgrade;
  const service = yield* Services.serviceFrom(serviceId);
  yield* Stock.takeLast([{ productId, quantity: moreOf(service, upgrade) }]);
  yield* Services.update(serviceId, {
    productId,
    cycle,
    quantity,
    choices,
    recurringAmount,
    anchorDay,
    ...(cycle === service.cycle ? {} : { nextDue: end, nextInvoice: end }),
    ...(yield* limits(service, upgrade, cycle === service.cycle ? service.nextDue : end)),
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

const planOf = (
  { name: product }: Pricing.Product,
  { cycle, quantity }: Pick<Services.Service, "cycle" | "quantity">,
): PlanInOrder => ({ product, cycle, quantity });

/** Orders a change. It is made when its invoice is paid, or at once if nothing is due. */
export const order = Effect.fn("Upgrades.order")(function* (serviceId: ServiceId, asked: ServiceChange) {
  const writer = yield* Writer;
  const { today } = yield* Office;
  const service = yield* Services.serviceOf(serviceId);
  yield* Limits.allowOrder(service.customerId);
  const situation = yield* situationOf(service);
  const wanted = yield* price(situation, yield* targetOf(situation, asked.productId), asked);
  yield* withdraw(service.id);
  const { product, period, due: owed } = wanted;
  const change = { from: planOf(situation.product, service), to: planOf(product, wanted) };
  const { id } = yield* known(
    first(
      writer
        .insert(tables.upgrades)
        .values({
          ...Struct.pick(wanted, ["cycle", "quantity", "choices", "recurringAmount", "anchorDay"]),
          serviceId: service.id,
          productId: product.id,
          previousProductId: situation.product.id,
          previousCycle: service.cycle,
          previousQuantity: service.quantity,
        })
        .returning({ id: tables.upgrades.id }),
    ),
  );
  if (owed <= 0) {
    yield* Ordering.enter({ upgradeId: id, total: Amount.zero, status: "active" });
    yield* apply(id, period?.end ?? null);
    const { service: name } = yield* Services.reference(service);
    yield* Ledger.grant(Amount.negate(owed), { _tag: "Downgraded", service: name });
    return undefined;
  }
  const wording = yield* accountWording;
  const description = during(
    wording,
    named(wording, changeName(wording, change), { domain: service.domain, quantity: 1 }),
    period,
  );
  const { due: total } = yield* invoiced(situation, owed, product);
  const placed = yield* Ordering.enter({ upgradeId: id, total: total.amount });
  return yield* Invoices.raise({
    lines: [{ kind: "upgrade", upgradeId: id, description, amount: owed, taxable: product.taxable, period }],
    due: today,
    orderId: placed.id,
    gateway: service.gateway ?? undefined,
    announce: true,
  });
});

/**
 * The add-ons that a service can get, with what one of each costs until the service is due. One that does not run, or that
 * is to end, can get none.
 */
export const addonOffers = Effect.fn("Upgrades.addonOffers")(
  function* (id: ServiceId) {
    const { today } = yield* Office;
    const situation = yield* situationOf(yield* Services.serviceOf(id));
    const { buyer, product, service } = situation;
    const offered = Array.flatMap(yield* Pricing.addonsFor(service, product, buyer), (addon) =>
      Option.match(Pricing.offerIn(addon, service.cycle), {
        onNone: () => [],
        onSome: ({ cycle, fees }) => [{ addon, cycle, fees: Pricing.charged(fees, buyer, addon) }],
      }),
    );
    return yield* Effect.forEach(offered, ({ addon, cycle, fees }) =>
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

const select = Effect.fnUntraced(function* ({ before, customerId, serviceId }: StaffUpgradeFilter) {
  const { read } = yield* Database;
  return yield* read.query.upgrades.findMany({
    where: {
      id: after(before),
      serviceId: given(serviceId),
      service: given(customerId === undefined ? undefined : { customerId }),
    },
    columns: { id: true, cycle: true, recurringAmount: true, appliedOn: true, createdAt: true },
    with: {
      product: { columns: { ...ofProduct.columns, taxable: true } },
      service: { ...ofService, with: { ...ofService.with, customer: ofPayer } },
      // A customer who has taken over the service does not see what another one was billed.
      lines: {
        columns: {},
        where: { invoice: { customerId: given(customerId) } },
        with: { invoice: ofInvoice },
        limit: 1,
      },
    },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
});

type Found = Effect.Success<ReturnType<typeof select>>[number];

const entryOf =
  (taxation: Taxation) =>
  ({
    product,
    recurringAmount,
    lines,
    service: { customer: payer, ...service },
    ...upgrade
  }: Found): StaffUpgradeEntry => {
    const { customer, due: dueOf } = payerFrom(payer, taxation);
    return {
      ...upgrade,
      product: Struct.pick(product, ["id", "name"]),
      service: serviceName(service),
      recurring: dueOf(recurringAmount, product),
      invoice: lines[0]?.invoice ?? null,
      customer,
    };
  };

/** The changes that were ordered, the newest first. */
export const staffList = Effect.fn("Upgrades.staffList")(function* (filter: StaffUpgradeFilter) {
  return pageOf(Array.map(yield* select(filter), entryOf(yield* Taxes.now)));
});
