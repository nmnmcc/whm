/**
 * What a customer would order, as long as somebody still decides about it. It costs what it cost on the first day, whatever
 * becomes of the catalogue and of the terms of the customer meanwhile.
 */
import { Array, Effect, Option, Predicate, Record, Redacted, Schema, Struct } from "effect";

import { Price } from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import * as Cycle from "#domain/Cycle";
import { type Agreed, due } from "#domain/Discount";
import { OrderToQuote } from "#domain/Orders";
import { PromotionCode } from "#domain/Promotions";
import type { QuotedOrder } from "#domain/Quotes";
import * as Rate from "#domain/Rate";
import { answersIn } from "#domain/RegistryFields";
import { SoldDomain, SoldProduct } from "#domain/Selling";
import { extensionOf } from "#domain/Text";
import { DomainExtra } from "#domain/Vocabulary";
import { counted } from "#localization/Counted";
import { firstOf } from "#localization/Purchases";

import * as CustomFields from "./CustomFields.ts";
import { Database } from "./database/Database.ts";
import type * as tables from "./database/schema/index.ts";
import type * as Invoices from "./Invoices.ts";
import * as Ledger from "./Ledger.ts";
import { Account, Office } from "./Operation.ts";
import * as Orders from "./Orders.ts";
import { linesOf } from "./Places.ts";
import * as Pricing from "./Pricing.ts";
import * as Registration from "./Registration.ts";
import * as RegistryFields from "./RegistryFields.ts";
import * as Renewals from "./Renewals.ts";
import { Vault } from "./security/Vault.ts";

const HeldOrder = Schema.Struct({
  products: Schema.Array(Schema.Struct(Struct.omit(SoldProduct.fields, ["rootPassword"]))),
  domains: Schema.Array(
    Schema.Struct({
      ...SoldDomain.fields,
      extraFees: Schema.Array(Schema.Struct({ extra: DomainExtra, price: Price })),
    }),
  ),
  promotion: Schema.NullOr(PromotionCode),
  /** What the group of the customer took off everything. */
  discount: Rate.Rate,
  /** The day whose prices these are. */
  since: CalendarDate.CalendarDate,
  ...Struct.pick(OrderToQuote.fields, ["notes", "referrer", "registrant"]),
});
export type HeldOrder = typeof HeldOrder.Type;

const Sealed = Schema.fromJsonString(Schema.toCodecJson(HeldOrder));

export const seal = Effect.fnUntraced(function* (order: HeldOrder) {
  const text = yield* Effect.orDie(Schema.encodeEffect(Sealed)(order));
  return yield* Vault.use((vault) => vault.seal("order", Redacted.make(text)));
});

export const open = Effect.fnUntraced(function* (sealed: Uint8Array) {
  const text = yield* Vault.use((vault) => vault.open("order", sealed));
  return yield* Effect.orDie(Schema.decodeEffect(Sealed)(Redacted.value(text)));
});

/**
 * Whether something costs another amount on another day: what is paid until a fixed day costs less the later it begins, and
 * a registry asks what it likes for some names.
 */
const changesByDay = (
  { domains, products }: Pick<Pricing.PricedCart, "domains" | "products">,
  { billingDay }: Pricing.Buyer,
): boolean =>
  Array.some(domains, ({ premium }) => Predicate.isNotNull(premium)) ||
  Array.some(
    products,
    ({ addons, parentId, product, ...service }) =>
      Predicate.isNotNull(parentId ?? billingDay ?? product.billingDay) &&
      Array.some([service, ...addons], ({ cycle, fees }) => Cycle.isRecurring(cycle) && fees.price > 0),
  );

/** What is free has no price of its own. */
const feesOf = ({ each, product }: Pricing.PricedService) => (product.payType === "free" ? null : each);

type Line = Omit<typeof tables.quoteItems.$inferInsert, "id" | "quoteId">;

