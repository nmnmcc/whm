/** Where a customer is and whether they are a company with a tax ID, which decides about their taxes. */
import { Schema } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { Money } from "./Money.ts";
import { Level } from "./Tax.ts";
import { Code, CountryCode, Line } from "./Text.ts";

export const Residence = Schema.Struct({
  country: CountryCode,
  /** The part of the country, by its code where the country has a list of them. */
  area: Schema.optionalKey(Line),
  taxId: Schema.optionalKey(Code),
});
export type Residence = typeof Residence.Type;

/** What somebody pays each month for what renews itself, however often it is invoiced. */
const Month = Schema.Struct({
  taxes: Money,
  /** With the taxes. */
  total: Money,
});

export const Taxing = Schema.Struct({
  /** None, one or two. One of nothing at all is there if it has a name, such as that the buyer owes it. */
  levels: Schema.Array(Level),
  /** Nothing for somebody who may not see what the account pays. */
  month: Schema.NullOr(Month),
});
export type Taxing = typeof Taxing.Type;

/** The taxes of an account as they are, and as they would be after it is said. */
export const TaxComparison = Schema.Struct({
  before: Taxing,
  after: Taxing,
  /** The day on which the next invoice is issued by itself, which is the first with other taxes. */
  nextInvoiceOn: Schema.NullOr(CalendarDate),
});
export type TaxComparison = typeof TaxComparison.Type;
