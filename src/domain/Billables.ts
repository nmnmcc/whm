/** What staff want to be paid for that is no service: work by the hour, or anything else, once or again and again. */
import { Schema } from "effect";

import * as Amount from "./Amount.ts";
import * as CalendarDate from "./CalendarDate.ts";
import * as Cycle from "./Cycle.ts";
import { AdminId, BillableId, CustomerId, ProductId, ProjectId, TicketId } from "./Ids.ts";
import { Language } from "./Language.ts";
import { Currency, Money } from "./Money.ts";
import { ordering } from "./Page.ts";
import { expects } from "./Problem.ts";
import { CustomerName, InvoiceName } from "./Reference.ts";
import { some } from "./Several.ts";
import { Policy } from "./Tax.ts";
import { CurrencyCode, Email, Line, OptionalLine } from "./Text.ts";
import { TranslatedLine, TranslatedNotes } from "./Translated.ts";

export const Hours = Schema.Finite.check(
  Schema.isBetween({ minimum: 0.01, maximum: 10_000 }),
  Schema.isMultipleOf(0.01, expects("two_decimals")),
);

/** What something costs: an amount, or hours at a rate. */
export const Worth = Schema.TaggedUnion({
  Fixed: { amount: Amount.Price },
  Hours: { hours: Hours, rate: Amount.Price },
});
export type Worth = typeof Worth.Type;

export const costOf: (worth: Worth) => Amount.Amount = Worth.match({
  Fixed: ({ amount }) => amount,
  Hours: ({ hours, rate }) => Amount.scale(rate, Math.round(hours * 100), 100),
});

export const Step = Schema.Literals(["day", "week", "month", "year"]);
export type Step = typeof Step.Type;

/** What is agreed of the invoice for something that has a day of its own. */
export const InvoiceTerms = Schema.Struct({
  /** So many days later it is due. If the invoice has something else on it as well, the earliest day counts. */
  daysToPay: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 365 })),
  /** Whether the customer gets a mail about the invoice, which they also get if anything else on it is to be mailed. */
  notify: Schema.Boolean,
});
export type InvoiceTerms = typeof InvoiceTerms.Type;

/** What staff can say of several at once. */
const decided = {
  /** Together with what the customer is invoiced for next. */
  NextInvoice: {},
  On: { day: CalendarDate.CalendarDate, ...InvoiceTerms.fields },
};

const once = {
  /** Nobody has decided yet. */
  Held: {},
  ...decided,
};

const repeated = {
  /** The day on which it is invoiced next. */
  day: CalendarDate.CalendarDate,
  /** How many days, weeks, months or years lie between two invoices. */
  every: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1000 })),
  step: Step,
  /** How often it is still invoiced. Without a number it goes on until somebody ends it. */
  left: Schema.NullOr(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1000 }))),
  ...InvoiceTerms.fields,
};

/** When something is invoiced, as staff say it. */
export const PlanInput = Schema.TaggedUnion({ ...once, Every: repeated });
export type PlanInput = typeof PlanInput.Type;

/** When something is invoiced. Its days keep to a day of the month, which they forget in short months. */
export const Plan = Schema.TaggedUnion({ ...once, Every: { ...repeated, anchor: Schema.Int } });
export type Plan = typeof Plan.Type;

/** The plan that staff mean, who have seen the one before. */
export const planned = (input: PlanInput, before: Plan | null): Plan =>
  input._tag === "Every"
    ? {
        ...input,
        anchor: Cycle.anchorFrom(
          input.day,
          before?._tag === "Every" ? before.anchor : CalendarDate.dayOfMonth(input.day),
        ),
      }
    : input;

const later = ({ anchor, day, every, step }: Extract<Plan, { readonly _tag: "Every" }>): CalendarDate.CalendarDate =>
  ({
    day: () => CalendarDate.addDays(day, every),
    week: () => CalendarDate.addDays(day, every * 7),
    month: () => CalendarDate.addMonths(day, every, anchor),
    year: () => CalendarDate.addMonths(day, every * 12, anchor),
  })[step]();

/** What is left of a plan once its thing was invoiced. Nothing is left if that was the last time. */
export const following = (plan: Plan): Plan | null =>
  plan._tag === "Every" && plan.left !== 1
    ? { ...plan, day: later(plan), left: plan.left === null ? null : plan.left - 1 }
    : null;

/** The first days on which it is invoiced by itself, `most` of them if it goes on for so long. */
export const daysAhead = (plan: Plan | null, most: number): ReadonlyArray<CalendarDate.CalendarDate> =>
  plan === null || !("day" in plan) || most === 0 ? [] : [plan.day, ...daysAhead(following(plan), most - 1)];

