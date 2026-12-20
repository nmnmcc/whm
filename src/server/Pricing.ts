/**
 * What products, options, add-ons and domains cost someone. Nothing is
 * changed here, and a quote and the order that follows from it are priced by
 * the same functions.
 */
import { and, eq } from "drizzle-orm";
import { Array, DateTime, Effect, HashSet, Number, Option, pipe, Predicate, Record, Struct } from "effect";

import type { Address } from "#domain/Address";
import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import type { CartAddon, CartDomain, CartProduct } from "#domain/Cart";
import type { Choice, Choices } from "#domain/Choice";
import * as Cycle from "#domain/Cycle";
import * as Discount from "#domain/Discount";
import { Refused } from "#domain/Errors";
import type { DomainPrices } from "#domain/Extensions";
import type { CustomerGroupId, CustomerId, OptionValueId, ProductId, ServiceId } from "#domain/Ids";
import type { PromotionCode } from "#domain/Promotions";
import * as Proration from "#domain/Proration";
import type * as Rate from "#domain/Rate";
import type { OwnDomainFees } from "#domain/Selling";
import type { Settings } from "#domain/Settings";
import * as Tax from "#domain/Tax";
import { type CurrencyCode, type Extension, extensionOf, type Slug } from "#domain/Text";
import { isBilledService, OpenServiceStatus } from "#domain/Vocabulary";
import { counted } from "#localization/Counted";

import { Database, type Failure, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { type Content, taxPolicy } from "./Invoices.ts";
import { refuse } from "./Ledger.ts";
import { first, known, Office } from "./Operation.ts";
import { standing } from "./Promotions.ts";
import * as Services from "./Services.ts";
import { termsOf } from "./Terms.ts";
import { type Wording, wordingFor } from "./Wording.ts";

/** Who asks for a price: a customer, or a visitor of whom little is known. */
export interface Buyer {
  readonly id: CustomerId | null;
  readonly currency: CurrencyCode;
  readonly wording: Wording;
  readonly groupId: CustomerGroupId | null;
  /** What the group takes off everything. */
  readonly discount: Rate.Rate;
  /** Where the buyer is, as far as it is known. */
  readonly address: Pick<Address, "area" | "country"> | null;
  readonly taxExempt: boolean;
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
  return {
    id: customer.id,
    currency: customer.currency,
    wording: wordingFor({ ...customer, region: customer.address?.country ?? null }, settings),
    groupId: customer.groupId,
    discount,
    address: customer.address,
    taxExempt: customer.taxExempt,
    billingDay: billingDayOf(settings, CalendarDate.ofInstant(DateTime.setZone(customer.createdAt, settings.timeZone))),
    seesHidden: false,
  } satisfies Buyer;
});

type Wanted = { readonly id: { readonly in: Array<ProductId> } } | { readonly slug: Slug };

