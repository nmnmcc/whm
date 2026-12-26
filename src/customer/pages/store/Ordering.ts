/** What an order says besides what is in the cart, as the form of the checkout holds it, and the order that comes of it. */
import { Array, Option, Record, Result, Schema, Struct } from "effect";

import type { Wording } from "#components/Words";
import { Amount } from "#domain/Amount";
import { Cart, CartProduct } from "#domain/Cart";
import { answersOf, type AskedField, questionOf } from "#domain/CustomFields";
import { PayMethodId } from "#domain/Ids";
import { GatewayName } from "#domain/Modules";
import { type FirstOrder, Placement } from "#domain/Orders";
import type { PayMethodView, WayToPay } from "#domain/Payments";
import { Questions } from "#domain/Questions";
import type { SiteView } from "#domain/Site";
import type { CartQuote } from "#domain/Store";
import { OptionalCode } from "#domain/Text";
import { moduleName, ownWayName } from "#localization/Cells";

import { Agreed } from "../../Agreement.ts";
import { methodName } from "../billing/Charged.ts";
import type { Priced } from "./Priced.ts";

export const OrderInput = Schema.Struct({
  ...Struct.pick(Placement.fields, ["notes"]),
  /** The number that the order has with whoever buys. */
  purchaseOrder: OptionalCode,
  /** The value of the way by which it is paid. There is none for what costs nothing. */
  way: Schema.NullOr(Schema.String),
  /** What is asked of each product, by its ID in the basket. */
  products: Schema.Record(Schema.String, Schema.Struct({ questions: Questions })),
  /**
   * The passwords among it. Nobody is asked for them where somebody else decides about the order, who could not read
   * them.
   */
  passwords: Schema.Record(
    Schema.String,
    Schema.Struct({ questions: Questions, ...Struct.pick(CartProduct.fields, ["rootPassword"]) }),
  ),
  /** What the registry of each domain asks, by its name. */
  domains: Schema.Record(Schema.String, Schema.Struct({ questions: Questions })),
  isAgreed: Agreed,
});
export type OrderWritten = typeof OrderInput.Encoded;

/** A payment method that is kept, or a way to pay that the operator offers. */
export const OrderWay = Schema.Struct({
  value: Schema.String,
  label: Schema.String,
  gateway: GatewayName,
  payMethodId: Schema.NullOr(PayMethodId),
});
export type OrderWay = typeof OrderWay.Type;

/** What stands beside the fields: the cart as it was priced, for whom, who brought the customer, and what they can pay with. */
export const Ordering = Schema.Struct({
  ids: Schema.Array(Schema.String),
  cart: Cart,
  ...Struct.pick(Placement.fields, ["referrer", "registrant"]),
  total: Amount,
  ways: Schema.Array(OrderWay),
});

/** The ways that take the order, and what is kept with any of them, which comes first, as it takes the least work. */
export const orderWays = (
  words: Wording,
  methods: ReadonlyArray<PayMethodView>,
  ways: ReadonlyArray<WayToPay>,
): ReadonlyArray<OrderWay> => [
  ...Array.map(
    Array.filter(methods, (method) => Array.some(ways, ({ gateway }) => gateway === method.gateway)),
    (method) => ({
      value: method.id,
      label: methodName(method),
      gateway: method.gateway,
      payMethodId: method.id,
    }),
  ),
  ...Array.map(ways, (way) => ({
    value: way.gateway,
    label: ownWayName(way, words) ?? moduleName(way.gateway, words.naming),
    gateway: way.gateway,
    payMethodId: null,
  })),
];

export const wayIn = (ways: ReadonlyArray<OrderWay>, chosen: string | null): OrderWay | null =>
  Option.getOrNull(Array.findFirst(ways, ({ value }) => value === chosen));

const nothing = { questions: [] };

const saidOf = <A>(all: Readonly<Record<string, A>>, key: string | undefined) =>
  Option.getOrElse(key === undefined ? Option.none<A>() : Record.get(all, key), () => nothing);

/** The order as it is placed, with every answer at what it is about. A code that does not count is not a part of it. */
export const placementOf = (
  { domains, notes, passwords, products, purchaseOrder, way }: typeof OrderInput.Type,
  { cart, ids, referrer, registrant, total, ways }: typeof Ordering.Type,
): FirstOrder["order"] => ({
  registrant,
  gateway: wayIn(ways, way)?.gateway ?? null,
  notes,
  purchaseOrder,
  referrer,
  total,
  cart: {
    ...cart,
    products: Array.map(cart.products, (product, index) => {
      const { questions, ...root } = saidOf(passwords, ids[index]);
      return { ...product, ...root, answers: answersOf([...saidOf(products, ids[index]).questions, ...questions]) };
    }),
    domains: Array.map(cart.domains, (domain) => ({
      ...domain,
      answers: answersOf(saidOf(domains, domain.name).questions),
    })),
  },
});

/** What costs nothing today can still cost something later, such as after a trial. */
export const isPaidFor = ({ later, total }: CartQuote): boolean => total > 0 || Array.isReadonlyArrayNonEmpty(later);

const asking = (fields: ReadonlyArray<AskedField>) => ({
  questions: Array.map(fields, (field) => questionOf(field)),
});

/** What an order begins with. They pay as they did the last time, or in the way that stands first. */
export const beginningOrder = (
  { ids, quote }: Priced,
  ways: ReadonlyArray<OrderWay>,
  {
    gateway = null,
    isForQuote = false,
    site,
  }: {
    readonly gateway?: GatewayName | null | undefined;
    /** The rules are accepted with the quote then, and not when it is made. */
    readonly isForQuote?: boolean;
    readonly site: SiteView;
  },
): OrderWritten => {
  const products = Array.zipWith(ids, quote.products, (id, { fields }) => {
    const [others, passwords] = Array.partition(fields, (field) =>
      field.shape._tag === "Password" ? Result.succeed(field) : Result.fail(field),
    );
    return { id, others, passwords };
  });
  return {
    way: isPaidFor(quote)
      ? Array.findFirst(ways, (way) => way.gateway === gateway).pipe(
          Option.orElse(() => Array.head(ways)),
          Option.match({ onNone: () => null, onSome: ({ value }) => value }),
        )
      : null,
    notes: "",
    purchaseOrder: "",
    products: Record.fromEntries(Array.map(products, ({ id, others }) => [id, asking(others)])),
    passwords: isForQuote
      ? {}
      : Record.fromEntries(Array.map(products, ({ id, passwords }) => [id, asking(passwords)])),
    domains: Record.fromEntries(Array.map(quote.domains, ({ fields, name }) => [name, asking(fields)])),
    isAgreed: isForQuote || site.termsUrl === null,
  };
};
