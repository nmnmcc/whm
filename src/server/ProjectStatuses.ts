/** The statuses that projects can have: those that wsctl gives by itself, and those that the operator adds. */
import { count, eq, inArray } from "drizzle-orm";
import { Effect } from "effect";

import type { OwnProjectStatusId } from "#domain/Ids";
import type { ProjectStatus, ProjectStatusEdit, ProjectStatusId, ProjectStatusInput } from "#domain/Projects";
import { projectStatusName } from "#localization/Statuses";

import { Database, Writer } from "./database/Database.ts";
import { last, placeIn } from "./database/Position.ts";
import * as tables from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import { asked, audit, first, known, officeWording } from "./Operation.ts";

const { projects, projectStatuses } = tables;

/** All of them, in the order of the operator. */
export const list = Database.use(({ read }) =>
  read.query.projectStatuses.findMany({ columns: { position: false }, orderBy: { position: "asc", id: "asc" } }),
).pipe(Effect.withSpan("ProjectStatuses.list"));

/** How many projects have each of them. Those that no project has are left out. */
export const counts = Database.use(({ read }) =>
  read.select({ id: projects.status, projects: count() }).from(projects).groupBy(projects.status),
).pipe(Effect.withSpan("ProjectStatuses.counts"));

const saved = Effect.fnUntraced(function* (status: Pick<ProjectStatus, "id" | "name">) {
  yield* audit({ _tag: "RecordSaved", record: "projectStatus", name: projectStatusName(yield* officeWording, status) });
});

export const add = Effect.fn("ProjectStatuses.add")(function* (input: ProjectStatusInput) {
  const writer = yield* Writer;
  const status = yield* known(
    first(
      writer
        .insert(projectStatuses)
        .values({ ...input, position: last(projectStatuses.position) })
        .returning(),
    ),
  );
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

/** Puts them in another order, in which people choose among them. */
export const arrange = Effect.fn("ProjectStatuses.arrange")(function* (ids: ReadonlyArray<ProjectStatusId>) {
  const writer = yield* Writer;
  yield* writer
    .update(projectStatuses)
    .set({ position: placeIn(ids, projectStatuses.id) })
    .where(inArray(projectStatuses.id, ids));
  yield* audit({ _tag: "RecordsArranged", record: "projectStatus" });
});

/** Removes a status that the operator has added. Another one takes its place at the projects that have it. */
export const remove = Effect.fn("ProjectStatuses.remove")(function* (
  id: OwnProjectStatusId,
  { successor }: { readonly successor: ProjectStatusId },
) {
  if (successor === id) return yield* refuse("in_use");
  const writer = yield* Writer;
  yield* writer.update(projects).set({ status: successor }).where(eq(projects.status, id));
  const gone = yield* asked(first(writer.delete(projectStatuses).where(eq(projectStatuses.id, id)).returning()));
  return yield* audit({
    _tag: "RecordDeleted",
    record: "projectStatus",
    name: projectStatusName(yield* officeWording, gone),
  });
});
