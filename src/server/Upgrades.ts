/**
 * Changes of plan, cycle and options of running services, and add-ons for
 * them.
 *
 * A change is priced for the time that is paid for: the new plan costs what
 * is left of that time at its price, less what is left of it at the old one.
 * So nothing changes while a renewal is unpaid, and raising a renewal
 * withdraws a change that nobody has paid for.
 */
import { and, eq, gt, inArray, sql } from "drizzle-orm";
import { Array, Effect, Equal, HashSet, Option, pipe, Predicate, Struct } from "effect";

import * as Amount from "#domain/Amount";
import type * as CalendarDate from "#domain/CalendarDate";
import type { Choices } from "#domain/Choice";
import * as Cycle from "#domain/Cycle";
import { agree, charged, due } from "#domain/Discount";
import type { AddonId, ProductId, ServiceId, UpgradeId } from "#domain/Ids";
import { pageOf, size } from "#domain/Page";
import * as Proration from "#domain/Proration";
import * as Tax from "#domain/Tax";
import type { Taxation } from "#domain/TaxRules";
import type {
  AddonOffer,
  ChangeQuote,
  ServiceChange,
  ServiceOption,
  StaffUpgradeEntry,
  StaffUpgradeFilter,
  UpgradeFilter,
} from "#domain/Upgrades";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, given } from "./database/Search.ts";
import * as Invoices from "./Invoices.ts";
import { changePlan } from "./Jobs.ts";
import * as Ledger from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import { Account, accountMoney, accountWording, auditAccount, first, known, Office } from "./Operation.ts";
import * as Pricing from "./Pricing.ts";
import { ofInvoice, ofPayer, ofProduct, payerFrom } from "./Reference.ts";
import * as Services from "./Services.ts";
import * as Taxes from "./Taxes.ts";

/** Refuses a change of a service that is not running, about to end or not paid for. */
export const requireChangeable = Effect.fnUntraced(function* (service: Services.Service) {
  const { read } = yield* Database;
  if (service.status !== "active") return yield* Ledger.refuse("service_not_active");
  const request = yield* read.query.cancelRequests.findFirst({ where: { serviceId: service.id, done: false } });
  if (request !== undefined) return yield* Ledger.refuse("cancel_requests_one_open");
  const unpaid = yield* Services.unpaidLines(service.id);
  return Array.some(unpaid, ({ kind }) => kind === "service")
    ? yield* Ledger.refuse("invoice_renewal_exists")
    : undefined;
});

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
  readonly buyer: Pricing.Buyer;
  readonly renewal: number;
}

