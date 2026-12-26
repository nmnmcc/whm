/**
 * How customers see the ways to pay: in which order, under which name, for
 * what they can use each, and from whom it takes how much in which currency.
 */
import { eq, sql } from "drizzle-orm";
import { Array, Effect, HashSet, Option, Result, Struct } from "effect";

import type { Amount } from "#domain/Amount";
import { NotFound } from "#domain/Errors";
import type { CustomerGroupId } from "#domain/Ids";
import type { GatewayName } from "#domain/Modules";
import { convert } from "#domain/Money";
import { usualWay, type WayHindrance, type WaySettings, type WaysTried, type WayView } from "#domain/Payments";
import type { CurrencyCode } from "#domain/Text";

import * as Currencies from "./Currencies.ts";
import { remembering } from "./database/Changes.ts";
import { Database, Writer } from "./database/Database.ts";
import { last } from "./database/Position.ts";
import { wayCurrencies, wayGroups, ways } from "./database/schema/index.ts";
import * as Modules from "./Modules.ts";
import { Account, audit, officeWording } from "./Operation.ts";
import { Registry } from "./plugins/Registry.ts";

const usual = (gateway: GatewayName): WayView => ({ gateway, ...usualWay });

/**
 * A way for each payment provider that the plugins bring, in the order in
 * which customers see them. Those about which nothing was decided follow the
 * others, as the plugins were loaded.
 */
export const list = remembering<ReadonlyArray<WayView>>()(
  "ways",
  Effect.all([
    Effect.map(Registry, Struct.get("gateway")),
    Database.use(({ read }) =>
      read.query.ways.findMany({
        with: { currencies: { orderBy: { currency: "asc" } }, groups: { orderBy: { groupId: "asc" } } },
        orderBy: { position: "asc", gateway: "asc" },
      }),
    ),
  ]).pipe(
    Effect.map(([modules, found]) => {
      const decided = Array.map(
        Array.filter(found, ({ gateway }) => modules.has(gateway)),
        ({ currencies, groups, ...way }): WayView => ({
          ...Struct.omit(way, ["position"]),
          currencies: Array.map(currencies, Struct.get("currency")),
          groups: Array.map(groups, Struct.get("groupId")),
        }),
      );
      const known = HashSet.fromIterable(Array.map(decided, Struct.get("gateway")));
      const others = Array.filter(Array.fromIterable(modules.keys()), (gateway) => !HashSet.has(known, gateway));
      return [...decided, ...Array.map(others, usual)];
    }),
    Effect.orDie,
    Effect.withSpan("Ways.list"),
  ),
);

/** What the operator decided about one way. */
export const of = (gateway: GatewayName) =>
  Effect.map(list, (all) =>
    Array.findFirst(all, (way) => way.gateway === gateway).pipe(Option.getOrElse(() => usual(gateway))),
  );

/** Whose money it is, as far as a way asks. */
export interface Payer {
  readonly currency: CurrencyCode;
  readonly groupId: CustomerGroupId | null;
}

export interface WayInUse {
  readonly way: WayView;
  /** What keeps it from taking anything from someone. */
  readonly hindrance: (payer: Payer) => WayHindrance | null;
  /** Whether it takes so much in a currency. Nothing stands for what is not known yet. */
  readonly takes: (amount: Amount, currency: CurrencyCode) => boolean;
}

