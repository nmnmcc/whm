/**
 * What wsctl does with tickets by itself: by a rule when one is left waiting, or once because somebody has planned it.
 */
import { Array, Option, Schema, Struct } from "effect";

import { AdminId, DepartmentId, FieldId, TicketPlanId, TicketRuleId } from "./Ids.ts";
import { expects, type Shape } from "./Problem.ts";
import { Line, Notes } from "./Text.ts";
import { TicketStatusId } from "./TicketStatus.ts";
import { Trouble } from "./Trouble.ts";
import { PlanLimit, PlanState, Priority } from "./Vocabulary.ts";

/**
 * A custom field of the department that the ticket is in then, and the value
 * that it gets. It is checked by the rules of the field when it is planned and
 * again when it is done. Passwords are not set in this way, as what is planned
 * is not sealed.
 */
export const FieldSetting = Schema.Struct({ fieldId: FieldId, value: Schema.Union([Schema.String, Schema.Boolean]) });
export type FieldSetting = typeof FieldSetting.Type;

/** What happens to a ticket. What is null or empty stays as it is. */
export const TicketAction = Schema.Struct({
  departmentId: Schema.NullOr(DepartmentId),
  status: Schema.NullOr(TicketStatusId),
  priority: Schema.NullOr(Priority),
  assigneeId: Schema.NullOr(AdminId),
  /** Whether it stands at the top of the list. */
  pinned: Schema.NullOr(Schema.Boolean),
  /** What only staff see. */
  note: Notes,
  /** What the side that asked is told. It can have placeholders. */
  answer: Notes,
  field: Schema.NullOr(FieldSetting),
});
export type TicketAction = typeof TicketAction.Type;

export const noAction: TicketAction = {
  departmentId: null,
  status: null,
  priority: null,
  assigneeId: null,
  pinned: null,
  note: "",
  answer: "",
  field: null,
};

const doesSomething = (action: TicketAction): boolean =>
  Array.some(Struct.keys(noAction), (part) => action[part] !== noAction[part]);

const shape: Shape = "some_action";
const nothingDone = { path: ["does", "status"], issue: expects(shape).expected };

/** Which tickets a rule is about. A list without entries leaves nothing out. */
export const TicketCondition = Schema.Struct({
  departmentIds: Schema.Array(DepartmentId).check(Schema.isUnique()),
  /** Without any, the rule is about all tickets that are not done. */
  statuses: Schema.Array(TicketStatusId).check(Schema.isUnique()),
  priorities: Schema.Array(Priority).check(Schema.isUnique()),
  /** For how many minutes nobody has written. */
  silentMinutes: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 525_600 })),
});
export type TicketCondition = typeof TicketCondition.Type;

/**
 * The department of every ticket that a rule is about, if that is one. Only
 * then can the rule set a field without moving the tickets somewhere.
 */
export const soleDepartment = <Id extends string>(departmentIds: ReadonlyArray<Id>): Id | null =>
  departmentIds.length === 1 ? Option.getOrNull(Array.head(departmentIds)) : null;

/** What is done with every ticket that is left waiting for too long. */
export const TicketRuleInput = Schema.Struct({
  name: Line,
  when: TicketCondition,
  does: TicketAction,
  /** Who gets a mail about it. */
  tells: Schema.Struct({
    adminIds: Schema.Array(AdminId).check(Schema.isUnique()),
    /** All who work for the department that the ticket is in then. */
    department: Schema.Boolean,
  }),
}).check(
  Schema.makeFilter(
    ({ does, tells }) =>
      doesSomething(does) || tells.department || Array.isReadonlyArrayNonEmpty(tells.adminIds) || nothingDone,
    expects(shape),
  ),
);
export type TicketRuleInput = typeof TicketRuleInput.Type;

export const TicketRuleView = Schema.Struct({ ...TicketRuleInput.fields, id: TicketRuleId });
export type TicketRuleView = typeof TicketRuleView.Type;

/** When something planned is due. */
export const Due = Schema.TaggedUnion({
  At: { at: Schema.DateTimeUtc },
  After: { hours: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 8760 })) },
});
export type Due = typeof Due.Type;

/** What is done once with one ticket. */
export const TicketPlanInput = Schema.Struct({ due: Due, limit: PlanLimit, does: TicketAction }).check(
  Schema.makeFilter(({ does }) => doesSomething(does) || nothingDone, expects(shape)),
);
export type TicketPlanInput = typeof TicketPlanInput.Type;

export const TicketPlanView = Schema.Struct({
  id: TicketPlanId,
  dueAt: Schema.DateTimeUtc,
  limit: PlanLimit,
  does: TicketAction,
  state: PlanState,
  /** Why it has not worked so far, or never did. */
  trouble: Schema.NullOr(Trouble),
  /** Who has planned it. */
  planner: Schema.NullOr(Schema.String),
});
export type TicketPlanView = typeof TicketPlanView.Type;