/** Products with everything that has a price in the currency. */
export const findProducts = Effect.fn("Pricing.findProducts")(function* (where: Wanted, currency: CurrencyCode) {
  const { read } = yield* Database;
  return yield* read.query.products.findMany({
    where,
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
          hidden: true,
        },
        where: { retired: false },
        with: { prices: { where: { currency } } },
        orderBy: { position: "asc", id: "asc" },
      },
      upgrades: { columns: { id: true } },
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

export const findProduct = (id: ProductId, currency: CurrencyCode) =>
  first(findProducts({ id: { in: [id] } }, currency));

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

/** What is left of fees after the discount of the customer's group. */
export const charged = ({ price, setup }: Discount.Fees, { discount }: Pick<Buyer, "discount">): Discount.Fees => ({
  price: Discount.charged(price, discount),
  setup: Discount.charged(setup, discount),
});

/** What something costs in a cycle, if it is offered for it. */
export const feesIn = (prices: Product["prices"], cycle: Cycle.Cycle): Option.Option<Discount.Fees> =>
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
  held: HashSet.HashSet<OptionValueId>,
  { seesHidden, wording: { messages, translate, format } }: Pick<Buyer, "seesHidden" | "wording">,
) {
  const ids = HashSet.fromIterable(Array.map(option.values, Struct.get("id")));
  const given = Array.filter(choices, ({ value }) => HashSet.has(ids, value));
  const isOffered = ({ hidden, id }: OptionValue) => seesHidden || HashSet.has(held, id) || !(hidden || option.hidden);
  const value = Array.isReadonlyArrayNonEmpty(given)
    ? Array.findFirst(option.values, ({ id }) => id === given[0].value)
    : Array.findFirst(option.values, isOffered);
  if (given.length > 1 || (given.length === 1 && !Option.exists(value, isOffered))) {
    return yield* refuse("option_value_not_offered");
  }
  if (Option.isNone(value) || (option.kind === "toggle" && given.length === 0)) return Option.none<Chosen>();
  const quantity = given[0]?.quantity ?? (option.kind === "quantity" ? option.minimum : 1);
  const limits =
    option.kind === "quantity" ? { minimum: option.minimum, maximum: option.maximum } : { minimum: 1, maximum: 1 };
  if (quantity < limits.minimum || (Predicate.isNotNull(limits.maximum) && quantity > limits.maximum)) {
    return yield* refuse("option_quantity_out_of_range");
  }
  if (quantity === 0) return Option.none<Chosen>();
  const { price, setup } = Option.getOrElse(feesIn(value.value.prices, cycle), () => free);
  return Option.some<Chosen>({
    choice: { value: value.value.id, quantity },
    label: {
      select: messages.invoice.option(translate(option.name), translate(value.value.name)),
      toggle: translate(option.name),
      quantity: messages.invoice.option(translate(option.name), format.number(quantity)),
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
  { payType, prices }: Pick<Product, "payType" | "prices">,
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
  const held = HashSet.fromIterable(Array.map(has, Struct.get("value")));
  const chosen = Array.getSomes(
    yield* Effect.forEach(Array.flatMap(optionGroups, Struct.get("options")), (option) =>
      choose(option, cycle, choices, held, buyer),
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
  return yield* read.query.promotions.findFirst({ where, with: { products: { columns: { id: true } } } });
});

/** What a promotion takes off, and from what. One that staff only think about has no record yet. */
export interface Promotion extends Pick<
  typeof tables.promotions.$inferSelect,
  "code" | "cycles" | "discount" | "recurring"
> {
  readonly id: typeof tables.promotions.$inferSelect.id | null;
  readonly products: ReadonlyArray<Pick<Product, "id">>;
}

/** Whether a promotion is for a product in a cycle. One for all products is for those in the store, not for add-ons. */
const covers = (
  promotion: Pick<Promotion, "cycles" | "products">,
  product: Pick<Product, "groupId" | "id">,
  cycle: Cycle.Cycle,
): boolean =>
  (promotion.products.length === 0
    ? Predicate.isNotNull(product.groupId)
    : Array.some(promotion.products, ({ id }) => id === product.id)) &&
  (promotion.cycles.length === 0 || Array.contains(promotion.cycles, cycle));

/** What a discount takes off a quantity: off each the same. */
const offAll = (discount: Discount.Discount, { each, quantity }: Pick<Listed, "each" | "quantity">): Discount.Fees =>
  times(Discount.off(discount, each), quantity);

/** Makes orders with a code follow each other, so that it is not used more often than it may be. */
export const lockPromotion = Effect.fn("Pricing.lockPromotion")(function* (code: PromotionCode) {
  const writer = yield* Writer;
  const { promotions } = tables;
  yield* writer.select({ id: promotions.id }).from(promotions).where(eq(promotions.code, code)).for("update");
});

/** The promotion with a code, if the buyer can use it today. */
const usablePromotion = Effect.fn("Pricing.usablePromotion")(function* (code: PromotionCode, buyer: Buyer) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const promotion = yield* findPromotion({ code });
  if (
    promotion === undefined ||
    !Discount.isIn(promotion.discount, buyer.currency) ||
    (Predicate.isNotNull(promotion.startsOn) && CalendarDate.isBefore(today, promotion.startsOn)) ||
    (Predicate.isNotNull(promotion.endsOn) && CalendarDate.isAfter(today, promotion.endsOn))
  ) {
    return yield* refuse("promotion_not_valid");
  }
  const { orders } = tables;
  const uses = yield* read.$count(orders, and(standing, eq(orders.promotionId, promotion.id)));
  if (Predicate.isNotNull(promotion.maxUses) && uses >= promotion.maxUses) return yield* refuse("promotion_not_valid");
  if (Predicate.isNotNull(buyer.id)) {
    const own = and(standing, eq(orders.customerId, buyer.id));
    if (
      (promotion.newCustomersOnly && (yield* read.$count(orders, own)) > 0) ||
      (promotion.oncePerCustomer && (yield* read.$count(orders, and(own, eq(orders.promotionId, promotion.id)))) > 0)
    ) {
      return yield* refuse("promotion_not_valid");
    }
  }
  return promotion;
});

/**
 * What each renewal of a service costs before the discount of the customer's
 * group, and whether its promotion lowers that. `renewal` counts from 1.
 */
export const renewalOf = Effect.fn("Pricing.renewalOf")(function* (
  promotionId: typeof tables.promotions.$inferSelect.id | null,
  product: Product,
  listed: Pick<Listed, "cycle" | "each" | "fees" | "quantity">,
  renewal: number,
) {
  const { cycle, fees } = listed;
  if (Predicate.isNull(promotionId)) return { price: fees.price, lowered: false };
  const promotion = yield* known(findPromotion({ id: promotionId }));
  const applies =
    promotion.recurring &&
    (Predicate.isNull(promotion.renewals) || renewal <= promotion.renewals) &&
    covers(promotion, product, cycle);
  const off = applies ? offAll(promotion.discount, listed).price : Amount.zero;
  return { price: Amount.subtract(fees.price, off), lowered: off > 0 };
});

/** On which day of the month something is billed, and what its first period costs at a price per cycle. */
interface Beginning {
  readonly anchorDay: number;
  readonly first: (price: Amount.Amount) => {
    readonly amount: Amount.Amount;
    readonly period?: Cycle.Period | undefined;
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
  first: (price) =>
    Cycle.isRecurring(cycle) && Predicate.isNotNull(nextDue)
      ? {
          amount: Proration.remaining(price, cycle, nextDue, anchorDay, today),
          period: nextDue > today ? { start: today, end: nextDue } : undefined,
        }
      : { amount: price },
});

/** The words of a line, with the period it pays for. */
export const during = ({ messages, format }: Wording, what: string, period: Cycle.Period | undefined) =>
  period === undefined ? what : messages.invoice.during(what, format.period(period));

/** What a line is for: a product, how many of it, and the domain it is for. */
export const named = (
  wording: Wording,
  name: string,
  { domain, quantity }: Pick<CartProduct, "domain" | "quantity">,
) => {
  const all = counted(wording, name, quantity);
  return Predicate.isNull(domain) ? all : wording.messages.invoice.named(all, wording.format.host(domain));
};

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
  const { cycle, fees, quantity } = listed;
  const { anchorDay, first: firstOf } = beginning(cycle);
  const { amount, period } = firstOf(fees.price);
  const applied = promotion !== undefined && covers(promotion, product, cycle) ? promotion : undefined;
  const off = applied === undefined ? free : offAll(applied.discount, listed);
  // What is off a full cycle is off the first period in the same proportion.
  const offFirst = fees.price === 0 ? Amount.zero : Amount.scale(off.price, amount, fees.price);
  const lessened = charged({ price: offFirst, setup: off.setup }, buyer);
  const lessenedBy = Amount.sum(lessened.price, lessened.setup);
  const begun = charged({ price: amount, setup: fees.setup }, buyer);
  const lowered = applied?.recurring === true && off.price > 0;
  const { taxable } = product;
  const name = wording.translate(product.name);
  const lines: ReadonlyArray<Content & { readonly kind: "promo" | "service" | "setup" }> = [
    {
      kind: "service",
      description: Array.join([during(wording, named(wording, name, wanted), period), ...listed.labels], "\n· "),
      amount: begun.price,
      taxable,
      period,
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
    product,
    cycle,
    quantity,
    domain: wanted.domain,
    choices: listed.choices,
    anchorDay,
    period,
    firstAmount: Amount.subtract(Amount.sum(begun.price, begun.setup), lessenedBy),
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
const split = ({ quantities }: Product, quantity: number) =>
  quantities === "scaling"
    ? Effect.succeed({ services: 1, quantity })
    : quantity === 1 || (quantities === "several" && quantity <= mostServices)
      ? Effect.succeed({ services: quantity, quantity: 1 })
      : refuse("quantity_not_offered");

/** The prices by years. Where there is none for the group of the buyer, which comes first, the one for everyone counts. */
const pricesFor = (prices: ReadonlyArray<DomainPrices>): ReadonlyArray<DomainPrices> =>
  pipe(
    prices,
    Array.groupBy(({ years }) => `${years}`),
    Record.values,
    Array.map((found) => {
      const firstOf = (name: "register" | "renew" | "transfer") =>
        pipe(Array.map(found, Struct.get(name)), Array.findFirst(Predicate.isNotNull), Option.getOrNull);
      return {
        years: found[0].years,
        register: firstOf("register"),
        transfer: firstOf("transfer"),
        renew: firstOf("renew"),
      };
    }),
  );

/**
 * The extensions on sale with what their domains cost the buyer before any
 * discount, all or some of them.
 */
export const findExtensions = Effect.fn("Pricing.findExtensions")(function* (
  { currency, groupId }: Pick<Buyer, "currency" | "groupId">,
  extensions?: ReadonlyArray<Extension>,
) {
  const { read } = yield* Database;
  const found = yield* read.query.tlds.findMany({
    ...(extensions === undefined ? {} : { where: { tld: { in: [...extensions] } } }),
    with: {
      prices: {
        where: { currency, OR: [{ groupId: { isNull: true } }, ...(groupId === null ? [] : [{ groupId }])] },
        orderBy: { years: "asc", groupId: "asc" },
      },
    },
    orderBy: { position: "asc", tld: "asc" },
  });
  return Array.map(found, ({ prices, ...extension }) => ({ ...extension, prices: pricesFor(prices) }));
});
type OfferedExtension = Effect.Success<ReturnType<typeof findExtensions>>[number];

/** A domain in a cart, perhaps at another price than the one of the catalogue. */
interface WantedDomain extends CartDomain {
  readonly fees?: OwnDomainFees | null;
}

/** What a domain costs at first, and what was agreed for its renewals, if it is sold for so many years. */
const domainFees = ({ prices }: OfferedExtension, { fees, kind, years }: WantedDomain) =>
  Predicate.isNotNullish(fees)
    ? Option.some(fees)
    : pipe(
        Array.findFirst(prices, (price) => price.years === years),
        Option.flatMap(({ register, renew, transfer }) =>
          Option.map(Option.fromNullOr(kind === "transfer" ? transfer : register), (begun) => ({
            first: begun,
            renewal: Discount.agree(renew ?? begun),
          })),
        ),
      );

const pricedDomain = Effect.fn("Pricing.domain")(function* (
  offered: ReadonlyArray<OfferedExtension>,
  item: WantedDomain,
  buyer: Buyer,
) {
  const { settings, today } = yield* Office;
  const { format, messages } = buyer.wording;
  const offer = pipe(
    Array.findFirst(offered, ({ tld }) => Option.contains(extensionOf(item.name), tld)),
    Option.flatMap((tld) => Option.map(domainFees(tld, item), (fees) => ({ tld, fees }))),
  );
  if (Option.isNone(offer)) return yield* refuse("domain_not_offered");
  const { tld, fees } = offer.value;
  const amount = Discount.charged(fees.first, buyer.discount);
  if (item.kind === "transfer" && tld.authCodeRequired && Predicate.isNull(item.authCode)) {
    return yield* refuse("auth_code_required");
  }
  const end = CalendarDate.addMonths(today, 12 * item.years, CalendarDate.dayOfMonth(today));
  return {
    item,
    tld,
    firstAmount: amount,
    recurringAmount: fees.renewal,
    period: { start: today, end },
    line: {
      kind: ({ register: "domain_register", transfer: "domain_transfer" } as const)[item.kind],
      description: { register: messages.invoice.registration, transfer: messages.invoice.transfer }[item.kind](
        format.host(item.name),
        format.count(item.years),
      ),
      amount,
      taxable: settings.taxDomains,
      period: { start: today, end },
    },
  };
});
export type PricedDomain = Effect.Success<ReturnType<typeof pricedDomain>>;

/** Says which part of a cart it is that is refused, so that people find what they have to change. */
export const about =
  (part: string) =>
  <A, R>(effect: Effect.Effect<A, Failure | Refused, R>) =>
    Effect.mapError(effect, (error) => (error._tag === "Refused" ? new Refused({ rule: error.rule, part }) : error));

/** The service that an add-on is ordered for, with its product. */
const parentFor = Effect.fnUntraced(function* (id: ServiceId, buyer: Buyer) {
  const { read } = yield* Database;
  // Nobody learns here whether somebody else has a service.
  if (Predicate.isNull(buyer.id)) return yield* refuse("addon_not_offered");
  const service = yield* read.query.services.findFirst({ where: { id, customerId: buyer.id } });
  if (service === undefined || Predicate.isNull(service.productId)) return yield* refuse("addon_not_offered");
  yield* Services.requireChangeable(service);
  return { service, product: yield* known(findProduct(service.productId, buyer.currency)) };
});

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
    ({ hidden, id, quantities }) =>
      (seesHidden || !hidden) && (quantities !== "one" || !Array.some(had, ({ productId }) => productId === id)),
  );
});

/** An entry of a cart, perhaps at other prices than those of the catalogue. */
interface WantedProduct extends CartProduct, Pick<Asked, "fees"> {
  readonly addons: ReadonlyArray<CartAddon & Pick<Asked, "fees">>;
}

/** Prices one entry of a cart. */
const pricedItem = Effect.fn("Pricing.item")(function* (
  item: WantedProduct,
  found: ReadonlyArray<Product>,
  wanted: (id: ProductId) => number,
  buyer: Buyer,
  promotion: Promotion | undefined,
) {
  const { today } = yield* Office;
  const offered = Effect.fnUntraced(function* (id: ProductId) {
    const product = Array.findFirst(found, (one) => one.id === id);
    if (Option.isNone(product) || product.value.retired) return yield* refuse("product_not_available");
    // The stock has the last word when the order is placed.
    const { stock } = product.value;
    return Predicate.isNotNull(stock) && stock < wanted(id) ? yield* refuse("products_in_stock") : product.value;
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
    return { ...service, parentId: item.parentId, services, addons: none };
  }
  if (Predicate.isNull(product.groupId)) return yield* refuse("product_not_available");
  if (product.requireDomain && Predicate.isNull(item.domain)) return yield* refuse("domain_required");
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
      if (!Array.some(product.addons, ({ hidden, id }) => id === chosen.productId && (buyer.seesHidden || !hidden))) {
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
  return { ...service, parentId: null, services, addons: Array.flatten(addons) };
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
}

/** Prices what is new in a cart, and sums it up with the lines for what is renewed. */
export const cart = Effect.fn("Pricing.cart")(function* (
  given: WantedCart,
  buyer: Buyer,
  renewed: ReadonlyArray<Tax.Line>,
) {
  const promotion = Predicate.isString(given.promotion)
    ? yield* usablePromotion(given.promotion, buyer).pipe(about("promotion"))
    : (given.promotion ?? undefined);
  const all = Array.flatMap(given.products, (item) => [item, ...item.addons]);
  const found = yield* findProducts({ id: { in: Array.map(all, Struct.get("productId")) } }, buyer.currency);
  const wanted = (id: ProductId) =>
    Number.sumAll(
      Array.map(
        Array.filter(all, ({ productId }) => productId === id),
        Struct.get("quantity"),
      ),
    );
  const products = yield* Effect.forEach(given.products, (item, index) =>
    pricedItem(item, found, wanted, buyer, promotion).pipe(about(`products.${index}`)),
  );
  const isUsed = Array.some(
    products,
    ({ addons, isDiscounted }) => isDiscounted || Array.some(addons, Struct.get("isDiscounted")),
  );
  if (promotion !== undefined && !isUsed) return yield* refuse("promotion_not_valid").pipe(about("promotion"));
  const extensions = yield* findExtensions(
    buyer,
    Array.getSomes(Array.map(given.domains, ({ name }) => extensionOf(name))),
  );
  const domains = yield* Effect.forEach(given.domains, (item, index) =>
    pricedDomain(extensions, item, buyer).pipe(about(`domains.${index}`)),
  );
  const policy = yield* taxPolicy(buyer, buyer.wording);
  const lines = [...Array.flatMap(products, linesOf), ...Array.map(domains, Struct.get("line")), ...renewed];
  return {
    products,
    domains,
    promotion,
    totals: Tax.compute(policy, lines),
    taxes: Tax.charges(policy, lines),
    taxInclusive: policy.inclusive,
  };
});
export type PricedCart = Effect.Success<ReturnType<typeof cart>>;
