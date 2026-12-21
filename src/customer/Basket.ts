/**
 * What someone wants to order. Their browser keeps it until they do, also
 * while they sign in, and when they come back another day. The server knows
 * nothing of it, so that a page shows it only after it was read here.
 */
import { Array, DateTime, Effect, Equal, Option, pipe, Schema, SchemaTransformation, Struct } from "effect";
import { KeyValueStore } from "effect/persistence";
import { Command, Component, UiSchema } from "effect/ui";
import { HtmlSubscription } from "effect/ui/html";

import { CartDomain, CartProduct, CartRenewal, saidLast } from "#domain/Cart";
import { DomainId, ServiceId } from "#domain/Ids";
import { PromotionCode } from "#domain/Promotions";
import { HostName, Line, Slug } from "#domain/Text";
import { FoundText } from "#domain/Translated";

/** Where a product is in the store, which leads back to it. */
export const Shelf = Schema.Struct({ group: Slug, product: Slug });

/**
 * A configured product, or an add-on for a service, which has no shelf. Its
 * name says what it was if it is sold no more. What may hold a password is
 * asked when it is ordered, so that the browser never keeps one.
 */
export const Item = Schema.Struct({
  product: Schema.Struct(Struct.omit(CartProduct.fields, saidLast)),
  shelf: Schema.NullOr(Shelf),
  name: FoundText,
});
export type Item = typeof Item.Type;

/** A domain of the customer that is renewed. The cart can name it also when nobody is signed in. */
export const Renewal = Schema.Struct({ ...CartRenewal.fields, name: HostName });
export type Renewal = typeof Renewal.Type;

/** A service of the customer that is renewed before it is due, by the name that it has. */
export const RenewedService = Schema.Struct({ id: ServiceId, name: Schema.String });
export type RenewedService = typeof RenewedService.Type;

/** Who brought the customer. After a while it does not count any more. */
const Referral = Schema.Struct({ code: Line, until: Schema.DateTimeUtc });

/** Nothing stands for what does not fit, such as something that an earlier version of wsctl has kept. */
const fittingOrNone = <A, I>(value: Schema.Codec<A, I>) =>
  Schema.NullOr(value).pipe(Schema.catchDecoding(() => Effect.succeedSome(null)));

/** The entries that do fit. There are none of a kind that an earlier version did not know. */
const fitting = <A, I>(entry: Schema.Codec<A, I>) =>
  Schema.Array(Schema.OptionFromNullOr(entry).pipe(Schema.catchDecoding(() => Effect.succeedSome(Option.none())))).pipe(
    Schema.decodeTo(
      Schema.Array(Schema.toType(entry)),
      SchemaTransformation.transform<ReadonlyArray<A>, ReadonlyArray<Option.Option<A>>>({
        decode: Array.getSomes,
        encode: Array.map(Option.some),
      }),
    ),
    Schema.withDecodingDefaultTypeKey(Effect.succeed([])),
  );

export const Contents = Schema.Struct({
  items: fitting(Item),
  domains: fitting(CartDomain),
  renewals: fitting(Renewal),
  renewedServices: fitting(RenewedService),
  promotion: fittingOrNone(PromotionCode),
  referral: fittingOrNone(Referral),
});
export type Contents = typeof Contents.Type;

export const empty: Contents = {
  items: [],
  domains: [],
  renewals: [],
  renewedServices: [],
  promotion: null,
  referral: null,
};

export const Change = UiSchema.TaggedEnum({
  /** Something was put in, or a domain that is in already was changed. */
  Added: { items: Schema.Array(Item), domains: Schema.Array(CartDomain), renewals: Schema.Array(Renewal) },
  ItemRemoved: { item: Item },
  DomainRemoved: { name: HostName },
  RenewalRemoved: { domainId: DomainId },
  ServicesRenewed: { services: Schema.Array(RenewedService) },
  RenewedServiceRemoved: { id: ServiceId },
  PromotionChosen: { promotion: Schema.NullOr(PromotionCode) },
  Referred: { referral: Referral },
  Ordered: {},
});
export type Change = typeof Change.Type;

/** Puts a domain in the place that it has already, or behind the others. */
const withDomain = <A extends { readonly name: HostName }>(domains: ReadonlyArray<A>, domain: A): ReadonlyArray<A> =>
  pipe(
    Array.findFirstIndex(domains, ({ name }) => name === domain.name),
    Option.match({
      onNone: () => [...domains, domain],
      onSome: (index) => Array.map(domains, (other, position) => (position === index ? domain : other)),
    }),
  );

