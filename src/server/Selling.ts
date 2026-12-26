/** What staff sell to a customer: what there is to choose from, what it costs, and the order for it. */
import { Array, Effect, HashMap, Option, pipe, Predicate, Struct } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import * as Cycle from "#domain/Cycle";
import { isIn } from "#domain/Discount";
import type { ProductId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import { PromotionCode } from "#domain/Promotions";
import type { Assortment, Choosable, Reduction, Sale, SellableProduct, SoldCart } from "#domain/Selling";
import { needsName } from "#domain/TemporaryAddress";
import { SoldProductStatus } from "#domain/Vocabulary";

import * as Acceptance from "./Acceptance.ts";
import * as CartQuotes from "./CartQuotes.ts";
import { Database } from "./database/Database.ts";
import * as Domains from "./Domains.ts";
import * as Invoices from "./Invoices.ts";
import { mailCustomer } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import { Account, asked, Office } from "./Operation.ts";
import * as Orders from "./Orders.ts";
import * as Pricing from "./Pricing.ts";
import * as Promotions from "./Promotions.ts";
import * as RegistryFields from "./RegistryFields.ts";
import * as Renewals from "./Renewals.ts";
import * as Services from "./Services.ts";
import * as Store from "./Store.ts";
import * as TaxIdStates from "./TaxIdStates.ts";
import * as Upgrades from "./Upgrades.ts";
import { wordingFor } from "./Wording.ts";

/** The customer as somebody to whom staff sell, and the currency of the account. */
const sellingTo = Effect.gen(function* () {
  const { currency, customer } = yield* Account;
  const buyer = yield* Pricing.buyerOf(customer);
  return { buyer: { ...buyer, seesHidden: true }, currency: Struct.pick(currency, ["code", "decimals"]) };
});

/** Everything that staff can sell to the customer. */
export const assortment = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { buyer, currency } = yield* sellingTo;
  const products = yield* read.query.products.findMany({
    columns: {
      id: true,
      name: true,
      kind: true,
      status: true,
      payType: true,
      quantities: true,
      requireDomain: true,
      temporaryUnder: true,
      taxable: true,
    },
    where: { status: { in: [...SoldProductStatus.literals] }, groupId: { isNotNull: true } },
    with: {
      group: { columns: { name: true } },
      prices: { where: { currency: currency.code } },
    },
    orderBy: { position: "asc", id: "asc" },
  });
  const registrars = HashMap.fromIterable(
    Array.map(
      yield* read.query.tlds.findMany({ columns: { tld: true, registrar: true } }),
      ({ registrar, tld }) => [tld, registrar] as const,
    ),
  );
  const money = (amount: Pricing.PricedService["firstAmount"]) => ({ amount, currency });
  return {
    currency,
    products: Array.map(products, ({ group, prices, status, taxable, ...product }): SellableProduct => ({
      ...Struct.pick(product, ["id", "name", "payType", "quantities"]),
      needsName: needsName(product),
      isHidden: status === "unlisted",
      group: group?.name ?? null,
      offers: pipe(
        product.payType === "recurring" ? Cycle.Recurring.literals : [product.payType],
        Array.map((wanted) => Pricing.offerIn({ payType: product.payType, prices }, wanted)),
        Array.getSomes,
        Array.map(({ cycle, fees }) => {
          const { price, setup } = Pricing.charged(fees, buyer, { taxable });
          return { cycle, price: money(price), setup: money(setup) };
        }),
      ),
    })),
    extensions: yield* Effect.forEach(yield* Store.extensionsFor({ ...buyer, prices: undefined }), (offered) => {
      const { extension } = offered;
      const registrar = Option.getOrNull(HashMap.get(registrars, extension));
      return Effect.map(RegistryFields.askedAt({ extension, registrar }), (fields) => ({ ...offered, fields }));
    }),
    contact: {
      ...Struct.pick(customer, ["name", "company", "email", "address"]),
      phone: customer.phone ?? "",
    },
  } satisfies Assortment;
}).pipe(Effect.withSpan("Selling.assortment"));

/** What can be chosen with a product in a cycle. */
export const choosable = Effect.fn("Selling.choosable")(function* (id: ProductId, cycle: Cycle.Cycle) {
  const { buyer, currency } = yield* sellingTo;
  const product = yield* asked(Pricing.findProduct(id, currency.code));
  return {
    options: Upgrades.optionsIn(product, cycle, buyer, currency),
    addons: Array.map(product.addons, (addon) => ({
      ...Struct.pick(addon, ["id", "name", "quantities"]),
      price: pipe(
        Pricing.offerIn(addon, cycle),
        Option.map(({ fees }) => ({ amount: Pricing.charged(fees, buyer, addon).price, currency })),
        Option.getOrNull,
      ),
    })),
  } satisfies Choosable;
});

