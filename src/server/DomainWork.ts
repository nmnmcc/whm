/** What wsctl cannot do about a domain, as no registrar does it. It is left to the staff as a to-do until it is done. */
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { Effect } from "effect";

import type { DomainId } from "#domain/Ids";
import type { Related } from "#domain/Matter";
import type { HostName } from "#domain/Text";
import type { HandWork } from "#domain/Todos";

import { Writer } from "./database/Database.ts";
import { todos } from "./database/schema/index.ts";
import { mailStaff } from "./Jobs.ts";
import { audit, first, Office, officeWording } from "./Operation.ts";

/** Leaves work on a domain to the staff, unless they know of it already. */
export const leave = Effect.fn("DomainWork.leave")(function* (
  domain: { readonly id: DomainId; readonly name: HostName },
  work: HandWork,
) {
  const writer = yield* Writer;
  const { format, messages } = yield* officeWording;
  const title = `${messages.vocabulary.task[work]}: ${format.host(domain.name)}`;
  const about: Related = { _tag: "Domain", id: domain.id };
  const made = yield* first(
    writer.insert(todos).values({ title, text: "", about, work }).onConflictDoNothing().returning({ id: todos.id }),
  );
  if (made === undefined) return;
  yield* mailStaff({ _tag: "StaffTodo", todoId: made.id });
  yield* audit({ _tag: "TodoAdded", todoId: made.id, todo: title, about });
});

/** Marks work on a domain as done that the staff were left with. */
export const finish = Effect.fn("DomainWork.finish")(function* (id: DomainId, works: ReadonlyArray<HandWork>) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const done = yield* writer
    .update(todos)
    .set({ doneAt: now })
    .where(and(eq(sql`${todos.about} ->> 'id'`, id), inArray(todos.work, [...works]), isNull(todos.doneAt)))
    .returning({ todoId: todos.id, todo: todos.title, about: todos.about });
  yield* Effect.forEach(done, (todo) => audit({ _tag: "TodoDone", ...todo }), { discard: true });
});
