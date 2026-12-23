/** What the staff have to do: what they write down themselves, and what wsctl cannot do about domains. */
import { and, eq, inArray, ne } from "drizzle-orm";
import { Effect, Option } from "effect";

import type { DomainId, TodoId } from "#domain/Ids";
import { pageOf, size } from "#domain/Page";
import { grants } from "#domain/Permission";
import type { HostName } from "#domain/Text";
import type { HandWork, TodoFilter, TodoInput, TodoStatus, TodoView } from "#domain/Todos";

import { Actor, adminId } from "./Actor.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, given } from "./database/Search.ts";
import { mailAdmin, mailStaff } from "./Jobs.ts";
import { asked, audit, first, known, officeWording } from "./Operation.ts";
import { self } from "./Staff.ts";

const { todos } = tables;

const nothing = { isNull: true } as const;

/** Which domain a to-do may be about. Those about domains are only for staff who may see domains. */
const ofDomains = Effect.map(self, ({ permissions }) => (grants(permissions, "services") ? undefined : nothing));

const ofTodo = {
  columns: { work: false },
  with: {
    assignee: { columns: { id: true, name: true } },
    domain: { columns: { id: true, name: true } },
  },
} as const;

/** Nobody has more to do than fits on one page, so that all of it can be ordered by day. */
const most = 1000;

export const list = Effect.fn("Todos.list")(function* ({ before, status, whose }: TodoFilter) {
  const { read } = yield* Database;
  const { id: me } = yield* self;
  const domainId = yield* ofDomains;
  const mine = whose === undefined ? undefined : [{ assigneeId: me }, { assigneeId: nothing }];
  if (status === "done") {
    return pageOf<TodoView>(
      yield* read.query.todos.findMany({
        ...ofTodo,
        where: { domainId: given(domainId), OR: given(mine), status, id: after(before) },
        orderBy: { id: "desc" },
        limit: size + 1,
      }),
    );
  }
  const entries: ReadonlyArray<TodoView> = yield* read.query.todos.findMany({
    ...ofTodo,
    where: { domainId: given(domainId), OR: given(mine), status: status ?? { ne: "done" } },
    orderBy: { dueOn: "asc", id: "asc" },
    limit: most,
  });
  return { entries, isLast: true };
});

/** A to-do that the one who acts may see. */
const seen = Effect.fnUntraced(function* (id: TodoId) {
  const { read } = yield* Database;
  const domainId = yield* ofDomains;
  return yield* asked(read.query.todos.findFirst({ where: { id, domainId: given(domainId) } }));
});

/** Those to whom something can be given. */
export const assignees = Effect.gen(function* () {
  const { read } = yield* Database;
  return yield* read.query.admins.findMany({
    where: { disabled: false },
    columns: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}).pipe(Effect.withSpan("Todos.assignees"));

/** Writes to whoever has something to do now because a colleague says so. */
const hand = Effect.fnUntraced(function* (todoId: TodoId, assigneeId: TodoInput["assigneeId"]) {
  if (assigneeId === null || Option.contains(adminId(yield* Actor), assigneeId)) return;
  yield* mailAdmin(assigneeId, { _tag: "StaffTodo", todoId });
});

const saved = (name: string) => audit({ _tag: "RecordSaved", record: "todo", name });

export const add = Effect.fn("Todos.add")(function* (input: TodoInput) {
  const writer = yield* Writer;
  const { id } = yield* known(first(writer.insert(todos).values(input).returning({ id: todos.id })));
  yield* hand(id, input.assigneeId);
  yield* saved(input.title);
  return id;
});

export const edit = Effect.fn("Todos.edit")(function* (id: TodoId, input: TodoInput) {
  const writer = yield* Writer;
  const { assigneeId } = yield* seen(id);
  yield* writer.update(todos).set(input).where(eq(todos.id, id));
  if (input.assigneeId !== assigneeId && input.status !== "done") yield* hand(id, input.assigneeId);
  yield* saved(input.title);
});

/** Says how far it is. Whatever else a colleague may have changed about it meanwhile stays. */
export const move = Effect.fn("Todos.move")(function* (id: TodoId, status: TodoStatus) {
  const writer = yield* Writer;
  const { title } = yield* seen(id);
  yield* writer.update(todos).set({ status }).where(eq(todos.id, id));
  yield* saved(title);
});

export const remove = Effect.fn("Todos.remove")(function* (id: TodoId) {
  const writer = yield* Writer;
  const { title } = yield* seen(id);
  yield* writer.delete(todos).where(eq(todos.id, id));
  yield* audit({ _tag: "RecordDeleted", record: "todo", name: title });
});

/** Leaves work on a domain to the staff, unless they know of it already. */
export const leave = Effect.fn("Todos.leave")(function* (
  domain: { readonly id: DomainId; readonly name: HostName },
  work: HandWork,
) {
  const writer = yield* Writer;
  const { format, messages } = yield* officeWording;
  const title = `${messages.vocabulary.task[work]}: ${format.host(domain.name)}`;
  const made = yield* first(
    writer
      .insert(todos)
      .values({ title, text: "", domainId: domain.id, work })
      .onConflictDoNothing()
      .returning({ id: todos.id }),
  );
  if (made === undefined) return;
  yield* mailStaff({ _tag: "StaffTodo", todoId: made.id });
  yield* saved(title);
});

/** Marks work on a domain as done that the staff were left with. */
export const finish = Effect.fn("Todos.finish")(function* (domainId: DomainId, works: ReadonlyArray<HandWork>) {
  const writer = yield* Writer;
  const done = yield* writer
    .update(todos)
    .set({ status: "done" })
    .where(and(eq(todos.domainId, domainId), inArray(todos.work, [...works]), ne(todos.status, "done")))
    .returning({ title: todos.title });
  yield* Effect.forEach(done, ({ title }) => saved(title), { discard: true });
});
