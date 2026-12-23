/** What wsctl does with a ticket by itself, by a rule or once because somebody has planned it. */
import { Array, Equal, Schema, Struct } from "effect";

import { AdminId, DepartmentId, FieldId, TicketPlanId } from "./Ids.ts";
import { expects, type Shape } from "./Problem.ts";
import { Notes, Tags } from "./Text.ts";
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

/** To whom a ticket is given. In turn and by load, it is somebody of its department, unless somebody takes care of it already. */
export const Assignment = Schema.TaggedUnion({
  Person: { adminId: AdminId },
  /** Whoever has waited longest for one. */
  InTurn: {},
  /** Whoever takes care of the fewest that are not done. */
  FewestOpen: {},
});
export type Assignment = typeof Assignment.Type;

/** What happens to a ticket. What is null or empty stays as it is. */
export const TicketAction = Schema.Struct({
  departmentId: Schema.NullOr(DepartmentId),
  status: Schema.NullOr(TicketStatusId),
  priority: Schema.NullOr(Priority),
  assignment: Schema.NullOr(Assignment),
  /** Words by which it is found again, besides those that it has. */
  tags: Tags,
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
  assignment: null,
  tags: [],
  pinned: null,
  note: "",
  answer: "",
  field: null,
};

export const doesSomething = (action: TicketAction): boolean =>
  Array.some(Struct.keys(noAction), (part) => !Equal.equals(action[part], noAction[part]));

/** What is wrong with a rule or a plan that would do nothing. */
export const shape: Shape = "some_action";
export const nothingDone = { path: ["does", "status"], issue: expects(shape).expected };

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
