/** All that a customer has and had in one list, as staff see it: services, their add-ons, and domains. */
import { Array, Option, Schema, Struct } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { Cycle, monthsOf, Recurring } from "./Cycle.ts";
import { StaffDomainEntry } from "./Domains.ts";
import { DomainId, ServerId, ServiceId } from "./Ids.ts";
import { RegistrarName } from "./Modules.ts";
import { Money } from "./Money.ts";
import { Term } from "./Reports.ts";
import { StaffServiceEntry } from "./Services.ts";
import { OptionalLine } from "./Text.ts";

/** The parts of the list: what goes on or is to begin, and what is over. */
export const CustomerProductPart = Schema.Literals(["used", "ended"]);
export type CustomerProductPart = typeof CustomerProductPart.Type;

export const CustomerProductKind = Schema.Literals(["service", "addon", "domain"]);
export type CustomerProductKind = typeof CustomerProductKind.Type;

/** Where something is: at a server, or for a domain at a registrar. */
export const ProductPlace = Schema.Union([ServerId, RegistrarName]);
export type ProductPlace = typeof ProductPlace.Type;

/** What the list is narrowed down to, whichever part of it is shown. */
export const CustomerProductSelection = Schema.Struct({
  /** Part of the name of a product, of a domain in any script, or of an account at a panel. */
  search: Schema.optionalKey(OptionalLine),
  kind: Schema.optionalKey(CustomerProductKind),
  at: Schema.optionalKey(ProductPlace),
  /** How often it is billed. A domain that is renewed for a year is billed annually. */
  cycle: Schema.optionalKey(Cycle),
});
export type CustomerProductSelection = typeof CustomerProductSelection.Type;

export const CustomerProductFilter = Schema.Struct({
  ...CustomerProductSelection.fields,
  part: Schema.optionalKey(CustomerProductPart),
  before: Schema.optionalKey(Schema.Union([ServiceId, DomainId])),
});
export type CustomerProductFilter = typeof CustomerProductFilter.Type;

const days = {
  startedOn: CalendarDate,
  /** The day on which it ended. Nothing for what goes on, and for what never began. */
  endedOn: Schema.NullOr(CalendarDate),
};

export const CustomerProduct = Schema.TaggedUnion({
  Service: {
    ...Struct.omit(StaffServiceEntry.fields, ["customer"]),
    ...days,
    /** Whether it goes on when it is due. Nothing for what is never due again. */
    autoRenew: Schema.NullOr(Schema.Boolean),
  },
  Domain: { ...Struct.omit(StaffDomainEntry.fields, ["customer"]), ...days },
});
export type CustomerProduct = typeof CustomerProduct.Type;

export const CustomerProductSummary = Schema.Struct({
  /** How many products match in each part of the list. */
  counts: Schema.Struct({ all: Schema.Int, used: Schema.Int, ended: Schema.Int }),
  /** Where all products of the customer are, and how often they are billed, for whoever narrows the list down. */
  servers: Schema.Array(Schema.Struct({ id: ServerId, name: Schema.String })),
  registrars: Schema.Array(RegistrarName),
  cycles: Schema.Array(Cycle),
  /** What the customer pays each time for all that renews by itself, the shortest time first. */
  recurring: Schema.Array(Schema.Struct({ term: Term, amount: Money })),
  /** What that comes to in twelve months. */
  yearly: Money,
});
export type CustomerProductSummary = typeof CustomerProductSummary.Type;

/** How often a domain is paid that is renewed for so many years. A year is called the same whatever is paid for it. */
export const termOf = (years: StaffDomainEntry["years"]): Term =>
  Option.getOrElse(
    Array.findFirst(Recurring.literals, (cycle) => monthsOf(cycle) === years * 12),
    () => years,
  );
