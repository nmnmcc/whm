/**
 * How customers see the ways to pay: in which order, under which name, which
 * of them an order offers, and in which currency each takes what they owe.
 */
import { Array, Effect, Option, Order, Struct } from "effect";

import { NotFound } from "#domain/Errors";
import type { GatewayName } from "#domain/Modules";
import type { WaySettings, WayView } from "#domain/Payments";

import { remembering } from "./database/Changes.ts";
import { Database, Writer } from "./database/Database.ts";
import { ways } from "./database/schema/index.ts";
import { labelOf } from "./Modules.ts";
import { audit, officeWording } from "./Operation.ts";
import { Registry } from "./plugins/Registry.ts";

/** A way about which the operator has decided nothing. */
const usual = (gateway: GatewayName): WayView => ({ gateway, name: {}, position: 0, atOrder: true, convertsTo: null });

const byPosition = Order.mapInput(Order.Number, Struct.get<WayView, "position">("position"));

/**
 * A way for each payment provider that the plugins bring, in the order in
 * which customers see them. Of the same position, they keep the order in
 * which the plugins were loaded.
 */
export const list = remembering<ReadonlyArray<WayView>>()(
  "ways",
  Effect.all([
    Effect.map(Registry, Struct.get("gateway")),
    Database.use(({ read }) => read.query.ways.findMany()),
  ]).pipe(
    Effect.map(([modules, decided]) =>
      Array.sort(
        Array.map(Array.fromIterable(modules.keys()), (gateway) =>
          Array.findFirst(decided, (way) => way.gateway === gateway).pipe(Option.getOrElse(() => usual(gateway))),
        ),
        byPosition,
      ),
    ),
    Effect.orDie,
    Effect.withSpan("Ways.list"),
  ),
);

/** What the operator decided about one way. */
export const of = (gateway: GatewayName) =>
  Effect.map(list, (all) =>
    Array.findFirst(all, (way) => way.gateway === gateway).pipe(Option.getOrElse(() => usual(gateway))),
  );

export const save = Effect.fn("Ways.save")(function* (gateway: GatewayName, settings: WaySettings) {
  const module = yield* Effect.fromOption(
    Option.fromNullishOr((yield* Registry).gateway.get(gateway)),
    () => new NotFound(),
  );
  const writer = yield* Writer;
  yield* writer
    .insert(ways)
    .values({ gateway, ...settings })
    .onConflictDoUpdate({ target: ways.gateway, set: settings });
  const { language } = yield* officeWording;
  yield* audit({ _tag: "RecordSaved", record: "gateway", name: labelOf(module.label, gateway, language) });
});
