/**
 * What products, options, add-ons and domains cost someone. Nothing is
 * changed here, and a quote and the order that follows from it are priced by
 * the same functions.
 */
import { and, eq, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  Array,
  DateTime,
  Effect,
  HashMap,
  HashSet,
  Number,
  Option,
  pipe,
  Predicate,
  Record,
  Result,
  Struct,
} from "effect";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import type { CartAddon, CartDomain, CartProduct } from "#domain/Cart";
import type { Choice, Choices } from "#domain/Choice";
import * as Cycle from "#domain/Cycle";
import * as Discount from "#domain/Discount";
import { Refused } from "#domain/Errors";
import { type DomainFees, type DomainPrices, fits, type LateTerm, usualPeriods } from "#domain/Extensions";
import type { CustomerGroupId, CustomerId, OptionValueId, ProductId, ServiceId } from "#domain/Ids";
import { canHave, type RegistrarName } from "#domain/Modules";
import { isWithin, rangeFrom } from "#domain/Options";
import type { PromotionCode } from "#domain/Promotions";
import * as Proration from "#domain/Proration";
import type { OwnDomainFees } from "#domain/Selling";
import type { Settings } from "#domain/Settings";
import * as Tax from "#domain/Tax";
import { type CurrencyCode, type Extension, extensionOf, type HostName, isInternational } from "#domain/Text";
import { DomainExtra, isBilledService, isSold, OpenServiceStatus, SoldProductStatus } from "#domain/Vocabulary";
import { during, named } from "#localization/Counted";
import { quantityText } from "#localization/Measures";

