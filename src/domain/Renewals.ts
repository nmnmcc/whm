/** What a customer keeps until somebody ends it, and what is invoiced for it next. */
import { Schema } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { Recurring } from "./Cycle.ts";
import { BillableId, DomainId, ServiceAddonId, ServiceId } from "./Ids.ts";
import { Money } from "./Money.ts";
import { ServiceName } from "./Reference.ts";
import { HostName } from "./Text.ts";
import { TranslatedLine } from "./Translated.ts";

const next = {
  /** The first day that was not invoiced yet. */
  begins: CalendarDate,
  price: Money,
  /** Whether an invoice for it waits for its payment. */
  isOwed: Schema.Boolean,
};

/** What will be invoiced again. */
export const UpcomingRenewals = Schema.Struct({
  services: Schema.Array(Schema.Struct({ ...ServiceName.fields, cycle: Recurring, ...next })),
  addons: Schema.Array(
    Schema.Struct({
      id: ServiceAddonId,
      name: TranslatedLine,
      domain: Schema.NullOr(HostName),
      cycle: Recurring,
      ...next,
    }),
  ),
  domains: Schema.Array(Schema.Struct({ id: DomainId, name: HostName, years: Schema.Int, ...next })),
  /** What is invoiced for something else, whether that is planned or not. */
  billables: Schema.Array(Schema.Struct({ id: BillableId, description: Schema.String, cost: Money })),
});
export type UpcomingRenewals = typeof UpcomingRenewals.Type;

/** Another day until which a service is to be paid for. The days until then are invoiced. */
export const DueDayMove = Schema.Struct({ day: CalendarDate });
export type DueDayMove = typeof DueDayMove.Type;

const chosen = <Id extends Schema.Top>(id: Id) => Schema.Array(id).check(Schema.isUnique());

/** What is invoiced before its time. */
export const RenewalChoice = Schema.Struct({
  services: chosen(ServiceId),
  addons: chosen(ServiceAddonId),
  domains: chosen(DomainId),
  billables: chosen(BillableId),
});
export type RenewalChoice = typeof RenewalChoice.Type;
