/** What staff want to be paid for that is no service: work by the hour, or anything else, once or again and again. */
import { Schema } from "effect";

import * as Amount from "./Amount.ts";
import * as CalendarDate from "./CalendarDate.ts";
import * as Cycle from "./Cycle.ts";
import { BillableId, CustomerId, ProductId, TicketId } from "./Ids.ts";
import { Language } from "./Language.ts";
import { Money } from "./Money.ts";
import { expects } from "./Problem.ts";
import { CustomerName, InvoiceName } from "./Reference.ts";
import { CurrencyCode, Line, OptionalLine } from "./Text.ts";
import { TranslatedLine, TranslatedNotes } from "./Translated.ts";

const Hours = Schema.Finite.check(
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

const repeated = {
  /** The day on which it is invoiced next. */
  day: CalendarDate.CalendarDate,
  /** How many days, weeks, months or years lie between two invoices. */
  every: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1000 })),
  step: Step,
  /** How often it is still invoiced. Without a number it goes on until somebody ends it. */
  left: Schema.NullOr(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1000 }))),
};

const once = {
  /** Nobody has decided yet. */
  Held: {},
  /** Together with what the customer is invoiced for next. */
  NextInvoice: {},
  On: { day: CalendarDate.CalendarDate },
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

export const BillableInput = Schema.Struct({
  description: Line,
  worth: Worth,
  taxable: Schema.Boolean,
  plan: PlanInput,
});
export type BillableInput = typeof BillableInput.Type;

/** Whether what staff bill while they work on something else is invoiced at once, with the next invoice, or when they decide. */
export const Invoicing = Schema.Literals(["now", "next", "held"]);
export type Invoicing = typeof Invoicing.Type;

/** An amount with what it is for, which staff bill while they answer a ticket. */
export const TicketBill = Schema.Struct({
  description: Line,
  amount: Amount.Price,
  taxable: Schema.Boolean,
  invoicing: Invoicing,
});
export type TicketBill = typeof TicketBill.Type;

/** Something that was invoiced for the last time keeps its record, and can be planned again. */
export const BillableEdit = Schema.Struct({ ...BillableInput.fields, plan: Schema.NullOr(PlanInput) });
export type BillableEdit = typeof BillableEdit.Type;

export const BillableEntry = Schema.Struct({
  id: BillableId,
  customer: CustomerName,
  description: Schema.String,
  /** What it costs each time. */
  cost: Money,
  /** Nothing is left to invoice if there is none. */
  plan: Schema.NullOr(PlanInput),
});
export type BillableEntry = typeof BillableEntry.Type;

export const BillableView = Schema.Struct({
  ...BillableEntry.fields,
  worth: Worth,
  taxable: Schema.Boolean,
  /** The language in which the customer reads it. */
  language: Language,
  /** The invoices that it was on, the newest first. */
  invoices: Schema.Array(Schema.Struct({ ...InvoiceName.fields, issuedOn: CalendarDate.CalendarDate })),
});
export type BillableView = typeof BillableView.Type;

/** Whether something is still to be invoiced, is not planned yet, or is over. */
export const BillableState = Schema.Literals(["planned", "held", "over"]);
export type BillableState = typeof BillableState.Type;

export const BillableFilter = Schema.Struct({
  state: Schema.optionalKey(BillableState),
  search: Schema.optionalKey(OptionalLine),
  customerId: Schema.optionalKey(CustomerId),
  /** Only what was billed in this ticket. */
  ticketId: Schema.optionalKey(TicketId),
  before: Schema.optionalKey(BillableId),
});
export type BillableFilter = typeof BillableFilter.Type;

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
