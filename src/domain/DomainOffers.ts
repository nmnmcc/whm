/** A domain that its customer hands over to another one. Nothing changes before that one accepts. */
import { Schema } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { DomainId } from "./Ids.ts";
import { Money } from "./Money.ts";
import { Email, HostName } from "./Text.ts";

/** For how many days it can be accepted. */
export const offeredFor = 14;

/** What is offered now of a domain, as its customer sees it. */
export const DomainOffer = Schema.Struct({
  /** Whoever accepts reads the mails there. */
  email: Email,
  /** The last day on which it can be accepted. */
  until: CalendarDate,
});
export type DomainOffer = typeof DomainOffer.Type;

export const DomainOfferInput = Schema.Struct({ email: Email });
export type DomainOfferInput = typeof DomainOfferInput.Type;

/** What a domain costs whoever takes it over. They accept this, and nothing else. */
export const DomainTerms = Schema.Struct({
  /** The first day that is not paid for. If a renewal was invoiced already, they pay it as well. */
  from: CalendarDate,
  /** What a renewal costs them with all that belongs to the domain, taxes included. */
  renewal: Money,
  /** For how many years it is renewed then. */
  years: Schema.Int,
  isAutomatic: Schema.Boolean,
});
export type DomainTerms = typeof DomainTerms.Type;

/** A domain that somebody can take over. */
export const OfferedDomain = Schema.Struct({
  id: DomainId,
  name: HostName,
  /** The name of the account that has it now. */
  giver: Schema.String,
  expiresOn: Schema.NullOr(CalendarDate),
  until: CalendarDate,
  /** Nothing if the two accounts pay in different currencies, between which no domain moves. */
  terms: Schema.NullOr(DomainTerms),
});
export type OfferedDomain = typeof OfferedDomain.Type;