/** The lines of the quote for some services that are alike, or for a domain with its extras. */
const writing = ({ currency }: Account["Service"], buyer: Pricing.Buyer) => {
  const { taxes, terms, wording } = buyer;
  const { format, messages, translate } = wording;
  const { invoice, vocabulary } = messages;

  /** Where taxes are rounded for each line, all that is alike has lines of its own, as it has on the invoice. */
  const times = (
    count: number,
    {
      details,
      ...line
    }: Pick<Line, "description" | "taxable" | "unitPrice"> & { readonly details: ReadonlyArray<string> },
  ): ReadonlyArray<Line> => {
    const written = { ...line, details: Array.join(details, "\n"), discount: Rate.zero };
    return taxes.perLine ? Array.replicate({ ...written, quantity: 1 }, count) : [{ ...written, quantity: count }];
  };
  const then = (recurring: Agreed, taxable: boolean, cycle: string) =>
    invoice.priceThen(format.money({ amount: due(recurring, terms, { taxable }), currency }), cycle);

  const ofService = (service: Pricing.PricedService, count: number) => {
    const { cycle, domain, labels, lines, product, quantity, recurringAmount } = service;
    const name = translate(product.name);
    const term = vocabulary.cycle[cycle];
    const details = [
      ...(Predicate.isNull(domain) ? [] : [format.host(domain)]),
      ...labels,
      Cycle.isRecurring(cycle) && product.periods !== 1 ? then(recurringAmount, product.taxable, term) : term,
    ];
    return Array.flatMap(lines, ({ amount: unitPrice, description, kind, taxable }) =>
      times(count, {
        ...(kind === "service"
          ? { description: counted(wording, name, quantity), details }
          : { description, details: [] }),
        unitPrice,
        taxable,
      }),
    );
  };

  const ofDomain = ({ extras, item, line, recurringAmount }: Pricing.PricedDomain) => {
    const host = format.host(item.name);
    const { taxable } = line;
    return [
      ...times(1, {
        description: { register: invoice.registration, transfer: invoice.transfer }[item.kind](
          host,
          format.count(item.years),
        ),
        details: [then(recurringAmount, taxable, format.months(12 * item.years))],
        unitPrice: line.amount,
        taxable,
      }),
      ...Array.flatMap(extras, ({ extra, line: { amount: unitPrice } }) =>
        times(1, { description: vocabulary.domainExtra[extra], details: [host], unitPrice, taxable }),
      ),
    ];
  };

  return { ofDomain, ofService };
};

/** How many of the things in an order its name says. */
const mentioned = 3;

/** Holds what a customer would order at what it costs today, and says what a quote says of it. */
export const hold = Effect.fn("HeldOrders.hold")(function* ({
  cart,
  total,
  ...said
}: Pick<OrderToQuote, "cart" | "notes" | "referrer" | "registrant" | "total">) {
  const account = yield* Account;
  const { today } = yield* Office;
  const buyer = yield* Pricing.buyerOf(account.customer);
  const { domains, products, totals } = yield* Renewals.cart({ ...cart, renewals: [], renewedServices: [] }, buyer);
  if (total !== undefined && total !== totals.total) return yield* Ledger.refuse("price_changed");
  if (changesByDay({ domains, products }, buyer)) return yield* Ledger.refuse("price_not_held");
  const lines = writing(account, buyer);
  const order: HeldOrder = {
    ...said,
    products: Array.zipWith(cart.products, products, ({ addons, ...item }, service) => ({
      ...item,
      fees: feesOf(service),
      addons: Array.map(addons, (addon) => ({
        ...addon,
        fees: Option.getOrNull(
          Option.map(
            Array.findFirst(service.addons, ({ product }) => product.id === addon.productId),
            feesOf,
          ),
        ),
      })),
    })),
    domains: Array.zipWith(cart.domains, domains, (item, { extras, fees }) => ({
      ...item,
      fees,
      extraFees: Array.map(extras, Struct.pick(["extra", "price"])),
    })),
    promotion: cart.promotion,
    discount: buyer.terms.discount,
    since: today,
  };
  const { format, translate } = buyer.wording;
  const names = [
    ...Array.map(products, ({ product, quantity, services }) =>
      counted(buyer.wording, translate(product.name), quantity * services),
    ),
    ...Array.map(domains, ({ item }) => format.host(item.name)),
  ];
  return {
    order,
    /** What it is called in short. */
    name: firstOf(buyer.wording, Array.take(names, mentioned), names.length),
    registers: Array.map(
      Array.filter(cart.domains, ({ kind }) => kind === "register"),
      Struct.get("name"),
    ),
    lines: [
      ...Array.flatMap(products, ({ addons, services, ...service }) => [
        ...lines.ofService(service, services),
        ...Array.flatMap(Record.values(Array.groupBy(addons, ({ product }) => product.id)), (alike) =>
          lines.ofService(alike[0], alike.length * services),
        ),
      ]),
      ...Array.flatMap(domains, lines.ofDomain),
    ],
  };
});