export const BillableInput = Schema.Struct({
  description: Line,
  worth: Worth,
  taxable: Schema.Boolean,
  plan: PlanInput,
  /** What only staff read. */
  note: OptionalLine,
});
export type BillableInput = typeof BillableInput.Type;

/** Something that was invoiced for the last time keeps its record, and can be planned again. */
export const BillableEdit = Schema.Struct({ ...BillableInput.fields, plan: Schema.NullOr(PlanInput) });
export type BillableEdit = typeof BillableEdit.Type;

export const BillableEntry = Schema.Struct({
  id: BillableId,
  customer: CustomerName,
  description: Schema.String,
  worth: Worth,
  /** What it costs each time. */
  cost: Money,
  /** Nothing is left to invoice if there is none. */
  plan: Schema.NullOr(PlanInput),
  /** The day on which it is invoiced by itself, as far as that is known. */
  nextOn: Schema.NullOr(CalendarDate.CalendarDate),
  createdAt: Schema.DateTimeUtc,
  /** Who noted it, unless wsctl or another program did. */
  admin: Schema.NullOr(Schema.String),
});
export type BillableEntry = typeof BillableEntry.Type;

export const BillableView = Schema.Struct({
  ...BillableEntry.fields,
  taxable: Schema.Boolean,
  note: Schema.String,
  /** The next days on which it is invoiced by itself, up to three. */
  ahead: Schema.Array(CalendarDate.CalendarDate),
  /** The invoices that it was on, the newest first, and what it came to there. */
  invoices: Schema.Array(Schema.Struct({ ...InvoiceName.fields, issuedOn: CalendarDate.CalendarDate, amount: Money })),
});
export type BillableView = typeof BillableView.Type;

/** Who pays for what staff are about to bill. */
export const Payer = Schema.Struct({
  currency: Currency,
  /** The language in which they read what it is. */
  language: Language,
  /** Where their mails go. */
  email: Email,
  taxes: Policy,
  /** The day on which their next invoice is issued by itself, if there will be one. */
  nextInvoiceOn: Schema.NullOr(CalendarDate.CalendarDate),
});
export type Payer = typeof Payer.Type;

/** A part of the list: what is still to be invoiced, what of that has no day yet or has one, and what is over. */
export const BillableShelf = Schema.Literals(["open", "held", "planned", "over"]);
export type BillableShelf = typeof BillableShelf.Type;

/** What can be asked of the list, but for the order. */
export const BillableSumsFilter = Schema.Struct({
  state: Schema.optionalKey(BillableShelf),
  /** A part of the description or of the name of the customer. */
  search: Schema.optionalKey(OptionalLine),
  customerId: Schema.optionalKey(CustomerId),
  /** Only what was billed in this ticket. */
  ticketId: Schema.optionalKey(TicketId),
  /** Only the time and the price of this project. */
  projectId: Schema.optionalKey(ProjectId),
  invoicing: Schema.optionalKey(Schema.Literals(["NextInvoice", "On", "Every"])),
  /** Only what this administrator noted, or nobody of the staff. */
  recorder: Schema.optionalKey(Schema.Union([Schema.Literal("system"), AdminId])),
  currency: Schema.optionalKey(CurrencyCode),
});
export type BillableSumsFilter = typeof BillableSumsFilter.Type;

/** What nobody has decided on comes first, then what is invoiced next, and at last what is over. */
export const BillableOrder = ordering({
  traits: { invoicing: "number", recorded: "age", cost: "number" },
  usual: { by: "invoicing", isDescending: false },
});

export const BillableFilter = Schema.Struct({ ...BillableSumsFilter.fields, ...BillableOrder.fields });
export type BillableFilter = typeof BillableFilter.Type;

/** How many there are in each part of the list, what those that are asked for come to, and who noted any. */
export const BillableSums = Schema.Struct({
  counts: Schema.Struct({
    all: Schema.Int,
    open: Schema.Int,
    held: Schema.Int,
    planned: Schema.Int,
    over: Schema.Int,
  }),
  costs: Schema.Array(Money),
  recorders: Schema.Array(Schema.Struct({ id: AdminId, name: Schema.String })),
});
export type BillableSums = typeof BillableSums.Type;

/** Some of them at once, with when they are to be invoiced. */
export const BillablePlanning = Schema.Struct({
  billables: some(BillableId),
  plan: Schema.TaggedUnion(decided),
});
export type BillablePlanning = typeof BillablePlanning.Type;

/** What a product costs in each cycle, for staff who sell it in words of their own. */
export const ProductOffer = Schema.Struct({
  id: ProductId,
  name: TranslatedLine,
  description: TranslatedNotes,
  cycle: Cycle.Cycle,
  price: Amount.Price,
  taxable: Schema.Boolean,
});
export type ProductOffer = typeof ProductOffer.Type;
export const ProductOfferFilter = Schema.Struct({ currency: CurrencyCode });