const situationOf = Effect.fnUntraced(function* (service: Services.Service) {
  const { customer } = yield* Account;
  yield* requireChangeable(service);
  return {
    service,
    product: yield* known(Pricing.findProduct(service.productId, customer.currency)),
    buyer: yield* Pricing.buyerOf(customer),
    renewal: yield* nextRenewal(service.id),
  } satisfies Situation;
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

/**
 * What a change costs now and from then on. A negative `due` is what the
 * customer gets back as credit.
 */
const price = Effect.fn("Upgrades.price")(function* (
  { service, product: old, buyer, renewal }: Situation,
  product: Pricing.Product,
  wanted: Pick<ServiceChange, "choices" | "cycle">,
) {
  const { settings, today } = yield* Office;
  const isSame = product.id === old.id;
  if (!isSame && product.retired) return yield* Ledger.refuse("product_not_available");
  if (!isSame && product.stock === 0) return yield* Ledger.refuse("products_in_stock");
  const listed = yield* Pricing.list(product, buyer, wanted.cycle, wanted.choices, service.choices);
  const { cycle, choices } = listed;
  const isUnchanged =
    isSame &&
    cycle === service.cycle &&
    Equal.equals(HashSet.fromIterable(choices), HashSet.fromIterable(service.choices));
  if (isUnchanged) return yield* Ledger.refuse("upgrade_changes_nothing");
  if ((cycle === "onetime") !== (service.cycle === "onetime")) return yield* Ledger.refuse("upgrade_not_offered");

  const { price: full } = yield* Pricing.renewalOf(service.promotionId, product, listed, renewal);
  const recurring = charged(full, buyer.terms, product);
  const before = due(service.recurringAmount, buyer.terms, old);
  const remaining = (amount: Amount.Amount): Amount.Amount =>
    Cycle.isRecurring(service.cycle) && Predicate.isNotNull(service.nextDue)
      ? Proration.remaining(amount, service.cycle, service.nextDue, service.anchorDay, today)
      : Amount.zero;
  const begun = Pricing.begin(product, cycle, today);
  const { credit, charge, period } =
    cycle !== service.cycle
      ? { credit: remaining(before), ...settled(begun.first(recurring)) }
      : cycle === "onetime"
        ? {
            credit: Pricing.charged(
              (yield* Pricing.list(old, buyer, service.cycle, service.choices, service.choices)).fees,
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
const invoiced = ({ buyer }: Situation, amount: Amount.Amount, { taxable }: { readonly taxable: boolean }) =>
  accountMoney(Tax.compute(buyer.taxes, [{ amount, taxable }]).total);

/** What a customer sees of a change. */
const shown = Effect.fnUntraced(function* (situation: Situation, priced: Priced) {
  return {
    ...Struct.pick(priced, ["cycle", "choices", "labels"]),
    product: Struct.pick(priced.product, ["id", "name"]),
    recurring: yield* accountMoney(due(priced.recurringAmount, situation.buyer.terms, priced.product)),
    credit: yield* accountMoney(priced.credit),
    charge: yield* accountMoney(priced.charge),
    due: yield* invoiced(situation, priced.due, priced.product),
    period: priced.period ?? null,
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

/** The options of the plan of a service. What it has already stays on offer, although others cannot get it any more. */
export const options = Effect.fn("Upgrades.options")(function* (id: ServiceId) {
  const { currency, customer } = yield* Account;
  const service = yield* Services.serviceOf(id);
  const product = yield* known(Pricing.findProduct(service.productId, customer.currency));
  const buyer = yield* Pricing.buyerOf(customer);
  const has = HashSet.fromIterable(Array.map(service.choices, Struct.get("value")));
  return pipe(
    Array.flatMap(product.optionGroups, Struct.get("options")),
    Array.map(({ hidden, values, ...option }) => {
      const offered = Array.map(
        Array.filter(values, (value) => HashSet.has(has, value.id) || !(hidden || value.hidden)),
        ({ name, prices, ...value }) => {
          const fees = Option.getOrElse(Pricing.feesIn(prices, service.cycle), () => Pricing.free);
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
});

/** Prices every plan and cycle that a service can be changed to, its own plan first. */
export const offers = Effect.fn("Upgrades.offers")(function* (id: ServiceId) {
  const situation = yield* situationOf(yield* Services.serviceOf(id));
  const { product, service } = situation;
  const products = yield* Effect.forEach([product.id, ...Array.map(product.upgrades, Struct.get("id"))], (target) =>
    targetOf(situation, target),
  );
  const priced = yield* Effect.forEach(
    Array.flatMap(products, (target) =>
      Array.map(target.payType === "recurring" ? Cycle.Recurring.literals : [target.payType], (cycle) => ({
        target,
        cycle,
      })),
    ),
    // What is refused is the plan as it is, or not possible from here.
    ({ target, cycle }) =>
      price(situation, target, { cycle, choices: choicesIn(target, service.choices) }).pipe(
        Effect.flatMap((change) => shown(situation, change)),
        Effect.asSome,
        Effect.catchTag("Refused", () => Effect.succeedNone),
      ),
  );
  return Array.getSomes(priced);
});

/** Withdraws the changes of a service that wait for payment. */
export const withdraw = Effect.fn("Upgrades.withdraw")(function* (id: ServiceId) {
  const lines = yield* Services.unpaidLines(id);
  const { messages } = yield* accountWording;
  yield* Invoices.unbill(
    Array.filter(lines, ({ kind }) => kind === "upgrade"),
    messages.invoice.changeWithdrawn,
  );
});

/** Makes a change, once. */
export const apply = Effect.fn("Upgrades.apply")(function* (id: UpgradeId, period: Cycle.Period | undefined) {
  const writer = yield* Writer;
  const { upgrades } = tables;
  const upgrade = yield* first(
    writer
      .update(upgrades)
      .set({ applied: true })
      .where(and(eq(upgrades.id, id), eq(upgrades.applied, false)))
      .returning(),
  );
  if (upgrade === undefined) return;
  const { serviceId, productId, cycle, choices, recurringAmount, anchorDay } = upgrade;
  const service = yield* Services.serviceFrom(serviceId);
  const end = period?.end ?? null;
  yield* Services.update(serviceId, {
    productId,
    cycle,
    choices,
    recurringAmount,
    anchorDay,
    ...(cycle === service.cycle ? {} : { nextDue: end, nextInvoice: end }),
  });
  yield* changePlan(serviceId, id);
  yield* auditAccount({ _tag: "UpgradeApplied", ...(yield* Services.reference(service)) });
});

const describe = Effect.fnUntraced(function* (service: Services.Service, old: Pricing.Product, to: Priced) {
  const wording = yield* accountWording;
  const { invoice, vocabulary } = wording.messages;
  const name = (product: Pricing.Product, cycle: Cycle.Cycle) =>
    to.cycle === service.cycle
      ? wording.translate(product.name)
      : `${wording.translate(product.name)}, ${vocabulary.cycle[cycle]}`;
  const what =
    to.product.id === old.id && to.cycle === service.cycle
      ? invoice.changedOptions(wording.translate(old.name))
      : invoice.change(name(old, service.cycle), name(to.product, to.cycle));
  return Pricing.during(wording, Pricing.named(wording, what, service.domain), to.period);
});

/** Orders a change. It is made when its invoice is paid, or at once if nothing is due. */
export const order = Effect.fn("Upgrades.order")(function* (serviceId: ServiceId, change: ServiceChange) {
  const writer = yield* Writer;
  const { today } = yield* Office;
  const service = yield* Services.serviceOf(serviceId);
  yield* Limits.allowOrder(service.customerId);
  const situation = yield* situationOf(service);
  const wanted = yield* price(situation, yield* targetOf(situation, change.productId), change);
  yield* withdraw(service.id);
  const { product, cycle, choices, recurringAmount, anchorDay, period, due: owed } = wanted;
  const { id } = yield* known(
    first(
      writer
        .insert(tables.upgrades)
        .values({ serviceId: service.id, productId: product.id, cycle, choices, recurringAmount, anchorDay })
        .returning({ id: tables.upgrades.id }),
    ),
  );
  if (owed <= 0) {
    yield* apply(id, period);
    const { service: name } = yield* Services.reference(service);
    yield* Ledger.grant(Amount.negate(owed), { _tag: "Downgraded", service: name });
    return undefined;
  }
  const description = yield* describe(service, situation.product, wanted);
  return yield* Invoices.raise({
    lines: [{ kind: "upgrade", upgradeId: id, description, amount: owed, taxable: product.taxable, period }],
    due: today,
    announce: true,
  });
});

/** The add-ons that a running service can get, with what each costs until the service is due. */
const addonOffersIn = Effect.fnUntraced(function* ({ buyer, service, product }: Situation) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const had = yield* read.query.serviceAddons.findMany({
    columns: { addonId: true },
    where: { serviceId: service.id, status: { in: ["pending", "active", "suspended"] } },
  });
  const ids = HashSet.fromIterable(Array.map(had, Struct.get("addonId")));
  return pipe(
    product.addons,
    Array.filter(({ id }) => !HashSet.has(ids, id)),
    Array.map((addon) =>
      Option.map(Pricing.addonPrice(addon, service.cycle), ({ cycle, fees }) => {
        const isRecurring = Cycle.isRecurring(cycle);
        const { nextDue } = service;
        const { price: each, setup } = Pricing.charged(fees, buyer, addon);
        return {
          addon,
          cycle,
          recurringAmount: agree(isRecurring ? fees.price : Amount.zero),
          now: Amount.sum(
            isRecurring && Predicate.isNotNull(nextDue)
              ? Proration.remaining(each, cycle, nextDue, service.anchorDay, today)
              : isRecurring
                ? Amount.zero
                : each,
            setup,
          ),
          period:
            isRecurring && Predicate.isNotNull(nextDue) && nextDue > today ? { start: today, end: nextDue } : undefined,
        };
      }),
    ),
    Array.getSomes,
  );
});

export const addonOffers = Effect.fn("Upgrades.addonOffers")(function* (id: ServiceId) {
  const situation = yield* situationOf(yield* Services.serviceOf(id));
  const offered = yield* addonOffersIn(situation);
  return yield* Effect.forEach(offered, ({ addon, cycle, now, period, recurringAmount }) =>
    Effect.gen(function* () {
      return {
        ...Struct.pick(addon, ["id", "name", "description"]),
        cycle,
        recurring: yield* accountMoney(due(recurringAmount, situation.buyer.terms, addon)),
        due: yield* invoiced(situation, now, addon),
        period: period ?? null,
      } satisfies AddonOffer;
    }),
  );
});

/** Adds an add-on to a running service. It is billed until the service is due, and together with it from then on. */
export const orderAddon = Effect.fn("Upgrades.orderAddon")(function* (id: ServiceId, addonId: AddonId) {
  const writer = yield* Writer;
  const { today } = yield* Office;
  const wording = yield* accountWording;
  const service = yield* Services.serviceOf(id);
  yield* Limits.allowOrder(service.customerId);
  const offered = yield* addonOffersIn(yield* situationOf(service));
  const offer = Array.findFirst(offered, ({ addon }) => addon.id === addonId);
  if (Option.isNone(offer)) return yield* Ledger.refuse("addon_not_offered");
  const { addon, cycle, now, period, recurringAmount } = offer.value;
  const begins = Cycle.isRecurring(cycle) ? today : null;
  const { id: serviceAddonId } = yield* known(
    first(
      writer
        .insert(tables.serviceAddons)
        .values({
          serviceId: id,
          addonId,
          name: addon.name,
          cycle,
          firstAmount: now,
          recurringAmount,
          taxable: addon.taxable,
          anchorDay: service.anchorDay,
          registeredOn: today,
          nextDue: begins,
          nextInvoice: period?.end ?? begins,
        })
        .returning({ id: tables.serviceAddons.id }),
    ),
  );
  const name = wording.translate(addon.name);
  yield* auditAccount({ _tag: "AddonOrdered", ...(yield* Services.reference(service)), addon: name });
  return yield* Invoices.raise({
    lines: [
      {
        kind: "addon",
        serviceAddonId,
        description: Pricing.during(wording, Pricing.named(wording, name, service.domain), period),
        amount: now,
        taxable: addon.taxable,
        period,
      },
    ],
    due: today,
    announce: true,
  });
});

const select = Effect.fnUntraced(function* ({ before, customerId, serviceId }: StaffUpgradeFilter) {
  const { read } = yield* Database;
  return yield* read.query.upgrades.findMany({
    where: {
      id: after(before),
      serviceId: given(serviceId),
      service: given(customerId === undefined ? undefined : { customerId }),
    },
    columns: { id: true, cycle: true, recurringAmount: true, applied: true, createdAt: true },
    with: {
      product: { columns: { ...ofProduct.columns, taxable: true } },
      service: { columns: { id: true, domain: true }, with: { product: ofProduct, customer: ofPayer } },
      lines: { columns: {}, with: { invoice: ofInvoice }, limit: 1 },
    },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
});

type Found = Effect.Success<ReturnType<typeof select>>[number];

const entryOf =
  (taxation: Taxation) =>
  ({ product, recurringAmount, lines, service, ...upgrade }: Found): StaffUpgradeEntry => {
    const { id, domain, customer: payer, product: before } = service;
    const { customer, due: dueOf } = payerFrom(payer, taxation);
    return {
      ...upgrade,
      product: Struct.pick(product, ["id", "name"]),
      service: { id, domain, product: before.name },
      recurring: dueOf(recurringAmount, product),
      invoice: lines[0]?.invoice ?? null,
      customer,
    };
  };

/** The changes that were ordered, the newest first. */
export const staffList = Effect.fn("Upgrades.staffList")(function* (filter: StaffUpgradeFilter) {
  return pageOf(Array.map(yield* select(filter), entryOf(yield* Taxes.now)));
});

/** The changes that were ordered in the account, the newest first. */
export const list = Effect.fn("Upgrades.list")(function* (filter: UpgradeFilter) {
  const { customer } = yield* Account;
  const entries = Array.map(yield* select({ ...filter, customerId: customer.id }), entryOf(yield* Taxes.now));
  return pageOf(Array.map(entries, Struct.omit(["customer"])));
});