/** The ways in use, in their order. A provider may take only some currencies, of which its way can convert into one. */
export const inUse = remembering<ReadonlyArray<WayInUse>>()(
  "waysInUse",
  Effect.gen(function* () {
    const offered = yield* Modules.offeredGateways;
    const all = yield* Currencies.list;
    const standard = Array.findFirst(all, Struct.get("isDefault"));
    /** What an amount in the default currency is worth in another. */
    const worth = (limit: Amount | null, code: CurrencyCode) =>
      Option.zipWith(
        Option.all([Option.fromNullOr(limit), standard]),
        Array.findFirst(all, (each) => each.code === code),
        ([amount, from], to) => convert(amount, from, to),
      );
    return yield* Effect.filterMapEffect(yield* list, (way) => {
      const { convertsTo, currencies, gateway, groups, maximum, minimum } = way;
      const isFor = (groupId: CustomerGroupId | null) =>
        Array.isReadonlyArrayEmpty(groups) || (groupId !== null && Array.contains(groups, groupId));
      return !Array.contains(offered, gateway)
        ? Effect.succeed(Result.failVoid)
        : Modules.gateway(gateway).pipe(
            Effect.map(({ currencies: taken }) => {
              const isIn = (currency: CurrencyCode) =>
                (Array.isReadonlyArrayEmpty(currencies) || Array.contains(currencies, currency)) &&
                (taken === undefined || Array.contains(taken, convertsTo ?? currency));
              return Result.succeed({
                way,
                hindrance: ({ currency, groupId }) => (isIn(currency) ? (isFor(groupId) ? null : "group") : "currency"),
                takes: (amount, currency) =>
                  amount <= 0 ||
                  (!Option.exists(worth(minimum, currency), (least) => amount < least) &&
                    !Option.exists(worth(maximum, currency), (most) => amount > most)),
              } satisfies WayInUse);
            }),
            Effect.orElseSucceed(() => Result.failVoid),
          );
    });
  }).pipe(Effect.withSpan("Ways.inUse")),
);

/** Which of the ways in use take so much from someone. */
export const taking = (all: ReadonlyArray<WayInUse>, payer: Payer, amount: Amount): ReadonlyArray<WayView> =>
  Array.filterMap(all, ({ hindrance, takes, way }) =>
    hindrance(payer) === null && takes(amount, payer.currency) ? Result.succeed(way) : Result.failVoid,
  );

/** Which of the ways in use the account has, and what is in the way of the others. */
export const tried = Effect.gen(function* () {
  const { customer } = yield* Account;
  return {
    customer: Struct.pick(customer, ["id", "name"]),
    currency: customer.currency,
    ways: Array.map(yield* inUse, ({ hindrance, way: { gateway } }) => ({ gateway, hindrance: hindrance(customer) })),
  } satisfies WaysTried;
}).pipe(Effect.withSpan("Ways.tried"));

const moduleOf = Effect.fnUntraced(function* (gateway: GatewayName) {
  const { gateway: modules } = yield* Registry;
  return yield* Effect.fromOption(Option.fromNullishOr(modules.get(gateway)), () => new NotFound());
});

export const save = Effect.fn("Ways.save")(function* (
  gateway: GatewayName,
  { currencies, groups, ...settings }: WaySettings,
) {
  const { label } = yield* moduleOf(gateway);
  const writer = yield* Writer;
  yield* writer
    .insert(ways)
    .values({ gateway, position: last(ways.position), ...settings })
    .onConflictDoUpdate({ target: ways.gateway, set: settings });
  yield* writer.delete(wayCurrencies).where(eq(wayCurrencies.gateway, gateway));
  yield* writer.delete(wayGroups).where(eq(wayGroups.gateway, gateway));
  if (Array.isReadonlyArrayNonEmpty(currencies)) {
    yield* writer.insert(wayCurrencies).values(Array.map(currencies, (currency) => ({ gateway, currency })));
  }
  if (Array.isReadonlyArrayNonEmpty(groups)) {
    yield* writer.insert(wayGroups).values(Array.map(groups, (groupId) => ({ gateway, groupId })));
  }
  const { language } = yield* officeWording;
  yield* audit({ _tag: "RecordSaved", record: "gateway", name: Modules.labelOf(label, gateway, language) });
});

/** Puts some ways into an order, before those that are not named. */
export const arrange = Effect.fn("Ways.arrange")(function* (gateways: ReadonlyArray<GatewayName>) {
  yield* Effect.forEach(gateways, moduleOf, { discard: true });
  const writer = yield* Writer;
  const rest = Array.filter(
    Array.map(
      yield* writer.select({ gateway: ways.gateway }).from(ways).orderBy(ways.position, ways.gateway),
      Struct.get("gateway"),
    ),
    (gateway) => !Array.contains(gateways, gateway),
  );
  const values = Array.map([...gateways, ...rest], (gateway, position) => ({ gateway, position }));
  if (Array.isReadonlyArrayNonEmpty(values)) {
    yield* writer
      .insert(ways)
      .values(values)
      .onConflictDoUpdate({ target: ways.gateway, set: { position: sql`excluded.position` } });
  }
  yield* audit({ _tag: "RecordsArranged", record: "gateway" });
});
