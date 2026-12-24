/** What a customer has, when it is given to another one, or when staff deal with several things at once. */
import { Schema } from "effect";

import { Price } from "./Amount.ts";
import { CalendarDate } from "./CalendarDate.ts";
import { Recurring } from "./Cycle.ts";
import { CustomerId, DomainId, ServiceId } from "./Ids.ts";
import { DomainJob } from "./Job.ts";
import { GatewayName } from "./Modules.ts";
import type { Permission } from "./Permission.ts";
import { PanelWork } from "./Services.ts";
import { few, Refusals } from "./Several.ts";
import { DomainStatus, ServiceStatus } from "./Vocabulary.ts";

/** Says who takes over a service or a domain. */
export const Handover = Schema.Struct({ customerId: CustomerId });
export type Handover = typeof Handover.Type;

/**
 * What staff do with several services and domains. A change of the records does
 * nothing at a panel or a registrar.
 */
export const HoldingsWork = Schema.TaggedUnion({
  ServiceStatus: { status: ServiceStatus },
  DomainStatus: { status: DomainStatus },
  /** How the customer likes to pay for it. */
  Gateway: { gateway: Schema.NullOr(GatewayName) },
  /** What each period costs before the discount of a customer's group. */
  Price: { amount: Price },
  /** Without an amount each service costs what the catalogue asks for in the cycle. */
  Cycle: { cycle: Recurring, amount: Schema.NullOr(Price) },
  /** The first day that is not paid for. */
  NextDue: { on: CalendarDate },
  /** The last day on which services are not suspended for not paying. */
  Spare: { until: Schema.NullOr(CalendarDate) },
  Panel: { work: PanelWork },
  Registrar: { work: DomainJob },
  /** Deletes the records of what has ended. */
  Remove: {},
});
export type HoldingsWork = typeof HoldingsWork.Type;

/** What staff say more about before it is done to several things. */
export const HoldingsDeed = Schema.Literals([
  "Price",
  "Cycle",
  "NextDue",
  "Spare",
  "Suspend",
  "Terminate",
  "Gateway",
  "ServiceStatus",
  "DomainStatus",
  "Registrar",
  "Remove",
]);
export type HoldingsDeed = typeof HoldingsDeed.Type;

/** What staff need besides to do it. Whoever may only change records has no panel and no registrar do something. */
export const needOfWork = ({ _tag }: Pick<HoldingsWork, "_tag">): Permission =>
  _tag === "Panel" || _tag === "Registrar" ? "services.commands" : "services.change";

/** Says what is to be done with what. */
export const HoldingsOrder = Schema.Struct({
  services: few(ServiceId),
  domains: few(DomainId),
  work: HoldingsWork,
}).check(
  Schema.makeFilter(
    ({ domains, services }) =>
      domains.length + services.length > 0 || { path: ["services"], issue: "a service or a domain" },
    { expected: "a service or a domain", problem: { _tag: "Missing" } },
  ),
);
export type HoldingsOrder = typeof HoldingsOrder.Type;

export const HoldingsRefusals = Refusals(Schema.Union([ServiceId, DomainId]));
export type HoldingsRefusals = typeof HoldingsRefusals.Type;
