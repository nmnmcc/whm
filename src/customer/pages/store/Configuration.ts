/** How a product is ordered: the form for it, and what becomes of it in the cart. */
import { Array, Option, pipe, Record, Schema } from "effect";

import { choicesOf, Settings } from "#components/Choices";
import { type Cart, KeptDomain, CartProduct, languageFor, Quantity } from "#domain/Cart";
import { Cycle } from "#domain/Cycle";
import { ProductId } from "#domain/Ids";
import { DomainSource, Look, type StoreProduct } from "#domain/Store";
import type { HostName } from "#domain/Text";

import { NewItem } from "../../Basket.ts";
import type { Wanted } from "./Trial.ts";

const { authCode, extras, language, name, years } = KeptDomain.fields;

const Domain = Schema.Struct({
  source: DomainSource,
  /** What is looked for to find a new name. */
  wanted: Schema.String,
  name,
  years,
  authCode,
  extras,
  language,
});

/** How many of each add-on. None of it means that it is not wanted. */
const Extras = Schema.Record(ProductId, Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1000 })));

export const Configuration = Schema.Struct({
  quantity: Quantity,
  cycle: Cycle,
  options: Settings,
  addons: Extras,
  /** Nothing if the product has no domain. */
  domain: Schema.NullOr(Domain),
  /** Where whoever has configured it goes on. */
  leadsTo: Schema.Literals(["checkout", "cart"]),
});
export type Configuration = typeof Configuration.Type;
export type Written = typeof Configuration.Encoded;

/** What the configuration is about. */
export const Subject = Schema.Struct({
  productId: CartProduct.fields.productId,
  shelf: NewItem.fields.shelf,
  name: NewItem.fields.name,
  look: Look,
});
export type Subject = typeof Subject.Type;

/** How the link to a product may want it. */
interface Asked {
  readonly cycle?: Cycle;
  readonly domain?: DomainSource;
}

/** The product as it is offered at first: as it was asked for or else for the shortest time, with as little as possible. */
export const usual = ({ addons, offers, options, sources }: StoreProduct, asked: Asked): Written => ({
  quantity: 1,
  leadsTo: "checkout",
  cycle: Option.getOrElse(
    Array.findFirst(offers, ({ cycle }) => cycle === asked.cycle),
    () => offers[0],
  ).cycle,
  options: Record.fromEntries(
    Array.map(options, ({ id, kind, minimum, values }) => [
      id,
      { value: values[0].id, quantity: { select: 1, toggle: 0, quantity: minimum }[kind] },
    ]),
  ),
  addons: Record.fromEntries(Array.map(addons, ({ id }) => [id, 0])),
  domain: pipe(
    Array.findFirst(sources, (source) => source === asked.domain),
    Option.orElse(() => Array.head(sources)),
    Option.match({
      onNone: () => null,
      onSome: (source) => ({
        source,
        wanted: "",
        name: "",
        years: 1,
        authCode: null,
        extras: [],
        language: null,
      }),
    }),
  ),
});

/** The same in another cycle. An add-on that cannot be had in that goes. */
export const inCycle = (written: Written, { addons }: StoreProduct, cycle: Cycle): Written => ({
  ...written,
  cycle,
  addons: Record.map(written.addons, (count, wanted) =>
    Array.some(addons, ({ id, offers }) => id === wanted && Array.some(offers, (offer) => offer.with === cycle))
      ? count
      : 0,
  ),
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

const domainsOf = (domain: Configuration["domain"]): ReadonlyArray<KeptDomain> => {
  if (domain === null || domain.source === "own") return [];
  const { source: kind, wanted: _, ...terms } = domain;
  return [{ ...terms, kind, nameservers: [], language: languageFor(kind, terms.name, terms.language) }];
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

/** Stands for the code of a transfer that is not written yet. No price depends on it. */
const anyCode = "code";

/** As much of a configuration as a price can be asked for while it is written. */
export const pricedOf = (written: Written, productId: CartProduct["productId"]): Option.Option<Cart> =>
  pipe(
    Schema.decodeOption(Configuration)({ ...written, domain: null }),
    Option.map((configuration) => {
      const domain = Option.getOrNull(Schema.decodeUnknownOption(Domain)(written.domain));
      return {
        products: [productOf(configuration, productId, domain?.name ?? null)],
        domains: Array.map(domainsOf(domain), (one) => ({ ...one, authCode: one.authCode ?? anyCode })),
        renewals: [],
        renewedServices: [],
        promotion: null,
      };
    }),
  );
