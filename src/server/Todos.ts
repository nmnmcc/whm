/** What the staff have to do: what they write down themselves, and what wsctl cannot do about domains. */
import { eq, or, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import { Array, DateTime, Effect, HashMap, Option, Struct } from "effect";

import type { TodoId } from "#domain/Ids";
import { RelatedKind } from "#domain/Matter";
import { pageOf, size } from "#domain/Page";
import { grants } from "#domain/Permission";
import { needsOfHit } from "#domain/Search";
import type { NewTodo, TodoFilter, TodoInput, TodosProgress, TodoStep, TodoSteps, TodoView } from "#domain/Todos";

import { Actor, adminId } from "./Actor.ts";
import * as Colleagues from "./Colleagues.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, given } from "./database/Search.ts";
import { mailAdmin } from "./Jobs.ts";
import { asked, audit, first, known } from "./Operation.ts";
import * as Search from "./Search.ts";
import { self } from "./Staff.ts";

const { todos } = tables;

const nothing = { isNull: true } as const;

/** What of a to-do says who sees it. */
type Columns = Readonly<Record<"about" | "assigneeId", SQLWrapper>>;

/** Which to-dos someone sees: all but those about what they may not see, unless it is they who have to do it. */
export const seeing = Effect.map(self, ({ id, permissions }) => {
  const hidden = Array.filter(RelatedKind.literals, (kind) => !grants(permissions, needsOfHit[kind]));
  return ({ about, assigneeId }: Columns): SQL | undefined =>
    Array.isReadonlyArrayEmpty(hidden)
      ? undefined
      : or(sql`coalesce(${about} ->> '_tag', '') not in ${hidden}`, sql`${assigneeId} = ${id}`);
});

/** Whether something is about the record with this ID. */
const isAbout = (about: SQLWrapper, id: string) => sql`${about} ->> 'id' = ${id}`;

const ofTodo = {
  with: { assignee: { columns: { id: true, name: true } } },
} as const;

type Found = typeof todos.$inferSelect & Pick<TodoView, "assignee">;

/** To-dos with what they are about. */
const shown = Effect.fnUntraced(function* (found: ReadonlyArray<Found>) {
  const hits = yield* Search.shownAll(Array.flatMap(found, ({ about }) => Array.fromNullishOr(about)));
  return Array.map(found, ({ about, work, ...todo }): TodoView => ({
    ...todo,
    about: about === null ? null : Option.getOrNull(HashMap.get(hits, about.id)),
    isLeft: work !== null,
  }));
});

/** Nobody has more to do than fits on one page, so that all of it can be ordered by day. */
const most = 1000;

export const list = Effect.fn("Todos.list")(function* ({ about, before, status, whose }: TodoFilter) {
  const { read } = yield* Database;
  const { id: me } = yield* self;
  const isSeen = yield* seeing;
  const where = {
    AND: [
      { RAW: (todo: typeof todos) => given(isSeen(todo)) },
      { RAW: (todo: typeof todos) => given(about === undefined ? undefined : isAbout(todo.about, about)) },
      whose === undefined ? {} : { OR: [{ assigneeId: me }, { assigneeId: nothing }] },
    ],
  };
  if (status === "done") {
    const { entries, isLast } = pageOf(
      yield* read.query.todos.findMany({
        ...ofTodo,
        where: { ...where, status, id: after(before) },
        orderBy: { id: "desc" },
        limit: size + 1,
      }),
    );
    return { entries: yield* shown(entries), isLast };
  }
  const found = yield* read.query.todos.findMany({
    ...ofTodo,
    where: { ...where, status: status ?? { ne: "done" } },
    orderBy: { dueOn: "asc", id: "asc" },
    limit: most,
  });
  return { entries: yield* shown(found), isLast: true };
});

/** A to-do that the one who acts may see. */
const seen = Effect.fnUntraced(function* (id: TodoId) {
  const { read } = yield* Database;
  const isSeen = yield* seeing;
  return yield* asked(read.query.todos.findFirst({ ...ofTodo, where: { id, RAW: (todo) => given(isSeen(todo)) } }));
});

export const view = Effect.fn("Todos.view")(function* (id: TodoId) {
  const [found] = yield* shown([yield* seen(id)]);
  return yield* known(Effect.succeed(found));
});

/** Writes to whoever has something to do now because a colleague says so. */
const hand = Effect.fnUntraced(function* (todoId: TodoId, assigneeId: TodoInput["assigneeId"]) {
  if (assigneeId === null || Option.contains(adminId(yield* Actor), assigneeId)) return;
  yield* Colleagues.requireAble(assigneeId, "Todo");
  yield* mailAdmin(assigneeId, { _tag: "StaffTodo", todoId });
});

const saved = (name: string) => audit({ _tag: "RecordSaved", record: "todo", name });

/** Steps as they are kept. One that was done already keeps the time of that. */
const stepped = Effect.fnUntraced(function* (steps: TodoSteps["steps"], before: ReadonlyArray<TodoStep> = []) {
  const now = yield* DateTime.now;
  return Array.map(steps, ({ isDone, title }): TodoStep => {
    const former = Array.findFirst(before, (step) => step.title === title && step.doneAt !== null);
    return { title, doneAt: isDone ? Option.getOrElse(Option.map(former, Struct.get("doneAt")), () => now) : null };
  });
});

export const add = Effect.fn("Todos.add")(function* ({ about = null, steps = [], ...input }: NewTodo) {
  const writer = yield* Writer;
  if (about !== null) yield* Search.see(about);
  const kept = { ...input, about, steps: yield* stepped(steps) };
  const { id } = yield* known(first(writer.insert(todos).values(kept).returning({ id: todos.id })));
  yield* hand(id, input.assigneeId);
  yield* saved(input.title);
  return id;
});

/** Changes what is said of a to-do. Whatever else a colleague may have changed about it meanwhile stays. */
export const change = Effect.fn("Todos.change")(function* (id: TodoId, said: Partial<TodoInput>) {
  const writer = yield* Writer;
  const before = yield* seen(id);
  const { assigneeId, status, title } = { ...before, ...said };
  yield* writer.update(todos).set(said).where(eq(todos.id, id));
  if (assigneeId !== before.assigneeId && status !== "done") yield* hand(id, assigneeId);
  yield* saved(title);
});

/** Says how far some to-dos are. One that somebody has deleted meanwhile is not missed. */
export const moveAll = Effect.fn("Todos.moveAll")(({ status, todos: ids }: TodosProgress) =>
  Effect.forEach(ids, (id) => Effect.catchTag(change(id, { status }), "NotFound", () => Effect.void), {
    discard: true,
  }),
);

/** Sets of what a to-do consists, and what of it is done. */
export const setSteps = Effect.fn("Todos.setSteps")(function* (id: TodoId, steps: TodoSteps["steps"]) {
  const writer = yield* Writer;
  const { steps: before, title } = yield* seen(id);
  yield* writer
    .update(todos)
    .set({ steps: yield* stepped(steps, before) })
    .where(eq(todos.id, id));
  yield* saved(title);
});

export const remove = Effect.fn("Todos.remove")(function* (id: TodoId) {
  const writer = yield* Writer;
  const { title } = yield* seen(id);
  yield* writer.delete(todos).where(eq(todos.id, id));
  yield* audit({ _tag: "RecordDeleted", record: "todo", name: title });
});
