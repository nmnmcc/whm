/** A domain as the pages about it show it to the customer whose it is. */
import { Schema, Struct } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { DomainOffer } from "./DomainOffers.ts";
import { DomainView } from "./Domains.ts";
import { LateStage } from "./Extensions.ts";
import { Money } from "./Money.ts";
import { OutlookEntry } from "./Renewals.ts";
import { OwnServiceEntry } from "./Services.ts";
import { SiteLead } from "./SiteLeads.ts";
import { HostName } from "./Text.ts";

/** The pages about a domain beside its first one. */
export const OwnDomainPart = Schema.Literals(["dns", "forwarding", "contacts", "security", "transfer"]);
export type OwnDomainPart = typeof OwnDomainPart.Type;

/** What a domain goes through after its expiry, as long as it can be renewed, with what that costs then, taxes included. */
export const LatePhase = Schema.Struct({
  stage: LateStage,
  from: CalendarDate,
  /** The last day of it. */
  until: CalendarDate,
  /** The usual price of a renewal with the extras of the domain. */
  renewal: Money,
  /** What is charged beside that because it is late. */
  fee: Money,
  total: Money,
});
export type LatePhase = typeof LatePhase.Type;

export const OwnDomainView = Schema.Struct({
  ...DomainView.fields,
  /** What is due for it next. Nothing if it is not here, or not any more. */
  outlook: Schema.NullOr(OutlookEntry),
  /** What comes after the day on which it expires, the first before the others, unless it is renewed. */
  late: Schema.Array(LatePhase),
  /** The website that the customer has for it. Nothing if there is none, or if the reader may not see services. */
  website: Schema.NullOr(OwnServiceEntry),
  /** The website to which it goes on once it is there, if it was ordered for that and the reader may see services. */
  goesOnTo: Schema.NullOr(Schema.Struct({ site: HostName, ...Struct.pick(SiteLead.fields, ["web", "mail"]) })),
  /** To whom it is offered, if to anybody. Nothing where the reader does not give it to another customer. */
  handover: Schema.NullOr(Schema.Struct({ offer: Schema.NullOr(DomainOffer) })),
});
export type OwnDomainView = typeof OwnDomainView.Type;
