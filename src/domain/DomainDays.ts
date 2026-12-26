/** What happens to a domain that nobody renews, by the days around its expiry. */
import { Array, Number, Order, Schema, Struct } from "effect";

import { Settings } from "./Settings.ts";

export const DomainStep = Schema.Literals(["invoice", "due", "notice", "expiry"]);
export type DomainStep = typeof DomainStep.Type;

/** The rules that say on which day. */
export const DomainRules = Schema.Struct(
  Struct.pick(Settings.fields, ["domainNoticesAfter", "domainNoticesBefore", "domainsDueBefore", "invoiceDaysBefore"]),
);
export type DomainRules = typeof DomainRules.Type;

/** A step, and how many days after the expiry. Of those before it the number is negative. */
export interface DomainDay {
  readonly step: DomainStep;
  readonly day: number;
}

export const domainDaysOf = ({
  domainNoticesAfter,
  domainNoticesBefore,
  domainsDueBefore,
  invoiceDaysBefore,
}: DomainRules): ReadonlyArray<DomainDay> =>
  Array.sortWith(
    [
      { step: "invoice", day: -domainsDueBefore - invoiceDaysBefore.domains },
      { step: "due", day: -domainsDueBefore },
      ...Array.map(domainNoticesBefore, (days) => ({ step: "notice" as const, day: -days })),
      { step: "expiry", day: 0 },
      ...Array.map(domainNoticesAfter, (days) => ({ step: "notice" as const, day: days })),
    ] satisfies ReadonlyArray<DomainDay>,
    Struct.get("day"),
    Order.Number,
  );

/** Whether one of some days is among those from the first to the last. */
const isWithin = (days: ReadonlyArray<number>, first: number, last: number): boolean =>
  Array.some(days, Number.between({ minimum: first, maximum: last }));

/**
 * Whether the notices are those that ICANN demands for generic domains: one about a month before the expiry, for which 26
 * to 35 days count, one about a week before, for which 4 to 10 do, and one within 5 days after it.
 *
 * @see https://www.icann.org/resources/pages/errp-2013-02-28-en paragraphs 2.1.1 and 2.1.2, and the note on the days
 */
export const meetsIcann = ({
  domainNoticesAfter: after,
  domainNoticesBefore: before,
}: Pick<DomainRules, "domainNoticesAfter" | "domainNoticesBefore">): boolean =>
  isWithin(before, 26, 35) && isWithin(before, 4, 10) && isWithin(after, 1, 5);
