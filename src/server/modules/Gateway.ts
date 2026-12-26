/**
 * What wsctl asks of a payment provider, which a plugin brings. Card numbers
 * never reach wsctl: a customer pays on a page of the provider, and what is
 * kept for later is a token of the provider.
 *
 * Money is booked only on events that the driver has verified, by a
 * signature or by asking the processor. Each event has the processor's name
 * for the payment, which makes a repeated one harmless.
 */
import type { DateTime, Effect, Redacted } from "effect";
import type { Headers } from "effect/http";

import type { Address } from "#domain/Address";
import type { Holdings } from "#domain/Balances";
import type { Payee } from "#domain/BankTransfers";
import type { CalendarDate } from "#domain/CalendarDate";
import type { Evidence } from "#domain/Disputes";
import type { CustomerId, PayableId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import type { Means, Told, Words } from "#domain/Modules";
import type { Money } from "#domain/Money";
import type { Kept, MoneyMoved } from "#domain/MoneyMoved";
import type { Element, FailureCause, Month } from "#domain/Payments";
import type { CountryCode, CurrencyCode, Email } from "#domain/Text";
import type { Translated } from "#domain/Translated";

import type { Placed } from "../Places.ts";
import type { AccountModule } from "../plugins/Module.ts";
import type { ModuleError } from "./ModuleError.ts";

export type { Kept };

/** Who pays: the customer, or somebody to whom they have sent a link. */
export interface Payer {
  /** That of the customer, for whom it is paid. */
  readonly name: string;
  readonly email: Email;
  /** The page of the processor is shown in it. */
  readonly language: Language;
  readonly country: CountryCode | null;
}

/** The customer, for whom a payment method can be kept. */
export interface Holder extends Payer {
  readonly id: CustomerId;
}

/** An invoice to be paid, or several at once. */
export interface Payable {
  readonly payableId: PayableId;
  /** The number of the invoice, or those of all of them. */
  readonly number: string;
  /** What is left to pay. */
  readonly amount: Money;
  /** One line for the statement of whoever pays, in their language. */
  readonly description: string;
  readonly payer: Payer;
  /** For whom what is paid with can be kept. Nobody if somebody else pays than the customer. */
  readonly holder: Holder | null;
  /** Where the payer comes back to after paying, and after giving up. */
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

/** What the holder of a kept payment method tells the processor. */
export interface Change {
  /** A card that the bank sent anew keeps its number. */
  readonly expires: Month | null;
  /** Where the bills of its holder go, in an area of its country. Without one, those of the account. */
  readonly address: Placed<Address> | null;
}

export type Event =
  | MoneyMoved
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
      /** In the words of the provider, for staff. */
      readonly reason: string;
      /** The same for whoever has paid, if it is one of those that they can do something about. */
      readonly cause?: FailureCause | undefined;
    }
  | {
      /**
       * A refund that the provider took has failed after all, such as one to a
       * closed account, which it may tell more than once. It may have been
       * booked as paid back already; staff learn of it once, and settle it.
       */
      readonly _tag: "RefundFailed";
      readonly payment: string;
      readonly reference: string;
      readonly reason: string;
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

/**
 * A code that the customer scans with an app on the telephone, such as a
 * wallet or the app of a bank, which then pays. The page asks wsctl whether
 * it is paid, and wsctl asks the provider.
 */
export type Scan = {
  readonly _tag: "Scan";
  readonly code: string;
  /** With what it is scanned, in every language. */
  readonly text: Translated;
  readonly expiresAt: DateTime.Utc | null;
};

/** Nobody can pay through the provider from this browser. The text says in every language from which they can. */
export type Elsewhere = { readonly _tag: "Elsewhere"; readonly text: Translated };

/**
 * What the customer does to pay: goes to a page of the provider, fills in its
 * form on the page, scans a code, or opens the page in another browser.
 */
export type Checkout = Redirect | Posted | Embedded | Scan | Elsewhere;

/** How customers pay by themselves. */
export interface Instructions {
  /** The account that they send the money to. Nothing if it goes to no bank, such as cash at a counter. */
  readonly payee: Payee | null;
  /** What else there is to say, in as many languages as the operator wants. */
  readonly text: Translated;
}

/** Who is about to pay, as the browser shows them. Providers have pages for computers and for telephones. */
export interface Visitor {
  /** As far as wsctl can tell, as the address of a proxy in front of it is not theirs. */
  readonly ip: string;
  readonly userAgent: string;
}

/**
 * Who started a charge of a kept payment method, which processors tell the
 * banks. A customer who pays with it on a page of wsctl starts it. wsctl
 * starts a renewal by itself on its days, and tries it again. Anything else
 * that wsctl or staff charge without the customer is unscheduled.
 */
export type Started = "customer" | "renewal" | "unscheduled";

/** A notification of the provider, as it arrived. */
export interface Notification {
  /** Where it arrived, which some providers sign. */
  readonly url: URL;
  readonly headers: Headers.Headers;
  readonly body: string;
}

/** Money that a provider has sent to the bank of the operator. */
export interface Settlement {
  /** What the provider calls it. */
  readonly reference: string;
  /** The day on which it is to arrive. */
  readonly day: CalendarDate;
  /** What arrives, in the currency of the bank account. */
  readonly amount: Money;
  /** What the bank writes beside it, such as a number or the name of the provider. */
  readonly statement: string;
  /** The payments whose money is in it, by the names that the provider gave them. */
  readonly payments: ReadonlyArray<string>;
}

/** What an account at a provider can do besides having the customer pay now. */
export interface Abilities {
  /** The form of the provider that it shows on the pages, if it does. wsctl knows what each loads. */
  readonly element?: Element["_tag"];
  /** What the account takes, if not any currency. What is owed in another is converted as the way says. */
  readonly currencies?: ReadonlyArray<CurrencyCode>;
  /** Whether the account is one for tests, which moves no real money. Staff are reminded of it. */
  readonly isTest?: boolean;
  /** Finds out whether the account works, by asking for something that changes nothing. */
  readonly trial?: Effect.Effect<void, ModuleError>;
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
  /** Whether it takes money only from what it keeps for the customer, so that nobody can pay for them. */
  readonly paysFromKept?: boolean;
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
  /** What it holds for the operator now, in each currency, and what of it is not ready to be paid out. */
  readonly balance?: Effect.Effect<Holdings, ModuleError>;
  /**
   * What it has sent to the bank of the operator, all that arrives on a day or later. What the bank did not take is not
   * among it. Only staff see it.
   */
  readonly settlements?: (since: CalendarDate) => Effect.Effect<ReadonlyArray<Settlement>, ModuleError>;
}

/** A processor, opened with the account of the operator. */
export interface Processor extends Abilities {
  /** Begins a payment of the customer. */
  readonly checkout: (payable: Payable, visitor: Visitor) => Effect.Effect<Checkout, ModuleError>;
}

/** A way to pay in which no processor takes part, so that staff enter the money when it is there. */
export interface ByHand extends Abilities {
  readonly instructions: Instructions;
}

export type Gateway = Processor | ByHand;

export type { Means };

/** What a provider wants to read back from a notification that was taken, if not an empty answer. */
export interface Taken {
  readonly type: string;
  readonly body: string;
}

/** What a payment provider is, apart from its account: everything that wsctl can know of it before it is set up. */
export interface Nature {
  readonly means: Means;
  /** What the button says with which customers pay through it, in every language. */
  readonly pay: Words;
  /** What the operator switches on at the provider, if it notifies of events that are chosen there. */
  readonly notifications: Told | null;
  readonly taken: Taken | null;
}

/** A payment provider of a plugin. */
export type GatewayModule = AccountModule<Nature, Gateway>;
