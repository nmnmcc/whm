/** What a customer has, when it is given to another one, or when staff deal with several things at once. */
import { Schema } from "effect";

import { Price } from "./Amount.ts";
import { CalendarDate } from "./CalendarDate.ts";
import { Recurring } from "./Cycle.ts";
import { CustomerId, DomainId, ServiceId, TicketId } from "./Ids.ts";
import { DomainJob } from "./Job.ts";
import { GatewayName } from "./Modules.ts";
import { Currency } from "./Money.ts";
import type { Permission } from "./Permission.ts";
import { CustomerName, DomainName, ServiceName } from "./Reference.ts";
import { PanelWork } from "./Services.ts";
import { few, Refusals } from "./Several.ts";
import { TicketNumber } from "./Support.ts";
import { DomainStatus, ServiceStatus } from "./Vocabulary.ts";

const oneOfThem = Schema.makeFilter(
  ({ domains, services }: { readonly domains: ReadonlyArray<unknown>; readonly services: ReadonlyArray<unknown> }) =>
    domains.length + services.length > 0 || { path: ["services"], issue: "a service or a domain" },
  { expected: "a service or a domain", problem: { _tag: "Missing" } },
);

/** Says who takes over which services and domains. All of them belong to the same customer now. */
export const Handover = Schema.Struct({
  /** Whose they are then. */
  customerId: CustomerId,
  /** Their add-ons go along. */
  services: few(ServiceId),
  domains: few(DomainId),
  /** Tickets of the same customer. Whoever takes them over reads all that was written in them. */
  tickets: few(TicketId),
  /** Whether the services get new passwords, where their panels can give them. */
  isRekeyed: Schema.Boolean,
  /** Whether both customers are told by mail. */
  isMailed: Schema.Boolean,
}).check(oneOfThem);
export type Handover = typeof Handover.Type;

/** What a customer has under one name, which goes to somebody else together or in parts. */
export const Belongings = Schema.Struct({
  customer: CustomerName,
  /** Only customers with the same one can take it over. */
  currency: Currency,
  services: Schema.Array(
    Schema.Struct({
      service: ServiceName,
      /** They go where it goes. */
      addons: Schema.Array(ServiceName),
      /** The first day that is not paid for. Nothing if it is paid for once. */
      nextDue: Schema.NullOr(CalendarDate),
      /** Whether a panel can give it another password. */
      hasPassword: Schema.Boolean,
    }),
  ),
  domains: Schema.Array(Schema.Struct({ ...DomainName.fields, nextDue: CalendarDate })),
  /** Those about the services. */
  tickets: Schema.Array(Schema.Struct({ id: TicketId, number: TicketNumber, subject: Schema.String })),
});
export type Belongings = typeof Belongings.Type;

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
}).check(oneOfThem);
export type HoldingsOrder = typeof HoldingsOrder.Type;

export const HoldingsRefusals = Refusals(Schema.Union([ServiceId, DomainId]));
export type HoldingsRefusals = typeof HoldingsRefusals.Type;
