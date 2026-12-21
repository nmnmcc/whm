/**
 * How customers see the ways to pay: in which order, under which name, which
 * of them an order offers, and in which currency each takes what they owe.
 */
import { Array, Effect, Option, Order, Struct } from "effect";

import { gateways, GatewayName } from "#domain/Modules";
import type { WaySettings, WayView } from "#domain/Payments";

import { remembering } from "./database/Changes.ts";
import { Database, Writer } from "./database/Database.ts";
import { ways } from "./database/schema/index.ts";
import { audit, officeWording } from "./Operation.ts";

/** A way about which the operator has decided nothing. */
const usual = (gateway: GatewayName): WayView => ({ gateway, name: {}, position: 0, atOrder: true, convertsTo: null });

const byPosition = Order.mapInput(Order.Number, Struct.get<WayView, "position">("position"));

/** Every way there is, in the order in which customers see them. Of the same position, they keep the order of their names. */
export const list = remembering<ReadonlyArray<WayView>>()(
  "ways",
  Database.use(({ read }) => read.query.ways.findMany()).pipe(
    Effect.map((decided) =>
      Array.sort(
        Array.map(GatewayName.literals, (gateway) =>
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
  const writer = yield* Writer;
  yield* writer
    .insert(ways)
    .values({ gateway, ...settings })
    .onConflictDoUpdate({ target: ways.gateway, set: settings });
  const { messages } = yield* officeWording;
  yield* audit({
    _tag: "RecordSaved",
    record: "gateway",
    name: gateways[gateway].label || messages.modules.bankTransfer,
  });
});