export const changed = (contents: Contents, change: Change): Contents =>
  Change.match(change, {
    Added: ({ domains, items, renewals }) => ({
      ...contents,
      items: [...contents.items, ...items],
      domains: Array.reduce(domains, contents.domains, withDomain),
      renewals: Array.reduce(renewals, contents.renewals, withDomain),
    }),
    // Of several that are the same, only one goes.
    ItemRemoved: ({ item }) => ({
      ...contents,
      items: pipe(
        Array.findFirstIndex(contents.items, (other) => Equal.equals(other, item)),
        Option.match({ onNone: () => contents.items, onSome: (index) => Array.remove(contents.items, index) }),
      ),
    }),
    DomainRemoved: ({ name }) => ({
      ...contents,
      domains: Array.filter(contents.domains, (domain) => domain.name !== name),
    }),
    RenewalRemoved: ({ domainId }) => ({
      ...contents,
      renewals: Array.filter(contents.renewals, (renewal) => renewal.domainId !== domainId),
    }),
    ServicesRenewed: ({ services }) => ({
      ...contents,
      renewedServices: Array.dedupeWith(
        [...contents.renewedServices, ...services],
        (one, other) => one.id === other.id,
      ),
    }),
    RenewedServiceRemoved: ({ id }) => ({
      ...contents,
      renewedServices: Array.filter(contents.renewedServices, (renewed) => renewed.id !== id),
    }),
    PromotionChosen: ({ promotion }) => ({ ...contents, promotion }),
    Referred: ({ referral }) => ({ ...contents, referral }),
    // Who brought the customer also counts for what they order next.
    Ordered: () => ({ ...empty, referral: contents.referral }),
  });

const Message = UiSchema.TaggedEnum({ Changed: { change: Change }, CameBack: {}, Read: { contents: Contents } });

const key = "wsctl-cart";

/** Reads what the browser keeps, and changes it on the way. Another tab may have changed it since the last time. */
export class Keep extends Command.Service<Keep>()("customer/Basket/Keep", {
  args: { change: Schema.NullOr(Change), known: Schema.toType(Contents) },
  success: Schema.toType(Contents),
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const store = KeyValueStore.toSchemaStore(yield* KeyValueStore.KeyValueStore, Contents);
      return ({ change, known }) =>
        Effect.gen(function* () {
          const now = yield* DateTime.now;
          const kept = yield* store.get(key).pipe(
            Effect.map(Option.getOrElse(() => known)),
            Effect.catchTags({
              SchemaError: () => Effect.succeed(empty),
              KeyValueStoreError: () => Effect.succeed(known),
            }),
          );
          const { referral } = kept;
          const current = {
            ...kept,
            referral: referral !== null && DateTime.isLessThan(now, referral.until) ? referral : null,
          };
          if (change === null) return current;
          const contents = changed(current, change);
          // A browser that keeps nothing still has it as long as the page is open.
          yield* Effect.ignore(store.set(key, contents));
          return contents;
        });
    }),
  );
}

const keeping = (change: Change | null, known: Contents) =>
  Keep.make({ change, known }).pipe(Command.map((contents) => Message.Read({ contents })));

export const Basket = Component.define({
  name: "Basket",
  model: Schema.Struct({ contents: Contents, isRead: Schema.Boolean }),
  message: Message,
  shares: { value: ({ model }) => model, receives: ["Changed"] },
  // What the browser keeps is newer than what it has of this page in its history.
  restore: false,
}).make({
  init: ($) => $.set({ contents: empty, isRead: false }).run(keeping(null, empty)),
  update: {
    Changed: ($, { change }) => $.run(keeping(change, $.model.contents)),
    CameBack: ($) => $.run(keeping(null, $.model.contents)),
    Read: (_, { contents }) => ({ contents, isRead: true }),
  },
  subscriptions: () => [HtmlSubscription.onWindow("focus", () => Message.CameBack())],
});

/** How the basket is kept. */
export const layer = Keep.layer;

/** The message with which a page changes the basket: `$.send(Basket, changing(…))`. */
export const changing = (change: Change) => Message.Changed({ change });

/** The renewals as they are ordered. */
export const renewedOf = (renewals: ReadonlyArray<Renewal>): ReadonlyArray<CartRenewal> =>
  Array.map(renewals, Struct.omit(["name"]));

export const countOf = ({ domains, items, renewals, renewedServices }: Contents): number =>
  items.length + domains.length + renewals.length + renewedServices.length;
