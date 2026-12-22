/**
 * What was filled in of an order before somebody signed in to an account that they have already. The page is loaded anew
 * for whoever they are then, and goes on with it. Answers and passwords are not among it: any of them may be a secret,
 * which a browser never keeps, so they are asked for again.
 */
import { Effect, Option, Schema, Struct } from "effect";
import { KeyValueStore } from "effect/persistence";
import { Command } from "effect/ui";

import { unfinished } from "#components/Form";

import { OrderInput, type OrderWritten } from "./OrderFields.ts";

/** As it stands in the form, which nobody has checked yet. */
export const Begun = unfinished(
  Schema.Struct({
    ...Struct.map(Struct.pick(OrderInput.fields, ["registrant", "notes", "isAgreed"]), Schema.toEncoded),
    /** Only if it was chosen, as a customer may have a way to pay that is usual for them. */
    gateway: Schema.optionalKey(Schema.toEncoded(OrderInput.fields.gateway)),
  }),
);
export type Begun = typeof Begun.Type;

export const begunOf = ({ gateway, isAgreed, notes, registrant }: OrderWritten, known: OrderWritten): Begun => ({
  registrant,
  notes,
  isAgreed,
  ...(gateway === known.gateway ? {} : { gateway }),
});

/** An order that goes on with it. If nobody was named for the domains, that says nothing of what the account lacks. */
export const goingOn = (order: OrderWritten, begun: Begun | null): OrderWritten => ({
  ...order,
  ...begun,
  registrant: begun?.registrant ?? order.registrant,
});

const key = "wsctl-order-begun";

const kept = Effect.map(KeyValueStore.KeyValueStore, (store) => ({
  read: KeyValueStore.toSchemaStore(store, Begun),
  forget: store.remove(key),
}));

/** Leaves it to the page that is loaded next. Where the browser keeps nothing, it is filled in once more. */
export class PassOn extends Command.Service<PassOn>()("customer/Begun/PassOn", { args: { begun: Begun } }) {
  static readonly layer = this.toLayer(
    Effect.map(
      kept,
      ({ read }) =>
        ({ begun }) =>
          Effect.ignore(read.set(key, begun)),
    ),
  );
}

/**
 * Takes what the page before has left, which is there only once. It waits for its turn, as a page gives this command
 * before it has what it reads from around it, and an answer that was there at once would find it without a cart.
 */
export class TakeOver extends Command.Service<TakeOver>()("customer/Begun/TakeOver", {
  success: Schema.NullOr(Begun),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      kept,
      ({ forget, read }) =>
        () =>
          Effect.yieldNow.pipe(
            Effect.andThen(Effect.option(read.get(key))),
            Effect.map((found) => Option.getOrNull(Option.flatten(found))),
            Effect.tap(() => Effect.ignore(forget)),
          ),
    ),
  );
}
