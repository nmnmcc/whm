/**
 * What wsctl asks of a payment processor. Card numbers never reach wsctl: a
 * customer pays on a page of the processor, and what is kept for later is a
 * token of the processor.
 *
 * Money is booked only on events that the driver has verified, by a
 * signature or by asking the processor. Each event has the processor's name
 * for the payment, which makes a repeated one harmless.
 */
import { Context, type DateTime, Effect, Option, type Redacted, Schema } from "effect";
import type { Headers } from "effect/http";

import type { Address } from "#domain/Address";
import type { Balance } from "#domain/Balances";
import type { DisputeState, Evidence } from "#domain/Disputes";
import type { CustomerId, PayableId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import { type GatewayName, gateways, type GatewaySettings } from "#domain/Modules";
import type { Money } from "#domain/Money";
import type { Element, Month } from "#domain/Payments";
import { CountryCode, type CurrencyCode, type Email } from "#domain/Text";
import type { Translated } from "#domain/Translated";

import type { Placed } from "../Places.ts";
import { discreet, settingsIn } from "./Discretion.ts";
import type { ModuleError } from "./ModuleError.ts";

/** What a payment says of where its card is from, as the processor writes the country. */
export const cardFrom = (country: string | null | undefined): { readonly cardCountry?: CountryCode } =>
  Option.match(Schema.decodeUnknownOption(CountryCode)(country), {
    onNone: () => ({}),
    onSome: (cardCountry) => ({ cardCountry }),
  });

/** The customer who pays, or who has a payment method kept. */
export interface Holder {
  readonly id: CustomerId;
  readonly name: string;
  readonly email: Email;
  /** The page of the processor is shown in it. */
  readonly language: Language;
  readonly country: CountryCode | null;
}

/** An invoice to be paid, or several at once. */
export interface Payable {
  readonly payableId: PayableId;
  /** The number of the invoice, or those of all of them. */
  readonly number: string;
  /** What is left to pay. */
  readonly amount: Money;
  /** One line for the statement of the customer, in their language. */
  readonly description: string;
  readonly customer: Holder;
  /** Where the customer comes back to after paying, and after giving up. */
  readonly returnUrl: URL;
  readonly cancelUrl: URL;
  /** Where the processor tells of it, for those that are told so with each payment. */
  readonly notifyUrl: URL;
}

/** A customer who wants a payment method to be kept without paying now. */
export interface Keeping {
  readonly customer: Holder;
  /** Whether the page may show the form of the processor. Those for staff show nothing of other makers. */
  readonly onPage: boolean;
  /** That of the account, for which the processor finds the ways to pay that fit. */
  readonly currency: CurrencyCode;
  /** One line that the processor may show, in the language of the holder. */
  readonly description: string;
  /** Where they come back to when it is done, and after giving up. */
  readonly returnUrl: URL;
  readonly cancelUrl: URL;
  /** Where the processor tells of it, for those that are told so with each payment. */
  readonly notifyUrl: URL;
}

/** A payment method that the processor keeps for the customer. */
export interface Kept {
  readonly token: Redacted.Redacted;
  /** What the customer knows it by, such as `Visa •••• 4242`. */
  readonly label: string;
  /** The last month in which it is valid. A bank account has no end. */
  readonly expires: Month | null;
}

/** What the holder of a kept payment method tells the processor. */
export interface Change {
  /** A card that the bank sent anew keeps its number. */
  readonly expires: Month | null;
  /** Where the bills of its holder go, in an area of its country. Without one, those of the account. */
  readonly address: Placed<Address> | null;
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
      /** Where the card is from that paid. Left out by processors that do not tell it, and for other ways to pay. */
      readonly cardCountry?: CountryCode;
    }
  | {
      readonly _tag: "Refunded";
      /** The payment it belongs to. */
      readonly payment: string;
      readonly reference: string;
      readonly amount: Money;
    }
  | {
      /** A payment method is kept for a customer who has paid nothing with it. */
      readonly _tag: "Kept";
      readonly customerId: CustomerId;
      readonly kept: Kept;
    }
  | {
      /** The processor knows something new of a kept payment method, such as the end of a card that the bank sent anew. */
      readonly _tag: "Renewed";
      readonly kept: Kept;
    }
  | {
      /** A kept payment method can be charged no more, such as a bank account whose mandate its holder revoked. */
      readonly _tag: "Lapsed";
      readonly token: Redacted.Redacted;
    }
  | {
      /**
       * The payer questions a payment at their bank or at the processor, or
       * where that stands now. A bank debit that fails after it was paid is one
       * that is lost at once.
       */
      readonly _tag: "Disputed";
      /** The payment it is about. */
      readonly payment: string;
      /** The processor's name for the dispute. */
      readonly reference: string;
      readonly amount: Money;
      readonly reason: string;
      readonly state: DisputeState;
      readonly dueBy: DateTime.Utc | null;
      /** What the processor kept for it, once it is lost. */
      readonly fee: Money | null;
      /**
       * Whether losing it takes the payment back. Where the processor tells
       * of a refund instead, the books learn of it from that.
       */
      readonly takesBack: boolean;
    };

/** Where the customer goes to pay at the processor, or to have something kept there. */
export type Redirect = { readonly _tag: "Redirect"; readonly url: URL };

/** A form of the processor that the page of wsctl shows. */
export type Embedded = { readonly _tag: "Embedded"; readonly element: Element };

/**
 * A page of the processor that the browser asks for with a form that it
 * posts, as a token is not given in an address there.
 */
export type Posted = {
  readonly _tag: "Posted";
  readonly url: URL;
  readonly fields: Readonly<Record<string, string>>;
};

/** Where keeping a payment method begins. */
export type Begun = (Redirect | Posted | Embedded) & {
  /**
   * What the processor is asked about when the holder comes back, where it
   * does not say so on the way back. wsctl keeps it sealed with the visit.
   */
  readonly held?: string;
};

/** What the customer does to pay: goes to a page of the processor, fills in its form on the page, or reads how to. */
export type Checkout = Redirect | Posted | Embedded | { readonly _tag: "Instructions"; readonly text: Translated };

/**
 * Who started a charge of a kept payment method, which processors tell the
 * banks. A customer who pays with it on a page of wsctl starts it. wsctl
 * starts a renewal by itself on its days, and tries it again. Anything else
 * that wsctl or staff charge without the customer is unscheduled.
 */
export type Started = "customer" | "renewal" | "unscheduled";

/** A notification of the processor, as it arrived. */
export interface Notification {
  readonly headers: Headers.Headers;
  readonly body: string;
}

/** A processor, opened with the account of the operator. */
export interface Gateway {
  /** The hosts that its form on the pages loads from and talks to, if it has one there. */
  readonly hosts?: ReadonlyArray<string>;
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
   * Charges a kept payment method, saying who started it as the processor
   * documents it. Repeating it for the same payable and amount charges once.
   */
  readonly charge?: (
    payable: Payable,
    token: Redacted.Redacted,
    started: Started,
  ) => Effect.Effect<ReadonlyArray<Event>, ModuleError>;
  /**
   * What it keeps can be charged only without its holder, who pays on a page
   * of the processor instead.
   */
  readonly chargesAbsentOnly?: boolean;
  /**
   * Pays money back. `key` tells a repeated call from a second refund of the
   * same amount. Nothing is reported while it is pending.
   */
  readonly refund?: (payment: string, amount: Money, key: string) => Effect.Effect<ReadonlyArray<Event>, ModuleError>;
  /** Makes the processor forget a kept payment method. */
  readonly forget?: (token: Redacted.Redacted) => Effect.Effect<void, ModuleError>;
  /** Begins to keep a payment method without a payment. */
  readonly keep?: (keeping: Keeping) => Effect.Effect<Begun, ModuleError>;
  /**
   * Only the holder can give a payment method, such as an account into which
   * they sign in. Staff then cannot add one for them.
   */
  readonly keepsFromHolder?: boolean;
  /**
   * Finishes keeping one when the customer comes back, with the parameters of
   * the address they came back to, and what `keep` held, if this visit began it.
   */
  readonly kept?: (
    customer: Holder,
    parameters: Readonly<Record<string, string>>,
    held: string | null,
  ) => Effect.Effect<ReadonlyArray<Event>, ModuleError>;
  /** Tells the processor what the holder changed of a kept payment method. */
  readonly change?: (token: Redacted.Redacted, change: Change) => Effect.Effect<void, ModuleError>;
  /** Gives the processor evidence for a dispute, which goes to the bank if `submit` is set. */
  readonly answer?: (
    dispute: string,
    evidence: Evidence,
    submit: boolean,
  ) => Effect.Effect<ReadonlyArray<Event>, ModuleError>;
  /** Gives up a dispute, so that the payer keeps the money. */
  readonly accept?: (dispute: string) => Effect.Effect<ReadonlyArray<Event>, ModuleError>;
  /** Where staff answer disputes at the processor, if they do so there. */
  readonly disputesPage?: URL;
  /** What it holds for the operator now, in each currency. */
  readonly balance?: Effect.Effect<ReadonlyArray<Balance>, ModuleError>;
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
  open: (settings) => Effect.map(settingsIn(gateways[name].settings, settings), (own) => discreet(open(own), own)),
});

export class Gateways extends Context.Service<Gateways, Readonly<Record<GatewayName, GatewayDriver>>>()(
  "wsctl/server/modules/Gateways",
) {}
