/** What the form for a new order holds, and what is sent of it. */
import { Array, Option, pipe, Record, Schema, Struct } from "effect";

import { choicesOf, Settings } from "#components/Choices";
import { isOrderable } from "#domain/Cart";
import { answersOf, Questions } from "#domain/CustomFields";
import { ProductId } from "#domain/Ids";
import type { SellableProduct } from "#domain/Selling";
import { OwnFees, Sale, SoldCart, SoldDomain, SoldProduct } from "#domain/Selling";

/** How many of an add-on are sold, and at which price. None of it means that it is not wanted. */
export const Extra = Schema.Struct({
  quantity: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1000 })),
  fees: Schema.NullOr(OwnFees),
});

const Item = Schema.Struct({
  ...Struct.omit(SoldProduct.fields, ["addons", "choices", "parentId"]),
  settings: Settings,
  extras: Schema.Record(ProductId, Extra),
});
export type WrittenItem = typeof Item.Encoded;

export const OrderInput = Schema.Struct({
  ...Struct.omit(Sale.fields, ["cart"]),
  products: Schema.Array(Item),
  domains: Schema.Array(Schema.Struct({ ...Struct.omit(SoldDomain.fields, ["answers"]), questions: Questions })),
  reduction: SoldCart.fields.reduction,
}).check(...isOrderable);
export type OrderInput = typeof OrderInput.Type;
export type Written = typeof OrderInput.Encoded;

/** A product as it is sold at first: in its shortest cycle, with as little as possible. */
export const usual = ({ id, offers, payType }: SellableProduct): WrittenItem => ({
  productId: id,
  quantity: 1,
  cycle: pipe(
    Array.head(offers),
    Option.map(Struct.get("cycle")),
    Option.getOrElse(() => (payType === "recurring" ? "monthly" : payType)),
  ),
  domain: null,
  fees: null,
  settings: {},
  extras: {},
});

/** Whether each product that needs a domain has one. Without it, what the order comes to would only be refused. */
export const hasDomains =
  (offered: ReadonlyArray<Pick<SellableProduct, "id" | "requireDomain">>) =>
  ({ products }: OrderInput): boolean =>
    Array.every(
      products,
      ({ domain, productId }) =>
        domain !== null || !Array.some(offered, ({ id, requireDomain }) => id === productId && requireDomain),
    );

export const saleOf = ({ domains, products, reduction, ...sale }: OrderInput): Sale => ({
  ...sale,
  cart: {
    domains: Array.map(domains, ({ questions, ...domain }) => ({ ...domain, answers: answersOf(questions) })),
    reduction,
    products: Array.map(products, ({ extras, settings, ...product }) => ({
      ...product,
      parentId: null,
      choices: choicesOf(settings),
      addons: Array.filter(
        Array.map(Record.toEntries(extras), ([productId, extra]) => ({ productId, ...extra })),
        ({ quantity }) => quantity > 0,
      ),
    })),
  },
});