/** What is taken off, as the one who wants it would enter it. */
const reducing = Effect.fnUntraced(function* (reduction: Reduction | null, buyer: Pricing.Buyer) {
  if (Predicate.isNull(reduction)) return null;
  if (reduction._tag === "Code") return reduction.code;
  if (!isIn(reduction.discount, buyer.currency)) return yield* refuse("promotion_not_valid");
  return {
    ...Struct.pick(reduction, ["discount", "recurring", "renewals"]),
    id: null,
    code: PromotionCode.make("-"),
    cycles: [],
    products: [],
    domains: null,
  } satisfies Pricing.Promotion;
});

/** What an order would cost, in the words of a reader who need not be the customer. */
export const quote = Effect.fn("Selling.quote")(function* ({ reduction, ...cart }: SoldCart, language: Language) {
  const { settings } = yield* Office;
  const { buyer: usual, currency } = yield* sellingTo;
  const buyer = { ...usual, wording: wordingFor({ language, region: null, timeZone: null }, settings) };
  const promotion = yield* reducing(reduction, buyer);
  const wanted = { ...cart, renewals: [], renewedServices: [], promotion };
  const quoted = yield* Renewals.quoted(wanted, buyer);
  // Staff put an order together step by step, and are told the first thing that is in the way.
  const [refused] = [
    ...Array.getFailures(quoted.products),
    ...Array.getFailures(quoted.domains),
    ...Array.getFailures([quoted.promotion]),
  ];
  if (refused !== undefined) return yield* refused;
  return yield* CartQuotes.quoteOf(wanted, quoted, buyer, currency, yield* TaxIdStates.ofPayer);
});

/** Records what was agreed for one order as a promotion that nobody can use again, and gives its code. */
const codeOf = Effect.fnUntraced(function* (reduction: Reduction | null) {
  if (Predicate.isNull(reduction)) return null;
  if (reduction._tag === "Code") return reduction.code;
  const { today } = yield* Office;
  const { discount, recurring, renewals } = reduction;
  const code = yield* Promotions.secretCode;
  yield* Promotions.add({
    code,
    discount,
    recurring,
    renewals,
    cycles: [],
    products: [],
    domains: null,
    startsOn: today,
    endsOn: today,
    maxUses: 1,
    oncePerCustomer: false,
    newCustomersOnly: false,
    presentCustomersOnly: false,
    groups: [],
    notes: "",
  });
  return code;
});

/** Orders something for the customer, as staff have agreed it with them. */
export const sell = Effect.fn("Selling.sell")(function* ({ cart, invoicing, isAccepted, isConfirmed, ...sale }: Sale) {
  const { customer } = yield* Account;
  const { settings, today } = yield* Office;
  const { buyer } = yield* sellingTo;
  const { domains, products, reduction } = cart;
  const promotion = yield* codeOf(reduction);
  if (Predicate.isNotNull(promotion)) yield* Pricing.lockPromotion(promotion);
  const priced = yield* Renewals.cart({ products, domains, renewals: [], renewedServices: [], promotion }, buyer);
  const isPaid = invoicing === "none";
  const booked = yield* Orders.book(priced, { ...sale, isPaid, asking: "staff" });
  const { id, number } = booked.order;
  if (isConfirmed) yield* mailCustomer(customer.id, { _tag: "OrderConfirmation", orderId: id });
  const invoice = isPaid
    ? null
    : yield* Invoices.raise({
        lines: booked.lines,
        due: CalendarDate.addDays(today, settings.firstInvoiceDays),
        orderId: id,
        gateway: sale.gateway ?? undefined,
        announce: invoicing === "sent",
      });
  if (isPaid) {
    yield* Effect.forEach(booked.services, (service) => Services.paid(service.id), { discard: true });
    yield* Effect.forEach(booked.domains, Domains.paid, { discard: true });
    yield* Acceptance.paid(id);
  }
  if (isAccepted) yield* Acceptance.acceptOwn(id);
  return { id, number, invoice: invoice && Struct.pick(invoice, ["id", "number", "status"]) };
});
