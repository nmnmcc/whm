/**
 * The first orders of people who have no account yet. The account, the order and its invoice are made in one operation, so
 * that there are all of them or none: nobody has half an account because of an order that was refused.
 */
import { Effect } from "effect";

import type { FirstOrder, Placement } from "#domain/Orders";
import type { SignInWay } from "#domain/Vocabulary";

import * as Accounts from "./Accounts.ts";
import { Actor, asThemselves, columns } from "./Actor.ts";
import * as Identities from "./Identities.ts";
import { inquiry, operation, withAccount } from "./Operation.ts";
import * as Orders from "./Orders.ts";
import * as Sessions from "./Sessions.ts";
import * as Store from "./Store.ts";
import * as TaxIds from "./TaxIds.ts";

/** What others have to say before anything is written: registrars about the names, and an authority about the tax number. */
const prepare = Effect.fnUntraced(function* ({ account: { address, email, taxId }, order }: FirstOrder) {
  yield* Accounts.admit(email);
  yield* Store.confirm(order.cart);
  yield* TaxIds.vouch({ address, taxId });
});

const placementOf = ({ payer, ...order }: FirstOrder["order"]): Placement => ({
  ...order,
  ...(payer === undefined ? {} : { payer: { ...payer, note: "" } }),
});

/** Orders for whoever is welcomed with it, and signs them in with what they have shown. Answers the token of the session as well. */
const orderFor = <E, R>(
  welcomed: Effect.Effect<Effect.Success<ReturnType<typeof Accounts.welcome>>, E, R>,
  order: FirstOrder["order"],
  ways: ReadonlyArray<SignInWay>,
) =>
  operation(
    Effect.gen(function* () {
      const { ip } = columns(yield* Actor);
      const { customerId, person } = yield* welcomed;
      const placed = yield* withAccount(customerId)(Orders.place(placementOf(order))).pipe(asThemselves(person, ip));
      return { ...placed, token: yield* Sessions.begin(person, ways) };
    }),
  );

/** For somebody who has shown nothing of who they are, and signs in with a code from a mail from then on. */
export const place = Effect.fn("FirstOrders.place")(function* (first: FirstOrder) {
  yield* prepare(first);
  const { account, order } = first;
  return yield* orderFor(
    Accounts.welcome({ ...account, cart: order.cart }, { passwordHash: null, verifiedAt: null }),
    order,
    [],
  );
});

/** For somebody who has come back from another service, and signs in with it from then on. */
export const placeFromElsewhere = Effect.fn("FirstOrders.placeFromElsewhere")(function* (
  note: string | null,
  first: FirstOrder,
) {
  const back = yield* inquiry(Identities.newHere(note));
  yield* prepare(first);
  const { account, order } = first;
  return yield* orderFor(Identities.welcome(back, { ...account, cart: order.cart }), order, ["service"]);
});
