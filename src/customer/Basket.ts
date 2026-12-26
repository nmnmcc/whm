/**
 * What someone wants to order. Their browser keeps it until they do, also
 * while they sign in, and when they come back another day. The server knows
 * nothing of it, so that a page shows it only after it was read here.
 */
import { Array, DateTime, Effect, Layer, Option, pipe, Schema, SchemaTransformation, Struct } from "effect";
import { SecureRandom } from "effect/crypto";
import { KeyValueStore } from "effect/persistence";
import { Command, Component, UiSchema } from "effect/ui";
import { HtmlSubscription } from "effect/ui/html";

import { CartProduct, KeptDomain, saidLast } from "#domain/Cart";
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
export const NewItem = Schema.Struct({
  product: Schema.Struct(Struct.omit(CartProduct.fields, saidLast)),
  shelf: Schema.NullOr(Shelf),
  name: FoundText,
});
export type NewItem = typeof NewItem.Type;

/** The same in the basket, where its ID tells it from another that was configured alike. */
export const Item = Schema.Struct({ id: Schema.String, ...NewItem.fields });
export type Item = typeof Item.Type;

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
  domains: fitting(KeptDomain),
  promotion: fittingOrNone(PromotionCode),
  referral: fittingOrNone(Referral),
});
export type Contents = typeof Contents.Type;

export const empty: Contents = {
  items: [],
  domains: [],
  promotion: null,
  referral: null,
};

export const Change = UiSchema.TaggedEnum({
  /** Something was chosen. A domain that is in already is had as it was chosen last. */
  Added: { items: Schema.Array(NewItem), domains: Schema.Array(KeptDomain) },
  /** Something that is in is had in another way, or is in again after it was removed. */
  Put: { items: Schema.Array(Item), domains: Schema.Array(KeptDomain) },
  /** Another domain takes the place of one, also for the products that are ordered with it. */
  Replaced: { name: HostName, by: KeptDomain },
  ItemRemoved: { id: Schema.String },
  DomainRemoved: { name: HostName },
  PromotionChosen: { promotion: Schema.NullOr(PromotionCode) },
  /** Nobody has brought the customer, if they say so. */
  Referred: { referral: Schema.NullOr(Referral) },
  Ordered: {},
});
export type Change = typeof Change.Type;

/** Puts each in the place that it has already, or behind the others. */
const withAll = <A>(there: ReadonlyArray<A>, put: ReadonlyArray<A>, nameOf: (entry: A) => string): ReadonlyArray<A> =>
  Array.reduce(put, there, (entries, entry) =>
    pipe(
      Array.findFirstIndex(entries, (other) => nameOf(other) === nameOf(entry)),
      Option.match({
        onNone: () => [...entries, entry],
        onSome: (index) => Array.map(entries, (other, position) => (position === index ? entry : other)),
      }),
    ),
  );

/** The basket after a change, with an ID for each thing that comes in. */
export const changed = (contents: Contents, change: Change, ids: ReadonlyArray<string>): Contents => {
  const put = (items: ReadonlyArray<Item>, domains: ReadonlyArray<KeptDomain>): Contents => ({
    ...contents,
    items: withAll(contents.items, items, Struct.get("id")),
    domains: withAll(contents.domains, domains, Struct.get("name")),
  });
  return Change.match(change, {
    Added: ({ domains, items }) =>
      put(
        Array.zipWith(ids, items, (id, item) => ({ id, ...item })),
        domains,
      ),
    Put: ({ domains, items }) => put(items, domains),
    Replaced: ({ by, name }) => ({
      ...contents,
      items: Array.map(contents.items, (item) =>
        item.product.domain === name ? { ...item, product: { ...item.product, domain: by.name } } : item,
      ),
      domains: withAll(
        Array.filter(contents.domains, (domain) => domain.name !== by.name || domain.name === name),
        [by],
        (domain) => (domain.name === name ? by.name : domain.name),
      ),
    }),
    ItemRemoved: ({ id }) => ({ ...contents, items: Array.filter(contents.items, (item) => item.id !== id) }),
    DomainRemoved: ({ name }) => ({
      ...contents,
      domains: Array.filter(contents.domains, (domain) => domain.name !== name),
    }),
    PromotionChosen: ({ promotion }) => ({ ...contents, promotion }),
    Referred: ({ referral }) => ({ ...contents, referral }),
    // Who brought the customer also counts for what they order next.
    Ordered: () => ({ ...empty, referral: contents.referral }),
  });
};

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
      const { uuidV4 } = yield* SecureRandom.SecureRandom;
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
          const ids = yield* Effect.forEach(change._tag === "Added" ? change.items : [], () => uuidV4());
          const contents = changed(current, change, ids);
          // A browser that keeps nothing still has it as long as the page is open.
          yield* Effect.ignore(store.set(key, contents));
          return contents;
        });
    }),
  ).pipe(Layer.provide(SecureRandom.layerWebCrypto));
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

export const countOf = ({ domains, items }: Contents): number => items.length + domains.length;
