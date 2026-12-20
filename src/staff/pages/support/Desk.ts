/** What the pages about tickets need alike. */
import { Array, pipe } from "effect";
import { UiHttpApi } from "effect/ui";

import type { StaffSession } from "#domain/Access";
import type { AdminId } from "#domain/Ids";
import type { DepartmentView } from "#domain/Support";

import { commands, queries } from "../../Client.ts";

export class ListDepartments extends UiHttpApi.QueryService<ListDepartments>()("staff/ListDepartments", {
  ...queries,
  group: "desk",
  endpoint: "departments",
}) {}
export class ListCannedReplies extends UiHttpApi.QueryService<ListCannedReplies>()("staff/ListCannedReplies", {
  ...queries,
  group: "desk",
  endpoint: "cannedReplies",
}) {}
export class AddMailFilter extends UiHttpApi.CommandService<AddMailFilter>()("staff/AddMailFilter", {
  ...commands,
  group: "desk",
  endpoint: "addMailFilter",
}) {}

interface Colleague {
  readonly id: AdminId;
  readonly name: string;
}

/** Whether an administrator sees the tickets of a department. Those who belong to none see all. */
export const isSeenBy = (
  session: StaffSession | null,
  departments: ReadonlyArray<typeof DepartmentView.Type>,
  departmentId: string,
): boolean => {
  const own = Array.filter(departments, ({ staff }) => Array.some(staff, ({ id }) => id === session?.id));
  return Array.isReadonlyArrayEmpty(own) || Array.some(own, ({ id }) => id === departmentId);
};

/** Those who can take care of a ticket, as choices: first whoever asks, and then the staff of the departments. */
export const colleaguesIn = (
  departments: ReadonlyArray<typeof DepartmentView.Type>,
  session: StaffSession | null,
  me: (name: string) => string,
  ...others: ReadonlyArray<Colleague>
) =>
  pipe(
    [
      ...(session === null ? [] : [{ id: session.id, name: me(session.name) }]),
      ...Array.flatMap(departments, ({ staff }) => staff),
      ...others,
    ],
    Array.dedupeWith((one, other) => one.id === other.id),
    Array.map(({ id, name }) => ({ value: id, label: name })),
  );
