/** What wsctl cannot do about a domain, as no registrar does it. It is left to the staff as a to-do until it is done. */
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { Effect } from "effect";

import type { DomainId } from "#domain/Ids";
import type { HostName } from "#domain/Text";
import type { HandWork } from "#domain/Todos";

import { Writer } from "./database/Database.ts";
import { todos } from "./database/schema/index.ts";
import { mailStaff } from "./Jobs.ts";
import { audit, first, officeWording } from "./Operation.ts";

const saved = (name: string) => audit({ _tag: "RecordSaved", record: "todo", name });

/** Leaves work on a domain to the staff, unless they know of it already. */
export const leave = Effect.fn("DomainWork.leave")(function* (
  domain: { readonly id: DomainId; readonly name: HostName },
  work: HandWork,
) {
  const writer = yield* Writer;
  const { format, messages } = yield* officeWording;
  const title = `${messages.vocabulary.task[work]}: ${format.host(domain.name)}`;
  const made = yield* first(
    writer
      .insert(todos)
      .values({ title, text: "", about: { _tag: "Domain", id: domain.id }, work })
      .onConflictDoNothing()
      .returning({ id: todos.id }),
  );
  if (made === undefined) return;
  yield* mailStaff({ _tag: "StaffTodo", todoId: made.id });
  yield* saved(title);
});

/** Marks work on a domain as done that the staff were left with. */
export const finish = Effect.fn("DomainWork.finish")(function* (id: DomainId, works: ReadonlyArray<HandWork>) {
  const writer = yield* Writer;
  const done = yield* writer
    .update(todos)
    .set({ status: "done" })
    .where(and(eq(sql`${todos.about} ->> 'id'`, id), inArray(todos.work, [...works]), ne(todos.status, "done")))
    .returning({ title: todos.title });
  yield* Effect.forEach(done, ({ title }) => saved(title), { discard: true });
});
