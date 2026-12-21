/** Tasks that projects can begin with, as the operator keeps them. */
import { eq } from "drizzle-orm";
import { Effect } from "effect";

import type { TaskListId } from "#domain/Ids";
import type { TaskListInput } from "#domain/Projects";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { asked, audit, first, known } from "./Operation.ts";

const { taskLists } = tables;

export const list = Database.use(({ read }) =>
  read.query.taskLists.findMany({ orderBy: { name: "asc", id: "asc" } }),
).pipe(Effect.withSpan("TaskLists.list"));

export const add = Effect.fn("TaskLists.add")(function* (input: TaskListInput) {
  const writer = yield* Writer;
  const { id } = yield* known(first(writer.insert(taskLists).values(input).returning({ id: taskLists.id })));
  yield* audit({ _tag: "RecordSaved", record: "taskList", name: input.name });
  return id;
});

export const edit = Effect.fn("TaskLists.edit")(function* (id: TaskListId, input: TaskListInput) {
  const writer = yield* Writer;
  yield* asked(first(writer.update(taskLists).set(input).where(eq(taskLists.id, id)).returning({ id: taskLists.id })));
  yield* audit({ _tag: "RecordSaved", record: "taskList", name: input.name });
});

export const remove = Effect.fn("TaskLists.remove")(function* (id: TaskListId) {
  const writer = yield* Writer;
  const { name } = yield* asked(first(writer.delete(taskLists).where(eq(taskLists.id, id)).returning()));
  yield* audit({ _tag: "RecordDeleted", record: "taskList", name });
});
