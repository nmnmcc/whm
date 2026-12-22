/** What the form for a new order holds, and what is sent of it. */
import { Array, Option, pipe, Record, Result, Schema, Struct } from "effect";

import { choicesOf, Settings } from "#components/Choices";
import { isOrderable } from "#domain/Cart";
import { withAnswers, withQuestions } from "#domain/CustomFields";
import { ProductId } from "#domain/Ids";
import { noNumber } from "#domain/Problem";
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

const Wanted = withQuestions(SoldDomain.fields);

export const OrderInput = Schema.Struct({
  ...Struct.omit(Sale.fields, ["cart"]),
  products: Schema.Array(Item),
  domains: Schema.Array(Wanted),
  reduction: SoldCart.fields.reduction,
}).check(...isOrderable);
export type OrderInput = typeof OrderInput.Type;
export type Written = typeof OrderInput.Encoded;

/** A product as it is sold at first: in its shortest cycle, with as little as possible. What the catalogue has no price for needs one. */
export const usual = ({ id, offers, payType }: SellableProduct): WrittenItem => ({
  productId: id,
  quantity: 1,
  cycle: pipe(
    Array.head(offers),
    Option.map(Struct.get("cycle")),
    Option.getOrElse(() => (payType === "recurring" ? "monthly" : payType)),
  ),
  domain: null,
  fees: payType !== "free" && Array.isReadonlyArrayEmpty(offers) ? { price: noNumber, setup: 0 } : null,
  settings: {},
  extras: {},
});

const cartOf = ({
  domains,
  products,
  reduction,
}: Pick<OrderInput, "domains" | "products" | "reduction">): SoldCart => ({
  domains: Array.map(domains, withAnswers),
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
});

export const saleOf = (input: OrderInput): Sale => ({
  ...Struct.omit(input, ["domains", "products", "reduction"]),
  cart: cartOf(input),
});

const readItem = Schema.decodeOption(Item);
const readDomain = Schema.decodeOption(Wanted);
const readReduction = Schema.decodeOption(SoldCart.fields.reduction);
const isCart = Schema.is(SoldCart);

/** A product that has no price yet: it needs a domain, or something else is not filled in. */
interface OpenItem {
  readonly item: WrittenItem;
  readonly lacks: "domain" | "rest";
}

/** What of an order is filled in completely, as far as it can be ordered, and what is not. */
export const soFar = (
  { domains, products, reduction }: Written,
  offered: ReadonlyArray<Pick<SellableProduct, "id" | "requireDomain">>,
) => {
  const needsDomain = ({ domain, productId }: WrittenItem) =>
    domain === null && Array.some(offered, ({ id, requireDomain }) => id === productId && requireDomain);
  const [items, openItems] = Array.partition(products, (item): Result.Result<typeof Item.Type, OpenItem> =>
    needsDomain(item)
      ? Result.fail({ item, lacks: "domain" })
      : Result.fromOption(readItem(item), () => ({ item, lacks: "rest" })),
  );
  const [names, openNames] = Array.partition(domains, (domain) =>
    Result.fromOption(readDomain(domain), () => domain.name),
  );
  const taken = readReduction(reduction);
  const cart = cartOf({
    products: items,
    // Nobody pays for the same domain twice. The form says that it is there twice.
    domains: Array.dedupeWith(names, (one, other) => one.name === other.name),
    reduction: Option.getOrNull(taken),
  });
  return { cart: isCart(cart) ? cart : null, openItems, openNames, isReductionOpen: Option.isNone(taken) };
};
