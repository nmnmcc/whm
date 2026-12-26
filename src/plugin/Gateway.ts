/**
 * Payment providers. A provider is made with `make`: what it is, its settings,
 * and how it is opened with them into a `Gateway`, which wsctl asks to take
 * payments, to keep payment methods, to pay back and to tell what happened.
 *
 * Money is booked only on events that the provider has verified, by a
 * signature or by asking the provider. Each event has the provider's name for
 * the payment, which makes a repeated one harmless.
 *
 * @since 0.1.0
 */
import type { Effect } from "effect";

import type { Told } from "#domain/Modules";
import type { Gateway, Means, Taken } from "#server/modules/Gateway";
import type { ModuleError } from "#server/modules/ModuleError";

import { type GatewayKind, opening, type Services, type Settings } from "./Kinds.ts";

export type { Balance, Holdings, Movement, NextPayout } from "#domain/Balances";
export type { Payee } from "#domain/BankTransfers";
export type { DisputeState, Evidence } from "#domain/Disputes";
export { CustomerId, PayableId } from "#domain/Ids";
export { type Element, type FailureCause, Month, type StripeLocale } from "#domain/Payments";
export type {
  Begun,
  ByHand,
  Change,
  Checkout,
  Elsewhere,
  Embedded,
  Event,
  Gateway,
  Holder,
  Instructions,
  Keeping,
  Kept,
  Means,
  Notification,
  Payable,
  Payer,
  Posted,
  Processor,
  Redirect,
  Scan,
  Settlement,
  Started,
  Taken,
  Visitor,
} from "#server/modules/Gateway";
export { cardFrom, failure, localeOf, named, notice, Page, payableIn } from "#server/modules/gateways/Processor";

/**
 * Makes a payment provider.
 *
 * **Example** (A provider whose customers read how to pay)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert"
 * import { Effect, Schema } from "effect"
 * import { Gateway, Setting } from "@nmnmcc/wsctl/plugin"
 *
 * const cash = Gateway.make({
 *   settings: Schema.Struct({ instructions: Setting.Translated }),
 *   means: "transfer",
 *   open: ({ instructions }) => Effect.succeed({ instructions: { payee: null, text: instructions } })
 * })
 *
 * deepStrictEqual(cash.means, "transfer")
 * ```
 *
 * @since 0.1.0
 */
export const make = <S extends Settings>({
  notifications,
  open,
  settings,
  taken,
  ...nature
}: {
  readonly settings: S;
  readonly means: Means;
  /** What the operator switches on at the provider, if it notifies of events that are chosen there. */
  readonly notifications?: Told;
  /** What the provider wants to read back from a notification that was taken, if not an empty answer. */
  readonly taken?: Taken;
  readonly open: (settings: S["Type"]) => Effect.Effect<Gateway, ModuleError, Services>;
}): GatewayKind<S> => ({
  ...nature,
  settings,
  notifications: notifications ?? null,
  taken: taken ?? null,
  open: opening(settings, open),
});
