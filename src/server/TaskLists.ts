/** Tasks that projects can begin with, as the operator keeps them, and what those projects cost. */
import { eq } from "drizzle-orm";
import { Array, Effect, Struct } from "effect";

import type { AdminId, ProductId, TaskListId } from "#domain/Ids";
import type { ProjectPayer, Responsible, TaskListInput, TaskListProduct, TaskListView } from "#domain/Projects";
import type { CurrencyCode } from "#domain/Text";

import * as Currencies from "./Currencies.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { asked, audit, first, known } from "./Operation.ts";
import { leastBusy, stillWorking, worker, workers } from "./ProjectStaff.ts";

const { projects, taskLists } = tables;

export type TaskList = typeof taskLists.$inferSelect;

/** Who would be responsible for a project that begins with a list now. */
export const holderOf = ({ assigneeId, byLoad }: Pick<TaskList, "assigneeId" | "byLoad">) =>
  byLoad ? leastBusy : stillWorking(assigneeId);

const responsibleOf = ({ assigneeId, byLoad }: Pick<TaskList, "assigneeId" | "byLoad">): Responsible | null =>
  byLoad ? "fewest" : assigneeId;

export const list = Effect.gen(function* () {
  const { read } = yield* Database;
  const found = yield* read.query.taskLists.findMany({
    orderBy: { name: "asc", id: "asc" },
    extras: { projects: (each) => read.$count(projects, eq(projects.taskListId, each.id)) },
  });
  const able = new Set(Array.map(yield* workers, Struct.get("id")));
  const still = (id: AdminId | null) => (id !== null && able.has(id) ? id : null);
  return yield* Effect.forEach(found, (each) =>
    Effect.map(holderOf(each), (nextId): TaskListView => ({
      ...Struct.pick(each, ["id", "name", "productId", "way", "projects"]),
      responsible: responsibleOf({ ...each, assigneeId: still(each.assigneeId) }),
      tasks: Array.map(each.tasks, (task) => ({ ...task, assigneeId: still(task.assigneeId) })),
      nextId,
    })),
  );
}).pipe(Effect.withSpan("TaskLists.list"));

/** What a product costs in a currency, if it costs something once. */
const once = (currency: CurrencyCode) => ({ columns: { price: true }, where: { currency, cycle: "onetime" } }) as const;

/** The products that a list can belong to. */
export const products = Effect.gen(function* () {
  const { read } = yield* Database;
  const { code, decimals } = yield* Currencies.standard;
  const found = yield* read.query.products.findMany({
    columns: { id: true, name: true },
    with: { prices: once(code) },
    orderBy: { position: "asc", id: "asc" },
  });
  return Array.map(found, ({ id, name, prices: [price] }): TaskListProduct => ({
    id,
    name,
    price: price === undefined ? null : { amount: price.price, currency: { code, decimals } },
  }));
}).pipe(Effect.withSpan("TaskLists.products"));

/** What projects cost in a currency that begin with each list, as far as its product says so. */
export const prices = Effect.fn("TaskLists.prices")(function* (currency: CurrencyCode) {
  const { read } = yield* Database;
  const found = yield* read.query.taskLists.findMany({
    columns: { id: true },
    with: { product: { columns: {}, with: { prices: once(currency) } } },
  });
  return Array.flatMap(found, ({ id, product }): ProjectPayer["prices"] =>
    Array.map(product?.prices ?? [], ({ price }) => ({ taskListId: id, price })),
  );
});

/** The lists of a product, with each of which a project begins once it is ordered. */
export const ofProduct = Effect.fn("TaskLists.ofProduct")(function* (productId: ProductId) {
  const { read } = yield* Database;
  return yield* read.query.taskLists.findMany({ where: { productId }, orderBy: { id: "asc" } });
});

/** What is kept of a list, which names only products that there are, and only those who work on projects. */
const checked = Effect.fnUntraced(function* ({ responsible, ...input }: TaskListInput) {
  const { read } = yield* Database;
  const byLoad = responsible === "fewest";
  const assigneeId = byLoad ? null : responsible;
  if (input.productId !== null) {
    yield* asked(read.query.products.findFirst({ where: { id: input.productId }, columns: { id: true } }));
  }
  yield* Effect.forEach([assigneeId, ...Array.map(input.tasks, Struct.get("assigneeId"))], worker, { discard: true });
  return { ...input, byLoad, assigneeId };
});

export const add = Effect.fn("TaskLists.add")(function* (input: TaskListInput) {
  const writer = yield* Writer;
  const { id } = yield* known(
    first(
      writer
        .insert(taskLists)
        .values(yield* checked(input))
        .returning({ id: taskLists.id }),
    ),
  );
  yield* audit({ _tag: "RecordSaved", record: "taskList", name: input.name });
  return id;
});

export const edit = Effect.fn("TaskLists.edit")(function* (id: TaskListId, input: TaskListInput) {
  const writer = yield* Writer;
  const values = yield* checked(input);
  yield* asked(first(writer.update(taskLists).set(values).where(eq(taskLists.id, id)).returning({ id: taskLists.id })));
  yield* audit({ _tag: "RecordSaved", record: "taskList", name: input.name });
});

export const remove = Effect.fn("TaskLists.remove")(function* (id: TaskListId) {
  const writer = yield* Writer;
  const { name } = yield* asked(first(writer.delete(taskLists).where(eq(taskLists.id, id)).returning()));
  yield* audit({ _tag: "RecordDeleted", record: "taskList", name });
});
