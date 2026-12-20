/** How a product is ordered: the form for it, and what becomes of it in the cart. */
import { Array, Option, pipe, Record, Schema } from "effect";

import { type Cart, CartDomain, CartProduct, languageFor } from "#domain/Cart";
import type { Choices } from "#domain/Choice";
import { Cycle } from "#domain/Cycle";
import { OptionId, OptionValueId } from "#domain/Ids";
import { Look, type StoreProduct } from "#domain/Store";
import { HostName } from "#domain/Text";

import { Item } from "../../Basket.ts";
import type { Wanted } from "./Trial.ts";

/** A domain that is ordered together with the product, or one that there is already. */
export const Source = Schema.Literals(["register", "transfer", "own"]);
export type Source = typeof Source.Type;

const { authCode, extras, language, name, years } = CartDomain.fields;

const Domain = Schema.Struct({ source: Source, name, years, authCode, extras, language });

/** What was chosen for an option. None of it means that the option is switched off. */
const Setting = Schema.Struct({
  value: OptionValueId,
  quantity: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1_000_000 })),
});

/** What was chosen for each option. */
export const Settings = Schema.Record(OptionId, Setting);

export const choicesOf = (settings: typeof Settings.Type): Choices =>
  Array.filter(Record.values(settings), ({ quantity }) => quantity > 0);

export const Configuration = Schema.Struct({
  cycle: Cycle,
  options: Settings,
  addons: CartProduct.fields.addons,
  /** Nothing if the product has no domain. */
  domain: Schema.NullOr(Domain),
});
export type Configuration = typeof Configuration.Type;
export type Written = typeof Configuration.Encoded;

/** What the configuration is about. */
export const Subject = Schema.Struct({
  productId: CartProduct.fields.productId,
  group: Item.fields.group,
  slug: Item.fields.slug,
  name: Item.fields.name,
  look: Look,
});
export type Subject = typeof Subject.Type;

/** The product as it is offered at first: in its shortest cycle, with as little as possible. */
export const usual = ({ offers, options, requireDomain }: StoreProduct): Written => ({
  cycle: offers[0].cycle,
  options: Record.fromEntries(
    Array.map(options, ({ id, kind, minimum, values }) => [
      id,
      { value: values[0].id, quantity: { select: 1, toggle: 0, quantity: minimum }[kind] },
    ]),
  ),
  addons: [],
  domain: requireDomain ? { source: "register", name: "", years: 1, authCode: null, extras: [], language: null } : null,
});

const productOf = (
  { addons, cycle, options }: Pick<Configuration, "addons" | "cycle" | "options">,
  productId: CartProduct["productId"],
  domain: HostName | null,
): CartProduct => ({
  productId,
  cycle,
  domain,
  choices: choicesOf(options),
  addons,
});

const domainsOf = (domain: Configuration["domain"]): ReadonlyArray<CartDomain> => {
  if (domain === null || domain.source === "own") return [];
  const { source: kind, ...terms } = domain;
  return [{ ...terms, kind, nameservers: [], language: languageFor(kind, terms.name, terms.language) }];
};

export const wantedOf = (configuration: Configuration, { group, name: called, productId, slug }: Subject): Wanted => ({
  items: [
    {
      product: productOf(configuration, productId, configuration.domain?.name ?? null),
      group,
      slug,
      name: called,
    },
  ],
  domains: domainsOf(configuration.domain),
  renewals: [],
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
