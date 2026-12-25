import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect } from "effect";

import * as Amount from "#domain/Amount";
import { type AdminId, type CustomerId, ProductId } from "#domain/Ids";
import type { Permission } from "#domain/Permission";
import type { ProjectInput, TaskListInput } from "#domain/Projects";
import { noTargets } from "#domain/ReplyTimes";
import { CurrencyCode } from "#domain/Text";
import { always } from "#domain/WorkTime";
import * as Acceptance from "#server/Acceptance";
import * as Currencies from "#server/Currencies";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { inquiry, operation } from "#server/Operation";
import * as Projects from "#server/Projects";
import * as ReplyTimes from "#server/ReplyTimes";
import * as TaskLists from "#server/TaskLists";
import * as Withdrawals from "#server/Withdrawals";

import * as Desk from "../support/desk.ts";
import { blank } from "../support/projects.ts";
import * as World from "../support/world.ts";

const on = <A, E, R>(adminId: AdminId, act: Effect.Effect<A, E, R>) => operation(act).pipe(Desk.asAdmin(adminId));

const move: TaskListInput = {
  name: "Move a website",
  productId: null,
  way: "Fixed",
  responsible: "fewest",
  tasks: [
    { title: "Copy the files", days: 0, assigneeId: null },
    { title: "Switch the domain", days: 3, assigneeId: null },
    { title: "Tidy up", days: null, assigneeId: null },
  ],
};

const only = Effect.map(inquiry(TaskLists.list), ([list]) => list);

const begin = (adminId: AdminId, values: Partial<ProjectInput>, permissions: ReadonlyArray<Permission> = ["all"]) =>
  on(adminId, Projects.create({ ...blank, ...values }, { id: adminId, permissions }));

/** Something that costs 49 dollars once. */
const migration = World.addProduct({
  prices: { onetime: 4900 },
  setup: "accept",
  values: { payType: "onetime", module: null, moduleSettings: {}, kind: "other" },
});

const orderOf = (customerId: CustomerId, productId: ProductId) =>
  World.order(customerId, { products: [{ ...World.cartProduct(productId), cycle: "onetime" }] });

const projectsOf = (customerId: CustomerId) =>
  Database.use(({ read }) =>
    read.query.projects.findMany({
      where: { customerId },
      orderBy: { id: "asc" },
      with: { tasks: { orderBy: { position: "asc" } } },
    }),
  );

const pricesFor = (id: CustomerId) => Effect.map(inquiry(Projects.payer(id)), ({ prices }) => prices);

const disable = (id: AdminId) =>
  operation(
    Writer.use((writer) => writer.update(tables.admins).set({ disabled: true }).where(eq(tables.admins.id, id))),
  );

const switchOn = World.setRules({ projects: true, projectRate: Amount.Price.make(9000) });

