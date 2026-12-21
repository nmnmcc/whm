/** The statuses that projects can have: those that wsctl gives by itself, and those that the operator adds. */
import { eq } from "drizzle-orm";
import { Effect } from "effect";

import type { OwnProjectStatusId } from "#domain/Ids";
import type { ProjectStatusEdit, ProjectStatusId, ProjectStatusInput, ProjectStatusView } from "#domain/Projects";
import { projectStatusName } from "#localization/Statuses";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { asked, audit, first, known, officeWording } from "./Operation.ts";

const { projects, projectStatuses } = tables;

/** All of them, in the order of the operator. */
export const list = Database.use(({ read }) =>
  read.query.projectStatuses.findMany({ orderBy: { position: "asc", id: "asc" } }),
).pipe(Effect.withSpan("ProjectStatuses.list"));

const saved = Effect.fnUntraced(function* (status: Pick<ProjectStatusView, "id" | "name">) {
  yield* audit({ _tag: "RecordSaved", record: "projectStatus", name: projectStatusName(yield* officeWording, status) });
});

export const add = Effect.fn("ProjectStatuses.add")(function* (input: ProjectStatusInput) {
  const writer = yield* Writer;
  const status = yield* known(first(writer.insert(projectStatuses).values(input).returning()));
  yield* saved(status);
  return status.id;
});

/** Changes a status. What the ones that wsctl gives by itself mean stays as it is. */
export const edit = Effect.fn("ProjectStatuses.edit")(function* (id: ProjectStatusId, input: ProjectStatusEdit) {
  const writer = yield* Writer;
  yield* saved(
    yield* asked(first(writer.update(projectStatuses).set(input).where(eq(projectStatuses.id, id)).returning())),
  );
});

/**
 * Removes a status that the operator has added. Another one takes its place
 * at the projects that have it. Without one, no project may have it any more.
 */
export const remove = Effect.fn("ProjectStatuses.remove")(function* (
  id: OwnProjectStatusId,
  { successor }: { readonly successor?: ProjectStatusId | undefined },
) {
  const writer = yield* Writer;
  if (successor !== undefined && successor !== id) {
    yield* writer.update(projects).set({ status: successor }).where(eq(projects.status, id));
  }
  const gone = yield* asked(first(writer.delete(projectStatuses).where(eq(projectStatuses.id, id)).returning()));
  yield* audit({ _tag: "RecordDeleted", record: "projectStatus", name: projectStatusName(yield* officeWording, gone) });
});
