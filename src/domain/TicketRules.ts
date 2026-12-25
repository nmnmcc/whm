/** The rules by which wsctl does something with tickets, and what they would have done. */
import { Array, Schema } from "effect";

import { doesSomething, nothingDone, shape, TicketAction } from "./Automation.ts";
import { AdminId, CustomerId, DepartmentId, TicketId, TicketRuleId } from "./Ids.ts";
import { expects } from "./Problem.ts";
import { TicketNumber } from "./Support.ts";
import { Line } from "./Text.ts";
import { passing, TicketConditions } from "./TicketConditions.ts";

/** Which tickets a rule is about, and what is done with them. */
const matter = {
  conditions: TicketConditions,
  does: TicketAction,
  /** Who gets a mail about it. */
  tells: Schema.Struct({
    adminIds: Schema.Array(AdminId).check(Schema.isUnique()),
    /** All who work for the department that the ticket is in then. */
    department: Schema.Boolean,
  }),
} as const;

/** What is done with every ticket that is as a rule says, once until somebody writes there again. */
export const TicketRuleInput = Schema.Struct({
  name: Line,
  /** One that rests does nothing. When it is switched on again, it is about the tickets that are opened from then on. */
  enabled: Schema.Boolean,
  ...matter,
}).check(
  Schema.makeFilter(
    ({ does, tells }) =>
      doesSomething(does) || tells.department || Array.isReadonlyArrayNonEmpty(tells.adminIds) || nothingDone,
    expects(shape),
  ),
);
export type TicketRuleInput = typeof TicketRuleInput.Type;

/** Over how many days it is counted with how many tickets a rule has done something. */
export const hitsDays = 30;

export const TicketRuleView = Schema.Struct({
  ...TicketRuleInput.fields,
  id: TicketRuleId,
  /** With how many tickets it has done something in the last 30 days. */
  hits: Schema.Int,
  /** When it has last done something, if it ever has. */
  lastAt: Schema.NullOr(Schema.DateTimeUtc),
});
export type TicketRuleView = typeof TicketRuleView.Type;

/** How many tickets a trial shows. */
export const trialSize = 200;

/** A rule that is tried with the tickets of some past days. */
export const TicketRuleTrial = Schema.Struct({
  ...matter,
  /** The rule that is being changed, for a comparison with what it says now. */
  ruleId: Schema.NullOr(TicketRuleId),
  days: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 90 })),
});
export type TicketRuleTrial = typeof TicketRuleTrial.Type;

/** What a rule would have been about. */
export const TicketRuleHits = Schema.Struct({
  /** The conditions that were left out, as nobody knows any more how it was with the tickets then. */
  leftOut: Schema.Array(Schema.Literals(passing)),
  /** How many tickets it would have been about, and how many the rule as it is kept. */
  count: Schema.Int,
  countBefore: Schema.Int,
  /** How many mails it would have sent: to those whom it tells, and one with each answer. */
  mails: Schema.Int,
  /** The latest of them, up to 200. */
  tickets: Schema.Array(
    Schema.Struct({
      id: TicketId,
      number: TicketNumber,
      subject: Schema.String,
      requester: Schema.Struct({
        name: Schema.String,
        /** Is missing for whoever has asked without an account. */
        customerId: Schema.NullOr(CustomerId),
      }),
      departmentId: DepartmentId,
      createdAt: Schema.DateTimeUtc,
      /** From when on the ticket was as the rule says: the rule as it would be, or else the one that is kept. */
      hitAt: Schema.DateTimeUtc,
      /** When staff have first answered, if they have. */
      answeredAt: Schema.NullOr(Schema.DateTimeUtc),
      /** Whether the rule as it would be is about it, and the rule as it is kept. */
      isHit: Schema.Boolean,
      wasHit: Schema.Boolean,
    }),
  ),
});
export type TicketRuleHits = typeof TicketRuleHits.Type;
