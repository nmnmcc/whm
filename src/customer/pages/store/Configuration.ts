/** How a product is ordered: the form for it, and what becomes of it in the cart. */
import { Array, Option, pipe, Record, Schema } from "effect";

import { choicesOf, Settings } from "#components/Choices";
import { type Cart, KeptDomain, CartProduct, languageFor, Quantity } from "#domain/Cart";
import { Cycle } from "#domain/Cycle";
import { ProductId, StockWaitId } from "#domain/Ids";
import { expects } from "#domain/Problem";
import { SshKey } from "#domain/SshKey";
import { type KeptStock, mostAwaited } from "#domain/StockWaits";
import { DomainSource, Look, type StoreProduct } from "#domain/Store";
import { HostName } from "#domain/Text";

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

/** So many servers can be configured at once, each by its name. As many can be waited for. */
export const mostServers = mostAwaited;

const Hosts = Schema.Array(HostName).check(
  Schema.isMinLength(1),
  Schema.isMaxLength(mostServers),
  Schema.makeFilter((hosts) => Array.dedupe(hosts).length === hosts.length, expects("unique")),
);

export const Configuration = Schema.Struct({
  quantity: Quantity,
  cycle: Cycle,
  options: Settings,
  addons: Extras,
  /** Nothing if the product has no domain. */
  domain: Schema.NullOr(Domain),
  /** The names of the servers, each of which is ordered by itself. Nothing if the product is none that has such a name. */
  hosts: Schema.NullOr(Hosts),
  /** The key that gets into them. Nothing if it is the password alone. */
  sshKey: Schema.NullOr(SshKey),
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
  /** The wait at whose end it was kept, if it was sold out. */
  waitId: Schema.NullOr(StockWaitId),
});
export type Subject = typeof Subject.Type;

/** How the link to a product may want it. */
interface Asked {
  readonly cycle?: Cycle;
  readonly domain?: DomainSource;
}

/** What somebody wanted who has waited for it. */
type Kept = Pick<KeptStock, "choices" | "quantity">;

const nothing: Kept = { choices: [], quantity: 1 };

/** What is known of a product before anybody has chosen anything. */
type Offered = Pick<StoreProduct, "addons" | "naming" | "offers" | "options" | "quantities" | "sources" | "takesKey">;

/** The product as it is offered at first: as it was asked for or else for the shortest time, with as little as possible. */
export const usual = (
  { addons, naming, offers, options, quantities, sources, takesKey }: Offered,
  asked: Asked,
  { choices, quantity }: Kept = nothing,
): Written => ({
  ...(naming === "hostname" && quantities === "several"
    ? { quantity: 1, hosts: Array.makeBy(quantity, () => "") }
    : { quantity, hosts: naming === "hostname" ? [""] : null }),
  // A key is safer than a password, so it is what they are asked for.
  sshKey: takesKey ? "" : null,
  leadsTo: "checkout",
  cycle: Option.getOrElse(
    Array.findFirst(offers, ({ cycle }) => cycle === asked.cycle),
    () => offers[0],
  ).cycle,
  options: Record.fromEntries(
    Array.map(options, ({ id, kind, minimum, values }) => [
      id,
      Option.getOrElse(
        Array.findFirst(choices, ({ value }) => Array.some(values, (offered) => offered.id === value)),
        () => ({ value: values[0].id, quantity: { select: 1, toggle: 0, quantity: minimum }[kind] }),
      ),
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
export const inCycle = (written: Written, { addons }: Pick<StoreProduct, "addons">, cycle: Cycle): Written => ({
  ...written,
  cycle,
  addons: Record.map(written.addons, (count, wanted) =>
    Array.some(addons, ({ id, offers }) => id === wanted && Array.some(offers, (offer) => offer.with === cycle))
      ? count
      : 0,
  ),
});

/** What is configured comes to one entry of a cart, or to one for each server. */
const productsOf = (
  { addons, cycle, options, quantity, sshKey }: Configuration,
  { productId, waitId }: Pick<Subject, "productId" | "waitId">,
  names: ReadonlyArray<HostName | null>,
): ReadonlyArray<CartProduct> =>
  Array.map(names, (domain) => ({
    ...(waitId === null ? {} : { waitId }),
    ...(sshKey === null ? {} : { sshKey }),
    productId,
    parentId: null,
    quantity,
    cycle,
    domain,
    choices: choicesOf(options),
    addons: Array.flatMap(Record.toEntries(addons), ([id, count]) =>
      count === 0 ? [] : [{ productId: ProductId.make(id), quantity: count }],
    ),
  }));

const namesOf = ({ domain, hosts }: Configuration): ReadonlyArray<HostName | null> => hosts ?? [domain?.name ?? null];

const domainsOf = (domain: Configuration["domain"]): ReadonlyArray<KeptDomain> => {
  if (domain === null) return [];
  const { source: kind, wanted: _, ...terms } = domain;
  // Any other name is there already, or is one of the operator's.
  if (kind !== "register" && kind !== "transfer") return [];
  return [{ ...terms, kind, nameservers: [], language: languageFor(kind, terms.name, terms.language) }];
};

export const wantedOf = (configuration: Configuration, { name: called, shelf, ...which }: Subject): Wanted => ({
  items: Array.map(productsOf(configuration, which, namesOf(configuration)), (product) => ({
    product,
    shelf,
    name: called,
  })),
  domains: domainsOf(configuration.domain),
});

/** A cart with what is configured and nothing else. */
export const cartWith = (
  configuration: Configuration,
  which: Pick<Subject, "productId" | "waitId">,
  names = namesOf(configuration),
): Cart => ({
  products: productsOf(configuration, which, names),
  domains: domainsOf(configuration.domain),
  renewals: [],
  renewedServices: [],
  promotion: null,
});

/** As much of a configuration as a price can be asked for while it is written. */
export const pricedOf = (written: Written, which: Pick<Subject, "productId" | "waitId">): Option.Option<Cart> =>
  pipe(
    Schema.decodeOption(Configuration)({ ...written, domain: null, hosts: null, sshKey: null }),
    Option.map((configuration) => {
      const chosen = { ...configuration, domain: Option.getOrNull(Schema.decodeUnknownOption(Domain)(written.domain)) };
      const { hosts } = written;
      // A name that is half written is that of a server as well.
      return hosts !== null && Array.isReadonlyArrayNonEmpty(hosts)
        ? cartWith(
            chosen,
            which,
            Array.map(hosts, (host) => Option.getOrNull(Schema.decodeOption(HostName)(host))),
          )
        : cartWith(chosen, which);
    }),
  );
