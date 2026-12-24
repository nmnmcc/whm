/** What a customer keeps until somebody ends it, what is invoiced for it next, and what can be paid for before that. */
import { Record, Schema } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { Period, Recurring } from "./Cycle.ts";
import { BillableId, DomainId, ServiceId } from "./Ids.ts";
import { Money } from "./Money.ts";
import { KeptMethod } from "./Payments.ts";
import { DomainName, InvoiceName, ServiceName } from "./Reference.ts";
import { few, some } from "./Several.ts";
import { Charged } from "./Tax.ts";
import { HostName } from "./Text.ts";
import { CycleShare } from "./Upgrades.ts";

const next = {
  /** The first day that was not invoiced yet. */
  begins: CalendarDate,
  price: Money,
  /** Whether an invoice for it waits for its payment. */
  isOwed: Schema.Boolean,
};

/** What will be invoiced again. Add-ons are services of their own. */
export const UpcomingRenewals = Schema.Struct({
  services: Schema.Array(Schema.Struct({ ...ServiceName.fields, cycle: Recurring, ...next })),
  domains: Schema.Array(Schema.Struct({ id: DomainId, name: HostName, years: Schema.Int, ...next })),
  /** What is invoiced for something else, whether that is planned or not. */
  billables: Schema.Array(Schema.Struct({ id: BillableId, description: Schema.String, cost: Money })),
});
export type UpcomingRenewals = typeof UpcomingRenewals.Type;

/** Another day on which a service is due next. */
export const DueDayMove = Schema.Struct({
  /** Other services of its customer that are due on that day too from then on. */
  others: few(ServiceId),
  day: CalendarDate,
  /** Whether the days until then are invoiced. Otherwise nobody pays for them. */
  isBilled: Schema.Boolean,
});
export type DueDayMove = typeof DueDayMove.Type;

/** What the days until another due day cost. */
export const DueDayQuote = Schema.Struct({
  services: Schema.Array(
    Schema.Struct({
      id: ServiceId,
      /** The day up to which it is paid for now. */
      nextDue: CalendarDate,
      share: CycleShare,
    }),
  ),
  /** Less the taxes, if the prices contain them. */
  subtotal: Money,
  taxes: Schema.Array(Charged),
  taxInclusive: Schema.Boolean,
  due: Money,
});
export type DueDayQuote = typeof DueDayQuote.Type;

/** A service whose due day can be moved. */
export const Movable = Schema.Struct({
  ...ServiceName.fields,
  cycle: Recurring,
  recurring: Money,
  nextDue: CalendarDate,
  /** The last day to which it can be moved, one cycle later. */
  latest: CalendarDate,
});
export type Movable = typeof Movable.Type;

const chosen = <Id extends Schema.Top>(id: Id) => Schema.Array(id).check(Schema.isUnique());

/** What is invoiced before its time. */
export const RenewalChoice = Schema.Struct({
  services: chosen(ServiceId),
  domains: chosen(DomainId),
  billables: chosen(BillableId),
});
export type RenewalChoice = typeof RenewalChoice.Type;

/** No service is renewed earlier than one period ahead, by the longest that it can have. */
const longest = { monthly: 31, quarterly: 92, semiannually: 184, annually: 366, biennially: 731, triennially: 1096 };

const upTo = (maximum: number) => Schema.Int.check(Schema.isBetween({ minimum: 0, maximum }));

/** How many days before the next due date a service of each cycle can be renewed, where 0 stands for not at all. */
export const DaysAhead = Schema.Struct(Record.map(longest, upTo));
export type DaysAhead = typeof DaysAhead.Type;

/** As early as that is possible. */
export const earliest: DaysAhead = longest;

/** A service that its customer can renew now, with the period that would be paid for. */
export const RenewalOffer = Schema.Struct({ service: ServiceName, quantity: Schema.Int, price: Money, period: Period });
export type RenewalOffer = typeof RenewalOffer.Type;

/** What is paid for again and again: a service with the add-ons that are due together with it, or a domain. */
export const Renewing = Schema.TaggedUnion({
  Service: {
    ...ServiceName.fields,
    quantity: Schema.Int,
    addons: Schema.Array(ServiceName),
    cycle: Recurring,
  },
  Domain: { ...DomainName.fields, years: Schema.Int },
});
export type Renewing = typeof Renewing.Type;

/** What is due for something on a day, with the taxes. */
export const Installment = Schema.Struct({ day: CalendarDate, price: Money });
export type Installment = typeof Installment.Type;

export const OutlookEntry = Schema.Struct({
  what: Renewing,
  /** The first day that is not paid for. What does not renew itself ends on it. */
  day: CalendarDate,
  /** What is to be paid for one period from that day on, with the taxes. */
  price: Money,
  /** Whether it renews itself. */
  isAutomatic: Schema.Boolean,
  /** Whether its customer can change that. */
  isChangeable: Schema.Boolean,
  /** The payment method that is charged for it. Nothing if the customer pays by hand. */
  method: Schema.NullOr(KeptMethod),
  /** The invoice for that day, if it waits for its payment. */
  invoice: Schema.NullOr(InvoiceName),
  /** Whether it can be paid for now, before it is invoiced. */
  isAhead: Schema.Boolean,
  /** What is due for it until the end of the eleventh month from now, with what is late. */
  payments: Schema.Array(Installment),
});
export type OutlookEntry = typeof OutlookEntry.Type;

/** What the account pays for again, what is due first before the rest. */
export const Outlook = Schema.Struct({ entries: Schema.Array(OutlookEntry), count: Schema.Int });
export type Outlook = typeof Outlook.Type;

export const OutlookFilter = Schema.Struct({
  /** Only so many of the first are told. The count is that of all. */
  first: Schema.optionalKey(
    Schema.FiniteFromString.check(Schema.isInt(), Schema.isBetween({ minimum: 1, maximum: 50 })),
  ),
});
export type OutlookFilter = typeof OutlookFilter.Type;

/** Asks about some services with their add-ons, or about all. */
export const RenewalFilter = Schema.Struct({ services: Schema.optionalKey(some(ServiceId)) });
export type RenewalFilter = typeof RenewalFilter.Type;
