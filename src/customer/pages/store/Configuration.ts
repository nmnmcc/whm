/** How a product is ordered: the form for it, and what becomes of it in the cart. */
import { Array, Option, pipe, Record, Schema } from "effect";

import { type Cart, CartDomain, CartProduct, Quantity } from "#domain/Cart";
import type { Choices } from "#domain/Choice";
import { Cycle } from "#domain/Cycle";
import { OptionId, OptionValueId, ProductId } from "#domain/Ids";
import { Look, type StoreProduct } from "#domain/Store";
import { HostName } from "#domain/Text";

import { Item } from "../../Basket.ts";
import type { Wanted } from "./Trial.ts";

/** A domain that is ordered together with the product, or one that there is already. */
export const Source = Schema.Literals(["register", "transfer", "own"]);
export type Source = typeof Source.Type;

const { authCode, idProtection, name, years } = CartDomain.fields;

const Domain = Schema.Struct({ source: Source, name, years, authCode, idProtection });

/** What was chosen for an option. None of it means that the option is switched off. */
const Setting = Schema.Struct({
  value: OptionValueId,
  quantity: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1_000_000 })),
});

/** What was chosen for each option. */
export const Settings = Schema.Record(OptionId, Setting);

export const choicesOf = (settings: typeof Settings.Type): Choices =>
  Array.filter(Record.values(settings), ({ quantity }) => quantity > 0);

/** How many of each add-on. None of it means that it is not wanted. */
const Extras = Schema.Record(ProductId, Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1000 })));

export const Configuration = Schema.Struct({
  quantity: Quantity,
  cycle: Cycle,
  options: Settings,
  addons: Extras,
  /** Nothing if the product has no domain. */
  domain: Schema.NullOr(Domain),
});
export type Configuration = typeof Configuration.Type;
export type Written = typeof Configuration.Encoded;

/** What the configuration is about. */
export const Subject = Schema.Struct({
  productId: CartProduct.fields.productId,
  shelf: Item.fields.shelf,
  name: Item.fields.name,
  look: Look,
});
export type Subject = typeof Subject.Type;

/** The product as it is offered at first: in its shortest cycle, with as little as possible. */
export const usual = ({ addons, offers, options, requireDomain }: StoreProduct): Written => ({
  quantity: 1,
  cycle: offers[0].cycle,
  options: Record.fromEntries(
    Array.map(options, ({ id, kind, minimum, values }) => [
      id,
      { value: values[0].id, quantity: { select: 1, toggle: 0, quantity: minimum }[kind] },
    ]),
  ),
  addons: Record.fromEntries(Array.map(addons, ({ id }) => [id, 0])),
  domain: requireDomain ? { source: "register", name: "", years: 1, authCode: null, idProtection: false } : null,
});

const productOf = (
  { addons, cycle, options, quantity }: Pick<Configuration, "addons" | "cycle" | "options" | "quantity">,
  productId: CartProduct["productId"],
  domain: HostName | null,
): CartProduct => ({
  productId,
  parentId: null,
  quantity,
  cycle,
  domain,
  choices: choicesOf(options),
  addons: Array.flatMap(Record.toEntries(addons), ([id, count]) =>
    count === 0 ? [] : [{ productId: ProductId.make(id), quantity: count }],
  ),
});

const domainsOf = (domain: Configuration["domain"]): ReadonlyArray<CartDomain> => {
  if (domain === null || domain.source === "own") return [];
  const { source: kind, ...terms } = domain;
  return [{ ...terms, kind, nameservers: [] }];
};

export const wantedOf = (configuration: Configuration, { name: called, productId, shelf }: Subject): Wanted => ({
  items: [
    {
      product: productOf(configuration, productId, configuration.domain?.name ?? null),
      shelf,
      name: called,
    },
  ],
  domains: domainsOf(configuration.domain),
});

/** Stand for what is not written yet. No price depends on them. */
const anyDomain = HostName.make("example.com");
const anyCode = "code";

/** As much of a configuration as a price can be asked for while it is written. */
export const pricedOf = (written: Written, productId: CartProduct["productId"]): Option.Option<Cart> =>
  pipe(
    Schema.decodeOption(Configuration)({ ...written, domain: null }),
    Option.map((configuration) => {
      const domain = Option.getOrNull(Schema.decodeUnknownOption(Domain)(written.domain));
      const host = written.domain === null ? null : (domain?.name ?? anyDomain);
      return {
        products: [productOf(configuration, productId, host)],
        domains: Array.map(domainsOf(domain), (one) => ({ ...one, authCode: one.authCode ?? anyCode })),
        renewals: [],
        promotion: null,
      };
    }),
  );
