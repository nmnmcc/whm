/**
 * What wsctl asks of a payment processor. Card numbers never reach wsctl: a
 * customer pays on a page of the processor, and what is kept for later is a
 * token of the processor.
 *
 * Money is booked only on events that the driver has verified, by a
 * signature or by asking the processor. Each event has the processor's name
 * for the payment, which makes a repeated one harmless.
 */
import { Context, Effect, type Redacted, Schema } from "effect";
import type { Headers } from "effect/http";

import type { CustomerId, PayableId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import { type GatewayName, gateways, type GatewaySettings } from "#domain/Modules";
import type { Money } from "#domain/Money";
import type { CountryCode, Email } from "#domain/Text";
import type { Translated } from "#domain/Translated";

import type { ModuleError } from "./ModuleError.ts";
import { refused } from "./ModuleError.ts";

/** An invoice to be paid, or several at once. */
export interface Payable {
  readonly payableId: PayableId;
  /** The number of the invoice, or those of all of them. */
  readonly number: string;
  /** What is left to pay. */
  readonly amount: Money;
  /** One line for the statement of the customer, in their language. */
  readonly description: string;
  readonly customer: {
    readonly id: CustomerId;
    readonly name: string;
    readonly email: Email;
    /** The page of the processor is shown in it. */
    readonly language: Language;
    readonly country: CountryCode | null;
  };
  /** Where the customer comes back to after paying, and after giving up. */
  readonly returnUrl: URL;
  readonly cancelUrl: URL;
}

/** A payment method that the processor keeps for the customer. */
export interface Kept {
  readonly token: Redacted.Redacted;
  /** What the customer knows it by, such as `Visa •••• 4242`. */
  readonly label: string;
  /** The month until which it is valid, written `YYYY-MM`. */
  readonly expires: string;
}

export type Event =
  | {
      /** The customer has paid, and the money takes some days, such as a bank debit. `Paid` or `Failed` follows. */
      readonly _tag: "Pending";
      readonly payableId: PayableId;
      readonly reference: string;
    }
  | {
      readonly _tag: "Failed";
      readonly payableId: PayableId;
      readonly reference: string;
      readonly reason: string;
    }
  | {
      readonly _tag: "Paid";
      readonly payableId: PayableId;
      /** The processor's name for the payment. */
      readonly reference: string;
      /** As the processor counts it. The core refuses another currency than that of the account. */
      readonly amount: Money;
      /** What the processor keeps. */
      readonly fee: Money | null;
      readonly kept: Kept | null;
    }
  | {
      readonly _tag: "Refunded";
      /** The payment it belongs to. */
      readonly payment: string;
      readonly reference: string;
      readonly amount: Money;
    };

/** What the customer does to pay: goes to a page of the processor, or reads how to. */
export type Checkout =
  | { readonly _tag: "Redirect"; readonly url: URL }
  | { readonly _tag: "Instructions"; readonly text: Translated };

/** A notification of the processor, as it arrived. */
export interface Notification {
  readonly headers: Headers.Headers;
  readonly body: string;
}

/** A processor, opened with the account of the operator. */
export interface Gateway {
  /** Finds out whether the account works, by asking for something that changes nothing. */
  readonly trial?: Effect.Effect<void, ModuleError>;
  readonly checkout: (payable: Payable) => Effect.Effect<Checkout, ModuleError>;
  /** Verifies a notification and tells what it reports. What is of no interest reports nothing. */
  readonly notified?: (notification: Notification) => Effect.Effect<ReadonlyArray<Event>, ModuleError>;
  /**
   * Finishes a payment when the customer comes back, with the parameters of
   * the address they came back to.
   */
  readonly returned?: (
    payable: Payable,
    parameters: Readonly<Record<string, string>>,
  ) => Effect.Effect<ReadonlyArray<Event>, ModuleError>;
  /**
   * Charges a kept payment method without the customer. Repeating it for the
   * same payable and amount charges once.
   */
  readonly charge?: (payable: Payable, token: Redacted.Redacted) => Effect.Effect<ReadonlyArray<Event>, ModuleError>;
  /**
   * Pays money back. `key` tells a repeated call from a second refund of the
   * same amount. Nothing is reported while it is pending.
   */
  readonly refund?: (payment: string, amount: Money, key: string) => Effect.Effect<ReadonlyArray<Event>, ModuleError>;
  /** Makes the processor forget a kept payment method. */
  readonly forget?: (token: Redacted.Redacted) => Effect.Effect<void, ModuleError>;
}

/** How the core reaches a processor of any kind. */
export interface GatewayDriver {
  readonly open: (settings: Schema.Json) => Effect.Effect<Gateway, ModuleError>;
}

/** Makes a driver whose settings are checked before it sees them. */
export const define = <Name extends GatewayName>(
  name: Name,
  open: (settings: GatewaySettings<Name>) => Gateway,
): GatewayDriver => ({
  open: (settings) =>
    Schema.decodeEffect(Schema.toCodecJson(gateways[name].settings))(settings).pipe(
      Effect.catchTag("SchemaError", (error) => refused(`The settings are incomplete: ${error.message}`)),
      Effect.map(open),
    ),
});

export class Gateways extends Context.Service<Gateways, Readonly<Record<GatewayName, GatewayDriver>>>()(
  "wsctl/server/modules/Gateways",
) {}