import { Database, type Failure, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Search from "./database/Search.ts";
import type { Content } from "./Invoices.ts";
import { refuse } from "./Ledger.ts";
import { first, known, Office } from "./Operation.ts";
import { abilitiesOf, registrarOf } from "./plugins/Registry.ts";
import * as Premiums from "./Premiums.ts";
import { standing } from "./Promotions.ts";
import * as Reach from "./Reach.ts";
import * as Services from "./Services.ts";
import * as Stock from "./Stock.ts";
import * as Taxes from "./Taxes.ts";
import * as TemporaryAddresses from "./TemporaryAddresses.ts";
import { termsOf } from "./Terms.ts";
import { type Wording, wordingFor } from "./Wording.ts";

/** Who asks for a price: a customer, or a visitor of whom little is known. */
export interface Buyer {
  readonly id: CustomerId | null;
  readonly currency: CurrencyCode;
  readonly wording: Wording;
  readonly groupId: CustomerGroupId | null;
  readonly terms: Discount.Terms;
  /** The taxes that they pay. */
  readonly taxes: Tax.Policy;
  /** The day of the month on which the buyer pays for everything, if the operator bills by customer. */
  readonly billingDay: number | null;
  /** Whether staff sell, who can offer what the store hides. */
  readonly seesHidden: boolean;
}

/** The day of the month on which someone pays who has registered on a day. */
export const billingDayOf = ({ billOnRegistrationDay }: Settings, registeredOn: CalendarDate.CalendarDate) =>
  billOnRegistrationDay ? CalendarDate.dayOfMonth(registeredOn) : null;

export const buyerOf = Effect.fn("Pricing.buyerOf")(function* (customer: typeof tables.customers.$inferSelect) {
  const { settings } = yield* Office;
  const { discount } = yield* termsOf(customer);
  const { relief, taxes } = yield* Taxes.ofAccount(customer);
  return {
    id: customer.id,
    currency: customer.currency,
    wording: wordingFor({ ...customer, region: customer.address?.country ?? null }, settings),
    groupId: customer.groupId,
    terms: { discount, relief },
    taxes,
    billingDay: billingDayOf(settings, CalendarDate.ofInstant(DateTime.setZone(customer.createdAt, settings.timeZone))),
    seesHidden: false,
  } satisfies Buyer;
});

/** Products with everything that has a price in the currency. */
export const findProducts = Effect.fn("Pricing.findProducts")(function* (
  ids: ReadonlyArray<ProductId>,
  currency: CurrencyCode,
) {
  const { read } = yield* Database;
  return yield* read.query.products.findMany({
    where: { id: { in: [...ids] } },
    with: {
      group: { columns: { slug: true, name: true } },
      prices: { where: { currency } },
      addons: {
        columns: {
          id: true,
          name: true,
          description: true,
          payType: true,
          quantities: true,
          stock: true,
          taxable: true,
          status: true,
        },
        where: { status: { in: [...SoldProductStatus.literals] } },
        with: { prices: { where: { currency } } },
        orderBy: { position: "asc", id: "asc" },
      },
      ownAddons: { columns: { addonId: true }, where: { atOrder: true } },
      exchanges: { columns: { upgradeId: true, by: true } },
      optionGroups: {
        orderBy: { id: "asc" },
        with: {
          options: {
            orderBy: { position: "asc", id: "asc" },
            with: {
              values: { orderBy: { position: "asc", id: "asc" }, with: { prices: { where: { currency } } } },
            },
          },
        },
      },
    },
  });
});
export type Product = Effect.Success<ReturnType<typeof findProducts>>[number];

export const findProduct = (id: ProductId, currency: CurrencyCode) => first(findProducts([id], currency));

type ProductOption = Product["optionGroups"][number]["options"][number];
type OptionValue = ProductOption["values"][number];

/** What something costs that costs nothing. */
export const free: Discount.Fees = { price: Amount.zero, setup: Amount.zero };

const times = ({ price, setup }: Discount.Fees, quantity: number): Discount.Fees => ({
  price: Amount.times(price, quantity),
  setup: Amount.times(setup, quantity),
});

const add = (self: Discount.Fees, that: Discount.Fees): Discount.Fees => ({
  price: Amount.sum(self.price, that.price),
  setup: Amount.sum(self.setup, that.setup),
});

/** What the buyer is charged of fees in the list. */
export const charged = (
  { price, setup }: Discount.Fees,
  { terms }: Pick<Buyer, "terms">,
  what: Pick<Product, "taxable">,
): Discount.Fees => ({
  price: Discount.charged(price, terms, what),
  setup: Discount.charged(setup, terms, what),
});

/** What something is paid for with, and what it costs then. */
export interface Sold extends Pick<Product, "payType"> {
  readonly prices: ReadonlyArray<Pick<Product["prices"][number], "cycle" | "price" | "setupFee">>;
}

/** What something costs in a cycle, if it is offered for it. */
export const feesIn = (prices: Sold["prices"], cycle: Cycle.Cycle): Option.Option<Discount.Fees> =>
  pipe(
    prices,
    Array.findFirst((price) => price.cycle === cycle),
    Option.map(({ price, setupFee }) => ({ price, setup: setupFee })),
  );

interface Chosen {
  readonly choice: Choice;
  readonly label: string;
  readonly fees: Discount.Fees;
}

/** What is chosen for an option: one value at most, and the first one if a value is needed and none was given. */
const choose = Effect.fnUntraced(function* (
  option: ProductOption,
  cycle: Cycle.Cycle,
  choices: Choices,
  /** What the service has, if there is one. */
  has: Choices,
  { seesHidden, wording: { messages, translate, format } }: Pick<Buyer, "seesHidden" | "wording">,
) {
  const ids = HashSet.fromIterable(Array.map(option.values, Struct.get("id")));
  const given = Array.filter(choices, ({ value }) => HashSet.has(ids, value));
  const held = (id: OptionValueId) => Array.findFirst(has, ({ value }) => value === id);
  const isOffered = ({ hidden, id }: OptionValue) =>
    seesHidden || Option.isSome(held(id)) || !(hidden || option.hidden);
  const value = Array.isReadonlyArrayNonEmpty(given)
    ? Array.findFirst(option.values, ({ id }) => id === given[0].value)
    : Array.findFirst(option.values, isOffered);
  if (given.length > 1 || (given.length === 1 && !Option.exists(value, isOffered))) {
    return yield* refuse("option_value_not_offered");
  }
  if (Option.isNone(value) || (option.kind === "toggle" && given.length === 0)) return Option.none<Chosen>();
  const before = Option.map(held(value.value.id), Struct.get("quantity"));
  const range =
    option.kind === "quantity"
      ? rangeFrom(
          option,
          Option.getOrElse(before, () => 0),
        )
      : { minimum: 1, maximum: 1, step: 1 };
  const quantity = given[0]?.quantity ?? range.minimum;
  // Whoever has so many keeps them, whatever has become of the limits.
  if (!Option.contains(before, quantity) && !isWithin(range, quantity))
    return yield* refuse("option_quantity_out_of_range");
  if (quantity === 0) return Option.none<Chosen>();
  const { price, setup } = Option.getOrElse(feesIn(value.value.prices, cycle), () => free);
  return Option.some<Chosen>({
    choice: { value: value.value.id, quantity },
    label: {
      select: messages.invoice.option(translate(option.name), translate(value.value.name)),
      toggle: translate(option.name),
      quantity: messages.invoice.option(
        translate(option.name),
        quantityText({ format, messages, translate }, quantity, option.unit),
      ),
    }[option.kind],
    fees: times({ price, setup }, quantity),
  });
});

/**
 * In which cycle a product is billed if one is asked for, and what it costs
 * then without any options, if it is offered like that. What does not recur
 * is paid once or never, whatever the cycle of what it is ordered with.
 */
export const offerIn = (
  { payType, prices }: Sold,
  wanted: Cycle.Cycle,
): Option.Option<{ readonly cycle: Cycle.Cycle; readonly fees: Discount.Fees }> => {
  const cycle = payType === "recurring" ? wanted : payType;
  if (cycle === "free") return payType === "free" ? Option.some({ cycle, fees: free }) : Option.none();
  return Option.map(feesIn(prices, cycle), (fees) => ({ cycle, fees }));
};

export interface Listed {
  readonly cycle: Cycle.Cycle;
  /** The choices as they are stored, the ones made by default included. */
  readonly choices: Choices;
  readonly labels: ReadonlyArray<string>;
  readonly quantity: number;
  /** What one costs, and what all of them do. */
  readonly each: Discount.Fees;
  readonly fees: Discount.Fees;
}

interface Asked extends Pick<CartProduct, "choices" | "cycle" | "quantity"> {
  /** What a service has already, which it may keep although it is no longer offered. */
  readonly has?: Choices;
  /** What one costs in place of the catalogue's price, options included. */
  readonly fees?: Discount.Fees | null | undefined;
}

type Asking = Pick<Buyer, "seesHidden" | "wording">;

/** What is chosen for each option of a product. Everything that was chosen must be for one of them. */
export const chosenFor = Effect.fn("Pricing.chosenFor")(function* (
  { optionGroups }: Pick<Product, "optionGroups">,
  buyer: Asking,
  { choices, cycle, has = [] }: Pick<Asked, "choices" | "cycle" | "has">,
) {
  const chosen = Array.getSomes(
    yield* Effect.forEach(Array.flatMap(optionGroups, Struct.get("options")), (option) =>
      choose(option, cycle, choices, has, buyer),
    ),
  );
  const values = HashSet.fromIterable(Array.map(chosen, ({ choice }) => choice.value));
  return Array.every(choices, ({ value }) => HashSet.has(values, value))
    ? chosen
    : yield* refuse("option_value_not_offered");
});

/** What a product costs at a price of its own. What is free has none, and what does not recur is paid once. */
const ownOffer = ({ payType }: Pick<Product, "payType">, wanted: Cycle.Cycle, fees: Discount.Fees) =>
  payType === "free" || (payType === "recurring" && !Cycle.isRecurring(wanted))
    ? Option.none()
    : Option.some({ cycle: payType === "recurring" ? wanted : payType, fees });

/**
 * What a product with the chosen options costs per cycle and to set up, before
 * any promotion and the discount of the customer's group.
 */
export const list = Effect.fn("Pricing.list")(function* (
  product: Product,
  buyer: Asking,
  { choices, cycle: wanted, fees: agreed, has, quantity }: Asked,
) {
  const offer = Predicate.isNullish(agreed) ? offerIn(product, wanted) : ownOffer(product, wanted, agreed);
  if (Option.isNone(offer)) return yield* refuse("cycle_not_offered");
  const { cycle, fees: own } = offer.value;
  const chosen = yield* chosenFor(product, buyer, { choices, cycle, ...(has === undefined ? {} : { has }) });
  const each = Predicate.isNullish(agreed) ? Array.reduce(Array.map(chosen, Struct.get("fees")), own, add) : own;
  return {
    cycle,
    choices: Array.map(chosen, Struct.get("choice")),
    labels: Array.map(chosen, Struct.get("label")),
    quantity,
    each,
    fees: times(each, quantity),
  } satisfies Listed;
});

const findPromotion = Effect.fn("Pricing.findPromotion")(function* (
  where: { readonly code: PromotionCode } | { readonly id: typeof tables.promotions.$inferSelect.id },
) {
  const { read } = yield* Database;
  return yield* read.query.promotions.findFirst({
    where,
    with: { groups: { columns: { id: true } }, products: { columns: { id: true } } },
  });
});

/** What a promotion takes off, and from what. One that staff only think about has no record yet. */
export interface Promotion extends Pick<
  typeof tables.promotions.$inferSelect,
  "code" | "cycles" | "discount" | "domains" | "recurring" | "renewals"
> {
  readonly id: typeof tables.promotions.$inferSelect.id | null;
  readonly products: ReadonlyArray<Pick<Product, "id">>;
}

/** Whether a promotion is for a product. One for all products is for those in the store, not for add-ons. */
const names = (
  { domains, products }: Pick<Promotion, "domains" | "products">,
  product: Pick<Product, "groupId" | "id">,
): boolean =>
  domains === null &&
  (products.length === 0 ? Predicate.isNotNull(product.groupId) : Array.some(products, ({ id }) => id === product.id));

/** Whether something is one of those that are listed. None listed means all. */
const among = <A>(all: ReadonlyArray<A>, one: A): boolean => all.length === 0 || Array.contains(all, one);

/** Whether a promotion is for a domain as somebody wants to have it. */
export const namesDomain = (
  { domains }: Pick<Promotion, "domains">,
  { kind, years }: Pick<CartDomain, "kind" | "years">,
  tld: Extension,
): boolean =>
  domains !== null && among(domains.extensions, tld) && among(domains.kinds, kind) && among(domains.years, years);

/** Whether a promotion is for a product in a cycle. */
export const covers = (
  promotion: Pick<Promotion, "cycles" | "domains" | "products">,
  product: Pick<Product, "groupId" | "id">,
  cycle: Cycle.Cycle,
): boolean => names(promotion, product) && (promotion.cycles.length === 0 || Array.contains(promotion.cycles, cycle));

/** What a discount takes off a quantity: off each the same. */
export const offAll = (
  discount: Discount.Discount,
  { each, quantity }: Pick<Listed, "each" | "quantity">,
  currency: CurrencyCode,
): Discount.Fees => times(Discount.off(discount, each, currency), quantity);

/** Makes orders with a code follow each other, so that it is not used more often than it may be. */
export const lockPromotion = Effect.fn("Pricing.lockPromotion")(function* (code: PromotionCode) {
  const writer = yield* Writer;
  const { promotions } = tables;
  yield* writer.select({ id: promotions.id }).from(promotions).where(eq(promotions.code, code)).for("update");
});

/**
 * The promotion with a code, if the buyer can use it with what they want since a
 * day. Whoever has a code is told why they cannot. One that was used often enough
 * is as good as one that does not exist.
 */
const usablePromotion = Effect.fn("Pricing.usablePromotion")(function* (
  code: PromotionCode,
  buyer: Buyer,
  on: CalendarDate.CalendarDate,
) {
  const { read } = yield* Database;
  const promotion = yield* findPromotion({ code });
  if (promotion === undefined || !Discount.isIn(promotion.discount, buyer.currency)) {
    return yield* refuse("promotion_not_valid");
  }
  const { endsOn, startsOn } = promotion;
  if (Predicate.isNotNull(startsOn) && CalendarDate.isBefore(on, startsOn)) {
    return yield* refuse("promotion_not_begun");
  }
  if (promotion.isStopped || (Predicate.isNotNull(endsOn) && CalendarDate.isAfter(on, endsOn))) {
    return yield* refuse("promotion_over");
  }
  const { orders } = tables;
  const uses = yield* read.$count(orders, and(standing, eq(orders.promotionId, promotion.id)));
  if (Predicate.isNotNull(promotion.maxUses) && uses >= promotion.maxUses) return yield* refuse("promotion_not_valid");
  if (Predicate.isNull(buyer.id)) {
    // Whoever is not signed in may be one of them, and has to show that first.
    if (promotion.presentCustomersOnly) return yield* refuse("promotion_present_customers");
    if (promotion.groups.length > 0) return yield* refuse("promotion_other_customers");
  } else {
    if (promotion.groups.length > 0) {
      const { groupId } = yield* known(
        read.query.customers.findFirst({ where: { id: buyer.id }, columns: { groupId: true } }),
      );
      if (!Array.some(promotion.groups, ({ id }) => id === groupId)) return yield* refuse("promotion_other_customers");
    }
    // A person can open as many accounts as they like, and remains one customer.
    const buying = alias(tables.customers, "buying");
    const accounts = read
      .select({ id: tables.customers.id })
      .from(tables.customers)
      .innerJoin(buying, eq(buying.ownerId, tables.customers.ownerId))
      .where(eq(buying.id, buyer.id));
    const own = and(standing, inArray(orders.customerId, accounts));
    if (promotion.newCustomersOnly && (yield* read.$count(orders, own)) > 0) {
      return yield* refuse("promotion_new_customers");
    }
    const { services } = tables;
    const running = and(eq(services.status, "active"), inArray(services.customerId, accounts));
    if (promotion.presentCustomersOnly && (yield* read.$count(services, running)) === 0) {
      return yield* refuse("promotion_present_customers");
    }
    if (promotion.oncePerCustomer && (yield* read.$count(orders, and(own, eq(orders.promotionId, promotion.id)))) > 0) {
      return yield* refuse("promotion_once");
    }
  }
  return promotion;
});

/** What a promotion takes off one renewal of a service. They are counted from 1. */
export const offRenewal = (
  promotion: Pick<Promotion, "cycles" | "discount" | "domains" | "products" | "recurring" | "renewals">,
  product: Product,
  listed: Pick<Listed, "cycle" | "each" | "quantity">,
  renewal: number,
  currency: CurrencyCode,
): Amount.Amount =>
  promotion.recurring &&
  (Predicate.isNull(promotion.renewals) || renewal <= promotion.renewals) &&
  covers(promotion, product, listed.cycle)
    ? offAll(promotion.discount, listed, currency).price
    : Amount.zero;

/** What each renewal of a service costs by the list and its promotion, and whether that lowers it. */
export const renewalOf = Effect.fn("Pricing.renewalOf")(function* (
  promotionId: typeof tables.promotions.$inferSelect.id | null,
  product: Product,
  listed: Pick<Listed, "cycle" | "each" | "fees" | "quantity">,
  renewal: number,
  { currency }: Pick<Buyer, "currency">,
) {
  const { fees } = listed;
  if (Predicate.isNull(promotionId)) return { price: fees.price, lowered: false };
  const promotion = yield* known(findPromotion({ id: promotionId }));
  const off = offRenewal(promotion, product, listed, renewal, currency);
  return { price: Amount.subtract(fees.price, off), lowered: off > 0 };
});

/** On which day of the month something is billed, and what its first period costs at a price per cycle. */
interface Beginning {
  readonly anchorDay: number;
  readonly first: (price: Amount.Amount) => {
    readonly amount: Amount.Amount;
    readonly period?: Cycle.Period | undefined;
    /** How the amount comes about, if it is for days. */
    readonly shares?: ReadonlyArray<Proration.Share>;
  };
}

/**
 * Bills what begins today on the day of the buyer, or else by the rules of a
 * product: its own, or those of the product that it is an add-on for.
 */
export const begin = (
  { billingDay, chargeNextDays }: Pick<Product, "billingDay" | "chargeNextDays">,
  buyer: Pick<Buyer, "billingDay">,
  cycle: Cycle.Cycle,
  today: CalendarDate.CalendarDate,
): Beginning => {
  const anchorDay = buyer.billingDay ?? billingDay ?? CalendarDate.dayOfMonth(today);
  return {
    anchorDay,
    first: (amount) =>
      Cycle.isRecurring(cycle) ? Proration.first(amount, cycle, today, anchorDay, chargeNextDays) : { amount },
  };
};

/** Bills an add-on until its service is due, so that both are paid together from then on. */
export const join = (
  { anchorDay, nextDue }: Pick<Services.Service, "anchorDay" | "nextDue">,
  cycle: Cycle.Cycle,
  today: CalendarDate.CalendarDate,
): Beginning => ({
  anchorDay,
  first: (price) => {
    if (!Cycle.isRecurring(cycle) || Predicate.isNull(nextDue)) return { amount: price };
    const shares = Proration.shares(price, cycle, nextDue, anchorDay, today);
    return {
      amount: Proration.sum(shares),
      period: nextDue > today ? { start: today, end: nextDue } : undefined,
      shares,
    };
  },
});

/** Prices one service of a product. */
const priced = Effect.fn("Pricing.product")(function* (
  product: Product,
  wanted: Pick<CartProduct, "choices" | "cycle" | "domain" | "quantity"> & Pick<Asked, "fees">,
  beginning: (cycle: Cycle.Cycle) => Beginning,
  buyer: Buyer,
  promotion: Promotion | undefined,
) {
  const { wording } = buyer;
  const words = wording.messages.invoice;
  const listed = yield* list(product, buyer, wanted);
  const { cycle, fees } = listed;
  const { anchorDay, first: firstOf } = beginning(cycle);
  const { amount, period, shares = [] } = firstOf(fees.price);
  const applied = promotion !== undefined && covers(promotion, product, cycle) ? promotion : undefined;
  const off = applied === undefined ? free : offAll(applied.discount, listed, buyer.currency);
  // What is off a full cycle is off the first period in the same proportion.
  const offFirst = fees.price === 0 ? Amount.zero : Amount.scale(off.price, amount, fees.price);
  const lessened = charged({ price: offFirst, setup: off.setup }, buyer, product);
  const lessenedBy = Amount.sum(lessened.price, lessened.setup);
  const begun = charged({ price: amount, setup: fees.setup }, buyer, product);
  const lowered = applied?.recurring === true && off.price > 0;
  const { taxable } = product;
  const name = wording.translate(product.name);
  const charge = (price: Amount.Amount) => charged({ price, setup: Amount.zero }, buyer, product).price;
  const lines: ReadonlyArray<Content & { readonly kind: "promo" | "service" | "setup" }> = [
    {
      kind: "service",
      description: Array.join([during(wording, named(wording, name, wanted), period), ...listed.labels], "\n· "),
      amount: begun.price,
      taxable,
      period,
      parts: Proration.explained(
        Proration.named(named(wording, name, wanted), Proration.charged(shares, begun.price, charge)),
      ),
    },
    ...(begun.setup === 0
      ? []
      : [{ kind: "setup" as const, description: words.setupFee(name), amount: begun.setup, taxable }]),
    ...(applied === undefined || lessenedBy === 0
      ? []
      : [
          {
            kind: "promo" as const,
            description: words.promotion(applied.code, name),
            amount: Amount.negate(lessenedBy),
            taxable,
            period,
          },
        ]),
  ];
  return {
    ...listed,
    product,
    domain: wanted.domain,
    anchorDay,
    period,
    firstAmount: Amount.subtract(Amount.sum(begun.price, begun.setup), lessenedBy),
    firstDiscount: lessenedBy,
    recurringAmount: Discount.agree(
      !Cycle.isRecurring(cycle) ? Amount.zero : lowered ? Amount.subtract(fees.price, off.price) : fees.price,
    ),
    promotionId: lowered ? applied.id : null,
    isDiscounted: lessenedBy > 0,
    lines,
  };
});
export type PricedService = Effect.Success<ReturnType<typeof priced>>;

const mostServices = 50;

/** How many services a quantity of a product makes, and how many each of them has. */
export const split = ({ quantities }: Pick<Product, "quantities">, quantity: number) =>
  quantities === "scaling"
    ? Effect.succeed({ services: 1, quantity })
    : quantity === 1 || (quantities === "several" && quantity <= mostServices)
      ? Effect.succeed({ services: quantity, quantity: 1 })
      : refuse("quantity_not_offered");

/** One of the prices for the group of the buyer, which come first. Where there is none, the one for everyone counts. */
const firstPrice = <Name extends string>(
  found: ReadonlyArray<Readonly<Record<Name, Amount.Amount | null>>>,
  name: Name,
): Amount.Amount | null =>
  pipe(
    Array.map(found, (prices) => prices[name]),
    Array.findFirst(Predicate.isNotNull),
    Option.getOrNull,
  );

const pricesFor = (prices: ReadonlyArray<DomainPrices>): ReadonlyArray<DomainPrices> =>
  pipe(
    prices,
    Array.groupBy(({ years }) => `${years}`),
    Record.values,
    Array.map((found) => ({
      years: found[0].years,
      register: firstPrice(found, "register"),
      transfer: firstPrice(found, "transfer"),
      renew: firstPrice(found, "renew"),
    })),
  );

const feesFor = (fees: ReadonlyArray<DomainFees>): DomainFees => ({
  idProtection: firstPrice(fees, "idProtection"),
  records: firstPrice(fees, "records"),
  forwards: firstPrice(fees, "forwards"),
  grace: firstPrice(fees, "grace"),
  redemption: firstPrice(fees, "redemption"),
});

/** What an expired domain goes through here, with the fees before any discount. */
const lateFor = (
  { graceDays, redemptionDays, tld }: typeof tables.tlds.$inferSelect,
  { grace, redemption }: DomainFees,
): ReadonlyArray<LateTerm> => {
  const usual = usualPeriods(tld);
  const terms: ReadonlyArray<LateTerm> = [
    { stage: "grace", days: graceDays ?? usual.graceDays, fee: grace ?? Amount.zero },
    ...(Predicate.isNull(redemption)
      ? []
      : [{ stage: "redemption" as const, days: redemptionDays ?? usual.redemptionDays, fee: redemption }]),
  ];
  return Array.filter(terms, ({ days }) => days > 0);
};

/**
 * Extensions with what their domains cost by the list, all or some of them.
 * Those that are not on sale have only the prices of renewals.
 */
export const findExtensions = Effect.fn("Pricing.findExtensions")(function* (
  { currency, groupId }: Pick<Buyer, "currency" | "groupId">,
  extensions?: ReadonlyArray<Extension>,
) {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const where = { currency, OR: [{ groupId: { isNull: true as const } }, ...(groupId === null ? [] : [{ groupId }])] };
  const found = yield* read.query.tlds.findMany({
    ...(extensions === undefined ? {} : { where: { tld: { in: [...extensions] } } }),
    with: {
      prices: { where, orderBy: { years: "asc", groupId: "asc" } },
      fees: { where, orderBy: { groupId: "asc" } },
      categories: { columns: { id: true } },
    },
    orderBy: { position: "asc", tld: "asc" },
  });
  return Array.map(found, ({ fees: all, prices, ...extension }) => {
    const fees = feesFor(all);
    return {
      ...extension,
      prices: extension.isOnSale
        ? pricesFor(prices)
        : Array.map(pricesFor(prices), (price) => ({ ...price, register: null, transfer: null })),
      fees,
      late: settings.lateRenewals ? lateFor(extension, fees) : [],
    };
  });
});
export type OfferedExtension = Effect.Success<ReturnType<typeof findExtensions>>[number];

/** An extension that a domain here has, whether or not it is still sold. */
export const findExtension = (buyer: Pick<Buyer, "currency" | "groupId">, extension: Extension) =>
  known(first(findExtensions(buyer, [extension])));

/** Whether names in other letters than a to z are sold with an extension at a registrar. Staff register them by hand where there is none. */
export const isInternationalAt = (
  { internationalNames }: Pick<Settings, "internationalNames">,
  registrar: RegistrarName | null,
) =>
  Effect.map(
    abilitiesOf(registrar),
    (abilities) => internationalNames && (abilities === null || Array.contains(abilities, "idn")),
  );

/** What the domains of an extension can have beside their name at a registrar, with what a year of it costs before any discount. */
export const extrasAt = (registrar: RegistrarName | null, { fees }: Pick<OfferedExtension, "fees">) =>
  Effect.map(abilitiesOf(registrar), (abilities) =>
    Array.flatMap(DomainExtra.literals, (extra) => {
      const price = fees[extra];
      return Predicate.isNull(price) || !canHave(abilities, extra) ? [] : [{ extra, price }];
    }),
  );

/** Whether a registrar can send whoever visits a domain on to another address. */
export const redirectsAt = (registrar: RegistrarName | null) =>
  Predicate.isNull(registrar)
    ? Effect.succeed(false)
    : Effect.map(registrarOf(registrar), ({ nature }) => Array.contains(nature.recordKinds, "Redirect"));

/** The line for an extra of a domain during a period. */
export const extraLine = Effect.fnUntraced(function* (
  wording: Wording,
  { extra, name, period }: { readonly extra: DomainExtra; readonly name: HostName; readonly period: Cycle.Period },
  amount: Amount.Amount,
) {
  const { settings } = yield* Office;
  return {
    kind: "domain_extra",
    description: during(
      wording,
      named(wording, wording.messages.vocabulary.domainExtra[extra], { domain: name, quantity: 1 }),
      period,
    ),
    amount,
    taxable: settings.taxDomains,
    period,
  } as const;
});

/** What is asked for the names in a cart for which their registries want more than for others. */
const premiumsOf = Effect.fnUntraced(function* (items: ReadonlyArray<CartDomain>, { currency }: Buyer) {
  const { read } = yield* Database;
  const costs = yield* Premiums.recent(
    Array.map(
      Array.filter(items, ({ kind }) => kind === "register"),
      Struct.get("name"),
    ),
  );
  const pricesOf = yield* Premiums.pricer;
  const to = yield* known(read.query.currencies.findFirst({ where: { code: currency } }));
  return HashMap.filterMap(costs, (asked) => {
    const prices = pricesOf(asked, to);
    return Predicate.isNull(prices) ? Result.failVoid : Result.succeed({ costs: asked, ...prices });
  });
});

/** A domain in a cart, perhaps at another price than the one of the catalogue. */
interface WantedDomain extends CartDomain {
  readonly fees?: OwnDomainFees | null;
  /** What a year of its extras costs in place of the catalogue's prices, before the discount of the customer's group. */
  readonly extraFees?: ReadonlyArray<ExtraFee>;
}

interface ExtraFee {
  readonly extra: DomainExtra;
  readonly price: Amount.Amount;
}

const pricedDomain = Effect.fn("Pricing.domain")(function* (
  offered: ReadonlyArray<OfferedExtension>,
  premiums: Effect.Success<ReturnType<typeof premiumsOf>>,
  item: WantedDomain,
  buyer: Buyer,
  promotion: Promotion | undefined,
) {
  const { settings, today } = yield* Office;
  const { format, messages } = buyer.wording;
  const offer = pipe(
    Array.findFirst(offered, ({ tld }) => Option.contains(extensionOf(item.name), tld)),
    Option.flatMap((tld) =>
      Option.map(
        pipe(
          Array.findFirst(tld.prices, ({ years }) => years === item.years),
          // Staff sell it for as many years as they agree on, at prices of their own.
          Option.orElse(() => (item.fees === undefined ? Option.none() : Array.head(tld.prices))),
        ),
        (price) => ({ tld, price }),
      ),
    ),
  );
  if (Option.isNone(offer)) return yield* refuse("domain_not_offered");
  const { tld, price: listed } = offer.value;
  // A transfer brings a name that its registry has already, of any length and whichever registrar has it.
  if (item.kind === "register" && !fits(item.name, tld)) return yield* refuse("domain_misfit");
  const takesInternational =
    item.kind === "register" ? yield* isInternationalAt(settings, tld.registrar) : settings.internationalNames;
  if (isInternational(item.name) && !takesInternational) return yield* refuse("domain_ascii_only");
  const premium = Option.getOrNull(HashMap.get(premiums, item.name));
  if (Predicate.isNotNull(premium) && item.years > 1) return yield* refuse("premium_yearly");
  const price = { ...listed, ...premium };
  const full = item.kind === "transfer" ? price.transfer : price.register;
  if (Predicate.isNull(full) || Predicate.isNull(listed[item.kind])) return yield* refuse("domain_not_offered");
  // Staff can sell it at prices of their own.
  const fees = item.fees ?? { first: full, renewal: Discount.agree(price.renew ?? full) };
  const what = { taxable: settings.taxDomains };
  // What the registry asks more for costs the operator more as well.
  const applied =
    premium === null && promotion !== undefined && namesDomain(promotion, item, tld.tld) ? promotion : undefined;
  const off =
    applied === undefined
      ? Amount.zero
      : Discount.off(applied.discount, { price: fees.first, setup: Amount.zero }, buyer.currency).price;
  const amount = Discount.charged(Amount.subtract(fees.first, off), buyer.terms, what);
  const description = { register: messages.invoice.registration, transfer: messages.invoice.transfer }[item.kind](
    format.host(item.name),
    format.count(item.years),
  );
  const period = { start: today, end: CalendarDate.addYears(today, item.years) };
  const offeredExtras = yield* extrasAt(tld.registrar, tld);
  const extras = yield* Effect.forEach(item.extras, (extra) =>
    Option.match(
      Array.findFirst(offeredExtras, (one) => one.extra === extra),
      {
        onNone: () => refuse("domain_extra_not_offered"),
        onSome: (usual) => {
          const own = Array.findFirst(item.extraFees ?? [], (one) => one.extra === extra);
          const { price: yearly } = Option.getOrElse(own, () => usual);
          return Effect.map(
            extraLine(
              buyer.wording,
              { extra, name: item.name, period },
              Amount.times(Discount.charged(yearly, buyer.terms, what), item.years),
            ),
            (line) => ({ extra, price: yearly, recurringAmount: Discount.agree(yearly), line }),
          );
        },
      },
    ),
  );
  return {
    item,
    tld,
    fees,
    extras,
    premium: premium?.costs ?? null,
    firstAmount: amount,
    firstDiscount: Amount.subtract(Discount.charged(fees.first, buyer.terms, what), amount),
    recurringAmount: fees.renewal,
    isDiscounted: off > 0,
    period,
    line: {
      kind: ({ register: "domain_register", transfer: "domain_transfer" } as const)[item.kind],
      description:
        applied === undefined || off === 0
          ? description
          : `${description}\n· ${messages.invoice.promotion(applied.code, format.host(item.name))}`,
      amount,
      ...what,
      period,
    },
  };
});
export type PricedDomain = Effect.Success<ReturnType<typeof pricedDomain>>;

/** Says which part of a cart it is that is refused, so that people find what they have to change. */
export const about =
  (part: string) =>
  <A, R>(effect: Effect.Effect<A, Failure | Refused, R>) =>
    Effect.mapError(effect, (error) =>
      error._tag === "Refused" ? new Refused({ ...Struct.pick(error, ["rule", "detail"]), part }) : error,
    );

/** Keeps why it is refused beside what is not, so that the rest of a cart has its price all the same. */
const judged =
  (part: string) =>
  <A, R>(effect: Effect.Effect<A, Failure | Refused, R>): Effect.Effect<Result.Result<A, Refused>, Failure, R> =>
    effect.pipe(
      about(part),
      Effect.map((item) => Result.succeed(item)),
      Effect.catchTag("Refused", (refused) => Effect.succeed(Result.fail(refused))),
    );

/** The service that an add-on is ordered for, with its product. */
const parentFor = Effect.fnUntraced(function* (id: ServiceId, buyer: Buyer) {
  const { read } = yield* Database;
  // Nobody learns here whether somebody else has a service.
  if (Predicate.isNull(buyer.id)) return yield* refuse("addon_not_offered");
  const isReached = yield* Reach.ofServices;
  const service = yield* read.query.services.findFirst({
    where: { id, customerId: buyer.id, RAW: (one) => Search.given(isReached(one)) },
  });
  if (service === undefined || Predicate.isNull(service.productId)) return yield* refuse("addon_not_offered");
  yield* Services.requireChangeable(service);
  return { service, product: yield* known(findProduct(service.productId, buyer.currency)) };
});

/** The add-ons that can be ordered together with a product. Staff can add any of them. */
export const addonsAtOrder = ({ addons, ownAddons }: Product, { seesHidden }: Pick<Buyer, "seesHidden">) =>
  Array.filter(
    addons,
    ({ id, status }) => seesHidden || (status === "listed" && Array.some(ownAddons, ({ addonId }) => addonId === id)),
  );

/** The add-ons that a running service can get. One that it can have once is not offered again. */
export const addonsFor = Effect.fn("Pricing.addonsFor")(function* (
  service: Services.Service,
  product: Product,
  { seesHidden }: Pick<Buyer, "seesHidden">,
) {
  const { read } = yield* Database;
  const had = yield* read.query.services.findMany({
    columns: { productId: true },
    where: { parentId: service.id, status: { in: [...OpenServiceStatus.literals] } },
  });
  return Array.filter(
    product.addons,
    ({ id, quantities, status }) =>
      (seesHidden || status === "listed") &&
      (quantities !== "one" || !Array.some(had, ({ productId }) => productId === id)),
  );
});

/** An entry of a cart, perhaps at other prices than those of the catalogue. */
interface WantedProduct extends CartProduct, Pick<Asked, "fees"> {
  readonly addons: ReadonlyArray<CartAddon & Pick<Asked, "fees">>;
}

/** What goes along with an entry of a cart to the order without changing its price. */
const carried = ["answers", "sshKey", "waitId"] as const;

/** Prices one entry of a cart. */
const pricedItem = Effect.fn("Pricing.item")(function* (
  item: WantedProduct,
  found: ReadonlyArray<Product>,
  countsOf: (id: ProductId) => { readonly wanted: number; readonly kept: number },
  isNamable: (product: Product, domain: HostName) => boolean,
  buyer: Buyer,
  promotion: Promotion | undefined,
) {
  const { today } = yield* Office;
  const offered = Effect.fnUntraced(function* (id: ProductId) {
    const product = Array.findFirst(found, (one) => one.id === id);
    if (Option.isNone(product) || !isSold(product.value.status)) return yield* refuse("product_not_available");
    // The stock has the last word when the order is placed.
    const { stock } = product.value;
    const { kept, wanted } = countsOf(id);
    return Predicate.isNotNull(stock) && stock + kept < wanted ? yield* refuse("products_in_stock") : product.value;
  });
  const product = yield* offered(item.productId);
  const { services, quantity } = yield* split(product, item.quantity);
  if (Predicate.isNotNull(item.parentId)) {
    const parent = yield* parentFor(item.parentId, buyer);
    const offers = yield* addonsFor(parent.service, parent.product, buyer);
    if (!Array.some(offers, ({ id }) => id === product.id) || item.addons.length > 0) {
      return yield* refuse("addon_not_offered");
    }
    const { cycle, domain } = parent.service;
    const service = yield* priced(
      product,
      { choices: item.choices, cycle, domain, fees: item.fees, quantity },
      // What is paid for in full has no day on which more is due.
      (billed) =>
        isBilledService(parent.service.status)
          ? join(parent.service, billed, today)
          : begin(parent.product, buyer, billed, today),
      buyer,
      promotion,
    );
    const none: ReadonlyArray<PricedService> = [];
    return { ...service, parentId: item.parentId, services, addons: none, ...Struct.pick(item, carried) };
  }
  if (Predicate.isNull(product.groupId)) return yield* refuse("product_not_available");
  if (Predicate.isNotNull(item.domain) && !isNamable(product, item.domain))
    return yield* refuse("services_address_taken");
  const service = yield* priced(
    product,
    { ...item, quantity },
    (cycle) => begin(product, buyer, cycle, today),
    buyer,
    promotion,
  );
  const addons = yield* Effect.forEach(
    item.addons,
    Effect.fnUntraced(function* (chosen) {
      if (!Array.some(addonsAtOrder(product, buyer), ({ id }) => id === chosen.productId)) {
        return yield* refuse("addon_not_offered");
      }
      const addon = yield* offered(chosen.productId);
      const share = yield* split(addon, chosen.quantity);
      const one = yield* priced(
        addon,
        { choices: [], cycle: service.cycle, domain: item.domain, fees: chosen.fees, quantity: share.quantity },
        (cycle) => begin(product, buyer, cycle, today),
        buyer,
        promotion,
      );
      return Array.replicate(one, share.services);
    }),
  );
  return { ...service, parentId: null, services, addons: Array.flatten(addons), ...Struct.pick(item, carried) };
});
/** What an entry of a cart comes to: so many services that are all alike, each with its add-ons. */
export type PricedItem = Effect.Success<ReturnType<typeof pricedItem>>;

/** The lines of everything that comes of an entry. */
export const linesOf = ({ addons, lines, services }: PricedItem): ReadonlyArray<PricedService["lines"][number]> =>
  Array.flatten(Array.replicate([...lines, ...Array.flatMap(addons, Struct.get("lines"))], services));

/** What somebody wants to have, at the prices of the catalogue or at others. */
export interface WantedCart {
  readonly products: ReadonlyArray<WantedProduct>;
  readonly domains: ReadonlyArray<WantedDomain>;
  /** A code, or a promotion for nobody else. */
  readonly promotion: Promotion | PromotionCode | null;
  /** Since when they want it, if that was before today. A code that has ended since is still good. */
  readonly since?: CalendarDate.CalendarDate;
}

/** How many of a product there are among some. */
const countIn = (items: ReadonlyArray<Stock.Counted>, id: ProductId) =>
  Number.sumAll(
    Array.map(
      Array.filter(items, ({ productId }) => productId === id),
      Struct.get("quantity"),
    ),
  );

/**
 * Prices what is new in a cart, as far as it can be ordered, and sums it up with the lines for what is renewed. Whatever
 * cannot be ordered says why.
 */
export const quoted = Effect.fn("Pricing.quoted")(function* (
  given: WantedCart,
  buyer: Buyer,
  renewed: ReadonlyArray<Tax.Line>,
) {
  const { today } = yield* Office;
  const usable = Predicate.isString(given.promotion)
    ? yield* usablePromotion(given.promotion, buyer, given.since ?? today).pipe(judged("promotion"))
    : Result.succeed(given.promotion ?? undefined);
  const promotion = Result.getOrUndefined(usable);
  const all = Array.flatMap(given.products, (item) => [item, ...item.addons]);
  const found = yield* findProducts(Array.map(all, Struct.get("productId")), buyer.currency);
  const kept = yield* Stock.keptBy(Array.flatMap(given.products, ({ waitId }) => Array.fromNullishOr(waitId)));
  const countsOf = (id: ProductId) => ({ wanted: countIn(all, id), kept: countIn(kept, id) });
  const isNamable = yield* TemporaryAddresses.among(
    Array.flatMap(given.products, ({ domain }) => Array.fromNullishOr(domain)),
  );
  const eachProduct = yield* Effect.forEach(given.products, (item, index) =>
    pricedItem(item, found, countsOf, isNamable, buyer, promotion).pipe(judged(`products.${index}`)),
  );
  const extensions = yield* findExtensions(
    buyer,
    Array.getSomes(Array.map(given.domains, ({ name }) => extensionOf(name))),
  );
  const premiums = yield* premiumsOf(given.domains, buyer);
  const eachDomain = yield* Effect.forEach(given.domains, (item, index) =>
    pricedDomain(extensions, premiums, item, buyer, promotion).pipe(judged(`domains.${index}`)),
  );
  const products = Array.getSuccesses(eachProduct);
  const domains = Array.getSuccesses(eachDomain);
  const isUsed =
    Array.some(domains, Struct.get("isDiscounted")) ||
    Array.some(products, ({ addons, isDiscounted }) => isDiscounted || Array.some(addons, Struct.get("isDiscounted")));
  const unused = Effect.gen(function* () {
    if (promotion === undefined || isUsed) return usable;
    // Of what it is for, there may be something in another cycle.
    const isNamed = Array.some(found, (product) => names(promotion, product));
    const others = promotion.domains === null ? "promotion_other_products" : "promotion_other_domains";
    return yield* refuse(isNamed ? "promotion_other_cycle" : others).pipe(judged("promotion"));
  });
  const lines = [
    ...Array.flatMap(products, linesOf),
    ...Array.flatMap(domains, ({ extras, line }) => [line, ...Array.map(extras, Struct.get("line"))]),
    ...renewed,
  ];
  return {
    products: eachProduct,
    domains: eachDomain,
    promotion: yield* unused,
    totals: Tax.compute(buyer.taxes, lines),
    taxes: Tax.charges(buyer.taxes, lines, buyer.wording.translate),
    taxInclusive: buyer.taxes.inclusive,
  };
});

/** Prices a cart that is ordered as a whole or not at all. */
export const cart = Effect.fn("Pricing.cart")(function* (...wanted: Parameters<typeof quoted>) {
  const { domains, products, promotion, ...sums } = yield* quoted(...wanted);
  return {
    ...sums,
    products: yield* Effect.forEach(products, Effect.fromResult),
    domains: yield* Effect.forEach(domains, Effect.fromResult),
    promotion: yield* Effect.fromResult(promotion),
  };
});
export type PricedCart = Effect.Success<ReturnType<typeof cart>>;
