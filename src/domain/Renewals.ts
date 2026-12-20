/** Renewals that customers pay for before they are invoiced. */
import { Record, Schema } from "effect";

import { Period } from "./Cycle.ts";
import { ServiceId } from "./Ids.ts";
import { Money } from "./Money.ts";
import { ServiceName } from "./Reference.ts";

/** No service is renewed earlier than one period ahead, by the longest that it can have. */
const longest = { monthly: 31, quarterly: 92, semiannually: 184, annually: 366, biennially: 731, triennially: 1096 };

const upTo = (maximum: number) => Schema.Int.check(Schema.isBetween({ minimum: 0, maximum }));

/** How many days before the next due date a service of each cycle can be renewed, where 0 stands for not at all. */
export const DaysAhead = Schema.Struct(Record.map(longest, upTo));
export type DaysAhead = typeof DaysAhead.Type;

/** As early as that is possible. */
export const earliest: DaysAhead = longest;

/** A service that its customer can renew now, with the period that would be paid for. */
export const RenewalOffer = Schema.Struct({ service: ServiceName, price: Money, period: Period });
export type RenewalOffer = typeof RenewalOffer.Type;

/** Asks about one service, or about all. */
export const RenewalFilter = Schema.Struct({ service: Schema.optionalKey(ServiceId) });
export type RenewalFilter = typeof RenewalFilter.Type;
