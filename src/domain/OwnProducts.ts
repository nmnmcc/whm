/** All that a customer has and had in one list: websites, other services, and domains. */
import { Schema } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { DomainEntry } from "./Domains.ts";
import { HoldingsOrder } from "./Holdings.ts";
import { DomainId, ProductId, ServiceId } from "./Ids.ts";
import { ProductName } from "./Reference.ts";
import { OwnServiceEntry } from "./Services.ts";
import { Extension, OptionalLine } from "./Text.ts";
import { DomainStatus, ServiceStatus } from "./Vocabulary.ts";

/** The parts of the list. What has ended is in none of the others. */
export const OwnProductPart = Schema.Literals(["website", "domain", "service", "ended"]);
export type OwnProductPart = typeof OwnProductPart.Type;

/** The product that a service is, or what the name of a domain ends with. */
export const OwnPlan = Schema.Union([ProductId, Extension]);
export type OwnPlan = typeof OwnPlan.Type;

export const OwnProductStatus = Schema.Union([ServiceStatus, DomainStatus]);
export type OwnProductStatus = typeof OwnProductStatus.Type;

/** How something is renewed, or that it is due within 30 days. */
export const OwnRenewal = Schema.Literals(["automatic", "manual", "soon"]);
export type OwnRenewal = typeof OwnRenewal.Type;

/** How many days ahead something is due soon. */
export const soonDays = 30;

const narrowing = {
  part: Schema.optionalKey(OwnProductPart),
  /** Part of the name of a product, of a domain in any script, or of an account at a panel. */
  search: Schema.optionalKey(OptionalLine),
  plan: Schema.optionalKey(OwnPlan),
  status: Schema.optionalKey(OwnProductStatus),
  renewal: Schema.optionalKey(OwnRenewal),
};

/** What the file has of the list. */
export const OwnProductSelection = Schema.Struct(narrowing);
export type OwnProductSelection = typeof OwnProductSelection.Type;

export const OwnProductFilter = Schema.Struct({
  ...narrowing,
  before: Schema.optionalKey(Schema.Union([ServiceId, DomainId])),
});
export type OwnProductFilter = typeof OwnProductFilter.Type;

/** The day on which it ended. Nothing for what goes on, and for what never began. */
const endedOn = Schema.NullOr(CalendarDate);

/** A service with its add-ons, or a domain. */
export const OwnProduct = Schema.TaggedUnion({
  Service: { ...OwnServiceEntry.fields, endedOn },
  Domain: { ...DomainEntry.fields, extension: Extension, endedOn },
});
export type OwnProduct = typeof OwnProduct.Type;

/** What the list can be narrowed down to: how much is in each part, and what occurs in it. */
export const OwnProductSummary = Schema.Struct({
  all: Schema.Int,
  parts: Schema.Struct({
    website: Schema.Int,
    domain: Schema.Int,
    service: Schema.Int,
    ended: Schema.Int,
  }),
  products: Schema.Array(ProductName),
  extensions: Schema.Array(Extension),
  statuses: Schema.Array(OwnProductStatus),
});
export type OwnProductSummary = typeof OwnProductSummary.Type;

/** The columns of the list as a file. */
export const OwnProductColumn = Schema.Literals([
  "source",
  "product",
  "domain",
  "disk",
  "nextDue",
  "autoRenew",
  "status",
  "endedOn",
  "cycle",
  "amount",
]);
export type OwnProductColumn = typeof OwnProductColumn.Type;

/** Says of several services and domains whether they renew themselves. A service that does not ends with what is paid for. */
export const AutomaticRenewals = Schema.Struct({
  services: HoldingsOrder.fields.services,
  domains: HoldingsOrder.fields.domains,
  isAutomatic: Schema.Boolean,
});
export type AutomaticRenewals = typeof AutomaticRenewals.Type;
