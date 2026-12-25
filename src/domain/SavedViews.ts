/** Lists that staff have narrowed down and keep under a name, for themselves or for others. */
import { Schema, Struct } from "effect";

import { CustomerFilter } from "./Accounts.ts";
import { StaffCorrectionFilter } from "./Corrections.ts";
import { RoleId, SavedViewId } from "./Ids.ts";
import { StaffInvoiceFilter } from "./Invoices.ts";
import { StaffOrderFilter } from "./Orders.ts";
import type { Permission } from "./Permission.ts";
import { ProjectFilter, ProjectTaskFilter } from "./Projects.ts";
import { StaffServiceFilter } from "./Services.ts";
import { TicketFilter } from "./Support.ts";
import { Line } from "./Text.ts";
import { ListConditions } from "./TicketConditions.ts";
import { TransitionFilter } from "./Transitions.ts";
import { ListedKind, QueueFilter } from "./Workbench.ts";

/** The filter of a list, but for the place where a part of it begins. A search for nothing is no condition. */
const asking = <Fields extends Schema.Struct.Fields>(fields: Fields) => ({
  ...Struct.omit(fields, ["before", "search"]),
  search: Schema.optionalKey(Line),
});

/** What each list is asked. */
export const ViewConditions = Schema.TaggedUnion({
  /** What waits for staff, without the to-dos alone, as they have a page of their own. */
  Queue: {
    filter: Schema.Struct({ ...asking(QueueFilter.fields), kind: Schema.optionalKey(ListedKind) }),
  },
  Customers: { filter: Schema.Struct(asking(CustomerFilter.fields)) },
  Orders: { filter: Schema.Struct(asking(StaffOrderFilter.fields)) },
  Services: { filter: Schema.Struct(asking(StaffServiceFilter.fields)) },
  Changes: { filter: Schema.Struct(asking(TransitionFilter.fields)) },
  Invoices: { filter: Schema.Struct(asking(StaffInvoiceFilter.fields)) },
  Corrections: { filter: Schema.Struct(asking(StaffCorrectionFilter.fields)) },
  Projects: { filter: Schema.Struct(asking(ProjectFilter.fields)) },
  /** What is still to be done on projects. */
  Tasks: { filter: Schema.Struct(asking(ProjectTaskFilter.fields)) },
  Tickets: {
    filter: Schema.Struct({
      ...Struct.omit(asking(TicketFilter.fields), ["conditions"]),
      conditions: Schema.optionalKey(ListConditions),
    }),
  },
});
export type ViewConditions = typeof ViewConditions.Type;

export const ViewedList = Schema.Literals(Struct.keys(ViewConditions.cases));
export type ViewedList = typeof ViewedList.Type;

/** What somebody must be allowed to see to have views of a list. Everybody has a queue. */
export const needsOfView: Readonly<Record<ViewedList, Permission | "any">> = {
  Queue: "any",
  Customers: "customers",
  Orders: "orders",
  Services: "services",
  Changes: "services",
  Invoices: "billing",
  Corrections: "billing",
  Tickets: "support",
  Projects: "projects",
  Tasks: "projects",
};

/** Who has a view. */
export const ViewReader = Schema.TaggedUnion({ Self: {}, Role: { roleId: RoleId }, Everyone: {} });
export type ViewReader = typeof ViewReader.Type;

export const SavedViewInput = Schema.Struct({
  name: Line,
  conditions: ViewConditions,
  /** Only whoever may change settings makes a view for others, and changes it. */
  reader: ViewReader,
  /** Whether the one who saves it gets a mail about what comes into it, once an hour. */
  isWatched: Schema.Boolean,
});
export type SavedViewInput = typeof SavedViewInput.Type;

/** So many entries of a view are counted at most, and looked through for new ones, those made last first. */
export const mostInView = 1000;

/** How many entries there are, up to one more than are counted. */
const count = Schema.Int;

export const SavedViewEntry = Schema.Struct({
  ...SavedViewInput.fields,
  id: SavedViewId,
  /** How many entries the one who asks sees there. `1001` stands for more than 1,000. */
  count,
  /** Whether the one who asks may change it. */
  mayChange: Schema.Boolean,
});
export type SavedViewEntry = typeof SavedViewEntry.Type;

/** What a view would have in it if it was saved. */
export const ViewMatches = Schema.Struct({ count });