/** What is asked of whoever orders these products, of each in its place. */
const fieldsOf = (products: HeldOrder["products"]) =>
  Effect.forEach(products, ({ productId }) => CustomFields.askedFields({ _tag: "Product", productId }, "first"));

/** What is ordered beside what the lines of the quote say, for whoever decides about it. */
export const tell = Effect.fn("HeldOrders.tell")(function* ({
  domains,
  notes,
  products,
  referrer,
  registrant,
}: HeldOrder) {
  const { read } = yield* Database;
  const named = yield* read.query.products.findMany({
    columns: { id: true, name: true },
    where: { id: { in: Array.map(products, Struct.get("productId")) } },
  });
  const fields = yield* fieldsOf(products);
  const sold = yield* Registration.soldAmong(Array.getSomes(Array.map(domains, ({ name }) => extensionOf(name))));
  return {
    products: Array.zipWith(products, fields, ({ answers, domain, productId }, asked) => ({
      name: Option.match(
        Array.findFirst(named, ({ id }) => id === productId),
        { onNone: () => ({}), onSome: Struct.get("name") },
      ),
      domain,
      answers: answersIn(asked, answers),
    })),
    domains: yield* Effect.forEach(
      domains,
      Effect.fnUntraced(function* ({ answers, ...domain }) {
        const place = Array.findFirst(sold, ({ tld }) => Option.contains(extensionOf(domain.name), tld));
        const asked = Option.isNone(place)
          ? []
          : yield* RegistryFields.askedAt({ registrar: place.value.registrar, extension: place.value.tld });
        return {
          ...Struct.pick(domain, ["kind", "language", "name", "nameservers"]),
          hasTransferCode: domain.kind === "transfer" ? Predicate.isNotNull(domain.authCode) : null,
          answers: answersIn(asked, answers),
        };
      }),
    ),
    notes,
    referrer,
    registrant,
    postal: Predicate.isNull(registrant) ? [] : linesOf(registrant.address),
  } satisfies QuotedOrder;
});

/** Whoever accepts a quote could not read a password in it, so nothing is held that has one or needs one. */
const refusePasswords = Effect.fnUntraced(function* (products: HeldOrder["products"]) {
  const fields = yield* fieldsOf(products);
  const index = Array.findFirstIndex(Array.zip(products, fields), ([{ answers = {} }, asked]) =>
    Array.some(
      asked,
      ({ key, required, shape }) => shape._tag === "Password" && (required !== "never" || Record.has(answers, key)),
    ),
  );
  if (Option.isSome(index)) {
    return yield* Ledger.refuse("password_not_held").pipe(Pricing.about(`products.${index.value}`));
  }
  return undefined;
});

/** Places an order that was held, whose invoice the customer pays as they like. */
export const place = Effect.fn("HeldOrders.place")(function* (
  { discount, ...order }: HeldOrder,
  bill: Pick<Invoices.Bill, "announce" | "notes" | "purchaseOrder">,
) {
  const { customer } = yield* Account;
  const { settings, today } = yield* Office;
  yield* Orders.admit;
  yield* refusePasswords(order.products);
  if (Predicate.isNotNull(order.promotion)) yield* Pricing.lockPromotion(order.promotion);
  const buyer = yield* Pricing.buyerOf(customer);
  const priced = yield* Renewals.cart(
    { ...Struct.pick(order, ["domains", "products", "promotion", "since"]), renewals: [], renewedServices: [] },
    { ...buyer, terms: { ...buyer.terms, discount } },
  );
  // A registry may want more for a name by now, and a product may be billed until a fixed day.
  if (changesByDay(priced, buyer)) return yield* Ledger.refuse("price_changed");
  return yield* Orders.enter(priced, {
    ...Struct.pick(order, ["notes", "referrer", "registrant"]),
    gateway: null,
    isConfirmed: false,
    bill: { ...bill, due: CalendarDate.addDays(today, settings.firstInvoiceDays) },
  });
});