layer(World.layer, { buildPerTest: true })("Task lists", (test) => {
  test.effect("begin a project for each customer who orders their product, which is paid with the order", () =>
    Effect.gen(function* () {
      yield* switchOn;
      const ada = yield* Desk.addAdmin("Ada");
      const grace = yield* Desk.addAdmin("Grace");
      // The day of the order is a Wednesday, and nobody works at weekends.
      yield* operation(
        ReplyTimes.save({
          week: { ...always, saturday: null, sunday: null },
          restDays: [],
          targets: noTargets,
          showsTargets: false,
          showsHours: false,
          departments: [],
          reminders: [],
        }),
      );
      const productId = yield* migration;
      const [first, ...others] = move.tasks;
      assert(first !== undefined);
      const tasks = [{ ...first, assigneeId: ada }, ...others];
      const taskListId = yield* on(ada, TaskLists.add({ ...move, productId, tasks }));
      yield* begin(ada, { assigneeId: ada });
      World.isWith(yield* only, { projects: 0, nextId: grace, responsible: "fewest" });

      const { id: lena } = yield* World.addCustomer("Lena");
      const { order } = yield* orderOf(lena, productId);
      assert.deepStrictEqual(yield* projectsOf(lena), []);
      yield* World.onAccount(lena, Acceptance.accept(order.id));
      const [project, ...more] = yield* projectsOf(lena);
      assert.deepStrictEqual(more, []);
      World.isWith(project, {
        title: "Move a website",
        assigneeId: grace,
        taskListId,
        terms: { _tag: "Ordered" },
        startsOn: "2025-01-15",
        dueOn: "2025-01-20",
      });
      assert.deepStrictEqual(
        Array.map(project?.tasks ?? [], ({ assigneeId, dueOn, title }) => [title, dueOn, assigneeId]),
        [
          ["Copy the files", "2025-01-15", ada],
          ["Switch the domain", "2025-01-20", grace],
          ["Tidy up", null, grace],
        ],
      );
      World.isWith(yield* only, { projects: 1, nextId: ada });
      // It is paid with the order, and with nothing else once it is done.
      const { read } = yield* Database;
      assert.lengthOf(yield* read.query.billables.findMany(), 0);

      yield* World.onAccount(lena, Withdrawals.withdraw(order.id, { as: "cancelled", endsRunning: false }));
      yield* World.onAccount(lena, Withdrawals.reopen(order.id));
      yield* World.onAccount(lena, Acceptance.accept(order.id));
      assert.lengthOf(yield* projectsOf(lena), 1);
    }),
  );

  test.effect("begin nothing for other products, or while there are no projects", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const [productId, another] = [yield* migration, yield* migration];
      yield* on(ada, TaskLists.add({ ...move, productId }));
      const { id: lena } = yield* World.addCustomer("Lena");
      const accepted = Effect.fnUntraced(function* (id: ProductId) {
        const { order } = yield* orderOf(lena, id);
        yield* World.onAccount(lena, Acceptance.accept(order.id));
        return (yield* projectsOf(lena)).length;
      });
      assert.strictEqual(yield* accepted(productId), 0);
      yield* switchOn;
      assert.strictEqual(yield* accepted(another), 0);
      assert.strictEqual(yield* accepted(productId), 1);
    }),
  );

  test.effect("say what a project costs as long as nobody else does", () =>
    Effect.gen(function* () {
      yield* switchOn;
      const ada = yield* Desk.addAdmin("Ada");
      const { id: lena } = yield* World.addCustomer("Lena");
      const euro = CurrencyCode.make("EUR");
      yield* operation(Currencies.add({ code: euro, decimals: 2, rate: 0.5 }));
      const { id: sam } = yield* World.addCustomer("Sam", { currency: euro });
      const productId = yield* migration;
      const taskListId = yield* on(ada, TaskLists.add({ ...move, productId }));
      assert.deepStrictEqual(yield* pricesFor(lena), [{ taskListId, price: Amount.Price.make(4900) }]);
      assert.deepStrictEqual(yield* pricesFor(sam), []);

      // Whoever may not bill projects says nothing of what they cost.
      const may = ["projects", "projects.create"] as const;
      yield* begin(ada, { customerId: lena, taskListId }, may);
      const [fixed] = yield* projectsOf(lena);
      assert.deepStrictEqual(fixed?.terms, {
        _tag: "Fixed",
        amount: Amount.Price.make(4900),
        invoicing: "done",
      });
      // The product has no price in the currency of this customer.
      assert.strictEqual(
        yield* Desk.answerOf(begin(ada, { customerId: sam, taskListId }, may)),
        "project_without_price",
      );
      yield* on(ada, TaskLists.edit(taskListId, { ...move, productId, way: "Free" }));
      yield* begin(ada, { customerId: sam, taskListId }, may);
      const [free] = yield* projectsOf(sam);
      assert.deepStrictEqual(free?.terms, { _tag: "Free" });
      World.isWith(yield* only, { projects: 2 });
    }),
  );

  test.effect("name nobody who does not work on projects, and no product that is not there", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const grace = yield* Desk.addAdmin("Grace");
      const tasks = Array.map(move.tasks, (task) => ({ ...task, assigneeId: grace }));
      yield* on(ada, TaskLists.add({ ...move, responsible: grace, tasks }));
      World.isWith(yield* only, { responsible: grace, nextId: grace, tasks });
      yield* disable(grace);
      World.isWith(yield* only, { responsible: null, nextId: null, tasks: move.tasks });
      const add = (values: Partial<TaskListInput>) => Desk.answerOf(on(ada, TaskLists.add({ ...move, ...values })));
      assert.strictEqual(yield* add({ responsible: grace }), "NotFound");
      assert.strictEqual(yield* add({ tasks }), "NotFound");
      const nowhere = ProductId.make("0194a3f0-0000-7000-8000-000000000000");
      assert.strictEqual(yield* add({ productId: nowhere }), "NotFound");
    }),
  );
});
