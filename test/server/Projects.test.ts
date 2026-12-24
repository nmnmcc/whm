import { NodeHttpServer } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, DateTime, Effect, Layer, Redacted, Schema, String, Struct } from "effect";
import { HttpEffect } from "effect/http";
import { TestClock } from "effect/testing";

import * as Amount from "#domain/Amount";
import { customerCookie } from "#domain/api/Access";
import { CalendarDate } from "#domain/CalendarDate";
import type { CustomerId, ProjectId, ProjectTaskId, TimeEntryId, UserId } from "#domain/Ids";
import { Page } from "#domain/Page";
import type { Permission } from "#domain/Permission";
import { OwnProjectEntry, OwnProjectView, type ProjectInput } from "#domain/Projects";
import type { Cell, ReportName } from "#domain/Reports";
import { Email } from "#domain/Text";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Filing from "#server/Filing";
import { Backend } from "#server/http/Backend";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import * as Projects from "#server/Projects";
import * as ProjectTime from "#server/ProjectTime";
import * as Reports from "#server/Reports";
import * as Sessions from "#server/Sessions";

import * as Desk from "../support/desk.ts";
import * as Post from "../support/mail.ts";
import { proven } from "../support/proof.ts";
import * as World from "../support/world.ts";

/** A member of staff with a role of their own. */
const addMember = Effect.fnUntraced(function* (name: string, permissions: ReadonlyArray<Permission> = ["all"]) {
  const id = yield* Desk.addAdmin(name);
  yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const { roleId } = yield* known(writer.query.admins.findFirst({ where: { id } }));
      yield* writer.update(tables.roles).set({ permissions }).where(eq(tables.roles.id, roleId));
    }),
  );
  return { id, permissions };
});

/** Does something as a member of staff, in one transaction. */
const rowsOf = (name: ReportName) => Effect.map(inquiry(Reports.view(name, {})), ({ rows }) => rows);
const text = (value: string): Cell => ({ _tag: "Text", value });
const decimal = (value: number): Cell => ({ _tag: "Decimal", value });
const count = (value: number): Cell => ({ _tag: "Count", value });

const by = <A, E, R>(member: Projects.Member, act: (member: Projects.Member) => Effect.Effect<A, E, R>) =>
  operation(act(member)).pipe(Desk.asAdmin(member.id));

const seen = <A, E, R>(member: Projects.Member, look: (member: Projects.Member) => Effect.Effect<A, E, R>) =>
  inquiry(look(member)).pipe(Desk.asAdmin(member.id));

const begin = (member: Projects.Member, values: Partial<ProjectInput> = {}) =>
  by(member, (who) =>
    Projects.create(
      {
        title: "Website relaunch",
        customerId: null,
        assigneeId: null,
        status: "open",
        dueOn: null,
        ticketId: null,
        taskListId: null,
        ...values,
      },
      who,
    ),
  );

const addTask = (member: Projects.Member, id: ProjectId, title: string) =>
  by(member, (who) => Projects.addTask(id, { title, assigneeId: null, dueOn: null }, who));

/** Time that ended some minutes before now, after it began some minutes before that. */
const enter = (
  member: Projects.Member,
  id: ProjectId,
  {
    ago = 0,
    minutes,
    taskId = null,
  }: { readonly minutes: number; readonly ago?: number; readonly taskId?: ProjectTaskId | null },
) =>
  Effect.gen(function* () {
    const now = yield* DateTime.now;
    const endedAt = DateTime.subtract(now, { minutes: ago });
    return yield* by(member, (who) =>
      ProjectTime.enter(
        id,
        { adminId: member.id, taskId, startedAt: DateTime.subtract(endedAt, { minutes }), endedAt },
        who,
      ),
    );
  });

const bill = (member: Projects.Member, id: ProjectId, entries: ReadonlyArray<TimeEntryId>, rate: number) =>
  by(member, (who) =>
    ProjectTime.bill(id, { entries, rate: Amount.Price.make(rate), taxable: false, invoicing: "now" }, who),
  );

const switchOn = World.setRules({ projects: true, projectsShown: ["tasks"] });

layer(World.layer, { buildPerTest: true })("Projects", (test) => {
  test.effect("are not there until the operator keeps them", () =>
    Effect.gen(function* () {
      const ada = yield* addMember("Ada");
      assert.strictEqual(yield* Desk.answerOf(begin(ada)), "projects_disabled");
      yield* switchOn;
      assert.strictEqual(yield* Desk.answerOf(begin(ada)), "done");
    }),
  );

  test.effect("are seen by whoever works on them, and all of them only by those who may", () =>
    Effect.gen(function* () {
      yield* switchOn;
      const lead = yield* addMember("Lead");
      const grace = yield* addMember("Grace", ["projects"]);
      const alan = yield* addMember("Alan", ["projects"]);
      const theirs = yield* begin(lead, { assigneeId: grace.id });
      const other = yield* begin(lead, { title: "Mail migration" });
      const titlesFor = (member: Projects.Member) =>
        Effect.map(
          seen(member, (who) => Projects.list({}, who)),
          ({ entries }) => Array.map(entries, Struct.get("title")),
        );
      assert.deepStrictEqual(yield* titlesFor(grace), ["Website relaunch"]);
      assert.deepStrictEqual(yield* titlesFor(alan), []);
      assert.deepStrictEqual(yield* titlesFor(lead), ["Mail migration", "Website relaunch"]);
      assert.strictEqual(yield* Desk.answerOf(seen(alan, (who) => Projects.view(theirs, who))), "NotFound");

      // A task of one's own is enough to see the project.
      const task = yield* addTask(lead, other, "Move the mailboxes");
      yield* by(lead, (who) =>
        Projects.editTask(other, task, { title: "Move the mailboxes", assigneeId: alan.id, dueOn: null }, who),
      );
      assert.deepStrictEqual(yield* titlesFor(alan), ["Mail migration"]);
      assert.strictEqual(yield* Desk.answerOf(seen(alan, (who) => Projects.view(other, who))), "done");
      assert.strictEqual(yield* Desk.answerOf(seen(alan, (who) => Projects.view(theirs, who))), "NotFound");
    }),
  );

  test.effect("run one timer for each person, even if two are started at once", () =>
    Effect.gen(function* () {
      yield* switchOn;
      const ada = yield* addMember("Ada");
      const one = yield* begin(ada);
      const other = yield* begin(ada, { title: "Mail migration" });
      const results = yield* Effect.all(
        [
          Desk.answerOf(by(ada, (who) => ProjectTime.start(one, { taskId: null }, who))),
          Desk.answerOf(by(ada, (who) => ProjectTime.start(other, { taskId: null }, who))),
        ],
        { concurrency: 2 },
      );
      assert.sameMembers(results, ["done", "time_entries_one_running"]);
      const running = results[0] === "done" ? one : other;
      yield* TestClock.adjust("95 minutes");
      yield* by(ada, (who) => ProjectTime.stop(running, who));
      const { time } = yield* seen(ada, (who) => Projects.view(running, who));
      assert.strictEqual(Projects.minutesOf(time), 95);
      assert.strictEqual(yield* Desk.answerOf(by(ada, (who) => ProjectTime.stop(running, who))), "NotFound");
    }),
  );

  test.effect("bill time to the cent, one item for each task, and keep it as it was billed", () =>
    Effect.gen(function* () {
      yield* switchOn;
      const ada = yield* addMember("Ada");
      const { id: customerId } = yield* World.addCustomer();
      const id = yield* begin(ada, { customerId });
      const design = yield* addTask(ada, id, "Design");
      const first = yield* enter(ada, id, { minutes: 60, ago: 120, taskId: design });
      const second = yield* enter(ada, id, { minutes: 30, ago: 30, taskId: design });
      const loose = yield* enter(ada, id, { minutes: 20, ago: 300 });
      assert.strictEqual(yield* Desk.answerOf(enter(ada, id, { minutes: 20, ago: -5 })), "time_in_future");

      yield* bill(ada, id, [first, second, loose], 9999);
      const [invoice] = yield* World.unpaid(customerId);
      assert.sameDeepMembers(Array.map(invoice?.items ?? [], Struct.pick(["description", "amount"])), [
        // 1.5 hours, and 20 minutes are 0.34 hours rounded up.
        { description: "Website relaunch: Design (1.5 h at US$99.99)", amount: 14999 },
        { description: "Website relaunch (0.34 h at US$99.99)", amount: 3400 },
      ]);
      const { invoices } = yield* seen(ada, (who) => Projects.view(id, who));
      assert.deepStrictEqual(Array.map(invoices ?? [], Struct.get("isLinked")), [false]);

      const now = yield* DateTime.now;
      const changed = { adminId: ada.id, taskId: null, startedAt: DateTime.subtract(now, { hours: 2 }), endedAt: now };
      assert.strictEqual(
        yield* Desk.answerOf(by(ada, (who) => ProjectTime.edit(id, first, changed, who))),
        "time_entries_billed",
      );
      assert.strictEqual(
        yield* Desk.answerOf(by(ada, (who) => ProjectTime.remove(id, first, who))),
        "time_entries_billed",
      );
      assert.strictEqual(yield* Desk.answerOf(bill(ada, id, [first], 100)), "time_entries_billed");
      // Nothing of it goes away with the project either.
      assert.strictEqual(yield* Desk.answerOf(by(ada, (who) => Projects.remove(id, who))), "time_entries_billed");
    }),
  );

  test.effect("are billed only to their own customer", () =>
    Effect.gen(function* () {
      yield* switchOn;
      const ada = yield* addMember("Ada");
      const { id: lena } = yield* World.addCustomer("Lena");
      const { id: sam } = yield* World.addCustomer("Sam");
      const department = yield* Desk.addDepartment("Help");
      const { id: ticket } = yield* Desk.open(sam, department);
      const id = yield* begin(ada, { customerId: lena });
      assert.strictEqual(
        yield* Desk.answerOf(by(ada, (who) => Projects.linkTicket(id, ticket, who))),
        "project_other_customer",
      );
      const ofLena = yield* Desk.open(lena, department);
      yield* by(ada, (who) => Projects.linkTicket(id, ofLena.id, who));
      const moved = {
        title: "Website relaunch",
        customerId: sam,
        assigneeId: null,
        status: "open" as const,
        dueOn: null,
      };
      assert.strictEqual(
        yield* Desk.answerOf(by(ada, (who) => Projects.edit(id, moved, who))),
        "project_customer_linked",
      );
      const loose = yield* begin(ada, { title: "Ideas" });
      // A ticket that takes in another one is of its projects too, and one that goes to somebody else of none of them.
      const older = yield* Desk.open(lena, department);
      const projectsOf = (ticketId: typeof ticket) =>
        by(ada, (who) => Projects.list({ ticketId }, who)).pipe(
          Effect.map(({ entries }) => Array.map(entries, ({ title }) => title)),
        );
      const merged = yield* operation(Filing.merge({ tickets: [older.id, ofLena.id] })).pipe(Desk.asAdmin(ada.id));
      assert.deepStrictEqual(yield* projectsOf(merged), ["Website relaunch"]);
      yield* operation(Filing.move(merged, { customerId: sam, contactId: null })).pipe(Desk.asAdmin(ada.id));
      assert.deepStrictEqual(yield* projectsOf(merged), []);
      const entry = yield* enter(ada, loose, { minutes: 10 });
      assert.strictEqual(yield* Desk.answerOf(bill(ada, loose, [entry], 100)), "project_without_customer");
    }),
  );

  test.effect("show their customer what the operator chooses, and to others nothing", () =>
    Effect.gen(function* () {
      yield* switchOn;
      const ada = yield* addMember("Ada");
      const { id: lena } = yield* World.addCustomer("Lena");
      const { id: sam } = yield* World.addCustomer("Sam");
      const id = yield* begin(ada, { customerId: lena });
      yield* addTask(ada, id, "Design");
      yield* enter(ada, id, { minutes: 10 });
      yield* by(ada, (who) => Projects.post(id, { message: "Only for us.", toCustomer: false }, who));
      yield* by(ada, (who) => Projects.post(id, { message: "The design is ready.", toCustomer: true }, who));
      const ownView = (customerId: CustomerId) => inquiry(ofAccount(customerId)(Projects.ownView(id)));

      const shown = yield* ownView(lena);
      assert.deepStrictEqual(Array.map(shown.tasks ?? [], Struct.get("title")), ["Design"]);
      assert.isNull(shown.time);
      assert.isNull(shown.messages);
      assert.strictEqual(yield* Desk.answerOf(ownView(sam)), "NotFound");

      yield* World.setRules({ projects: true, projectsShown: ["messages", "time"] });
      const more = yield* ownView(lena);
      assert.isNull(more.tasks);
      assert.lengthOf(more.time ?? [], 1);
      assert.deepStrictEqual(Array.map(more.messages ?? [], Struct.get("message")), ["The design is ready."]);

      yield* World.setRules({ projects: true, projectsShown: null });
      assert.strictEqual(yield* Desk.answerOf(ownView(lena)), "NotFound");
    }),
  );

  test.effect("tell those who watch them, and whoever is named", () =>
    Effect.gen(function* () {
      yield* switchOn;
      const ada = yield* addMember("Ada");
      const grace = yield* addMember("Grace");
      const alan = yield* addMember("Alan");
      const id = yield* begin(ada, { assigneeId: grace.id });
      const told = yield* Desk.telling(
        by(ada, (who) => Projects.post(id, { message: "@Alan, can you look at it?", toCustomer: false }, who)),
      );
      assert.sameMembers(told, ["StaffProjectMention to Person", "StaffProjectNews to Person"]);
      const { watchers } = yield* seen(ada, (who) => Projects.view(id, who));
      assert.sameMembers(Array.map(watchers, Struct.get("id")), [ada.id, grace.id, alan.id]);
      // Who acts is not told about it.
      assert.deepStrictEqual(yield* Desk.telling(by(alan, (who) => Projects.watch(id, false, who))), []);
    }),
  );

  test.effect("begin with tasks that another project kept, each due some days later", () =>
    Effect.gen(function* () {
      yield* switchOn;
      const ada = yield* addMember("Ada");
      const model = yield* begin(ada, { dueOn: null });
      const first = yield* addTask(ada, model, "Plan");
      yield* addTask(ada, model, "Build");
      const later = DateTime.formatIsoDate(DateTime.add(yield* DateTime.now, { days: 3 }));
      yield* by(ada, (who) =>
        Projects.editTask(model, first, { title: "Plan", assigneeId: null, dueOn: CalendarDate.make(later) }, who),
      );
      const listId = yield* by(ada, (who) => Projects.keepList(model, { name: "Websites" }, who));
      const id = yield* begin(ada, { title: "Another website", taskListId: listId });
      const { tasks } = yield* seen(ada, (who) => Projects.view(id, who));
      assert.deepStrictEqual(
        Array.map(tasks, ({ dueOn, title }) => [title, dueOn]),
        [
          ["Plan", later],
          ["Build", null],
        ],
      );
    }),
  );

  test.effect("count in the reports the time that was worked, and what was paid for it", () =>
    Effect.gen(function* () {
      yield* switchOn;
      const ada = yield* addMember("Ada");
      const { id: customerId } = yield* World.addCustomer();
      const id = yield* begin(ada, { customerId });
      const billed = yield* enter(ada, id, { minutes: 90 });
      yield* enter(ada, id, { minutes: 30, ago: 120 });
      yield* bill(ada, id, [billed], 10000);
      const [invoice] = yield* World.unpaid(customerId);
      yield* World.pay(yield* known(Effect.succeed(invoice)), "R-1");
      assert.deepStrictEqual(yield* rowsOf("project_time"), [
        [text("Ada"), text("Website relaunch"), decimal(2), decimal(1.5)],
      ]);
      assert.deepStrictEqual(yield* rowsOf("project_money"), [
        [
          text("Website relaunch"),
          text("Ada Lovelace"),
          text("USD"),
          count(1),
          { _tag: "Money", value: World.dollars(15000) },
        ],
      ]);
      const [project] = yield* rowsOf("projects");
      assert.deepStrictEqual(Array.drop(project ?? [], 6), [
        { _tag: "Count", value: 0 },
        { _tag: "Count", value: 0 },
        decimal(2),
      ]);
    }),
  );
});

/** Asks the API as a browser does in which a person is signed in to one of their accounts. */
const ask = Effect.fnUntraced(function* (path: string, userId: UserId, customerId: CustomerId) {
  const { answer } = yield* Backend;
  const handle = HttpEffect.toWebHandler(answer);
  const context = yield* Effect.context();
  const token = yield* operation(Sessions.beginByLink(userId, customerId));
  const cookie = `${customerCookie.key}=${Redacted.value(token)}`;
  const response = yield* proven((proof) =>
    Effect.promise(() =>
      handle(new Request(new URL(path, "https://my.example.com"), { headers: { ...proof, cookie } }), context),
    ),
  );
  return { status: response.status, body: yield* Effect.promise(() => response.json()) };
});

const listed = (userId: UserId, customerId: CustomerId) =>
  Effect.flatMap(ask("/api/projects", userId, customerId), ({ body }) =>
    Effect.map(Schema.decodeUnknownEffect(Schema.toCodecJson(Page(OwnProjectEntry)))(body), ({ entries }) =>
      Array.map(entries, Struct.get("title")),
    ),
  );

const services = Backend.layer.pipe(Layer.provide(NodeHttpServer.layerHttpServices), Layer.provideMerge(World.layer));

layer(services, { buildPerTest: true })("Projects of customers", (test) => {
  test.effect("are seen by contacts who may, only in the account that they are in, with the parts that are shown", () =>
    Effect.gen(function* () {
      yield* switchOn;
      const ada = yield* addMember("Ada");
      const { id: lena } = yield* World.addCustomer("Lena");
      const { id: sam } = yield* World.addCustomer("Sam");
      const shop = yield* begin(ada, { customerId: lena, title: "Shop" });
      const blog = yield* begin(ada, { customerId: sam, title: "Blog" });
      yield* addTask(ada, shop, "Design");
      yield* by(ada, (who) => Projects.post(shop, { message: "Ready.", toCustomer: true }, who));
      // Jo works in both accounts and may see projects there. Max is in Lena's account, but may not.
      const email = Email.make("jo@example.org");
      const { userId: jo } = yield* Desk.addMember(lena, { name: "Jo", email, permissions: ["projects"] });
      yield* Desk.addContact(sam, { name: "Jo", email, permissions: ["projects"], userId: jo });
      const { userId: max } = yield* Desk.addMember(lena, {
        name: "Max",
        email: Email.make("max@example.org"),
        permissions: ["services", "support"],
      });

      assert.deepStrictEqual(yield* listed(jo, lena), ["Shop"]);
      assert.deepStrictEqual(yield* listed(jo, sam), ["Blog"]);
      const { body, status } = yield* ask(`/api/projects/${shop}`, jo, lena);
      assert.strictEqual(status, 200);
      const view = yield* Schema.decodeUnknownEffect(Schema.toCodecJson(OwnProjectView))(body);
      assert.deepStrictEqual(Array.map(view.tasks ?? [], Struct.get("title")), ["Design"]);
      assert.isNull(view.messages);
      assert.isNull(view.time);
      assert.isNull(view.files);
      // The project of the other account is not there, wherever Jo is.
      assert.strictEqual((yield* ask(`/api/projects/${blog}`, jo, lena)).status, 404);
      assert.strictEqual((yield* ask(`/api/projects/${shop}`, jo, sam)).status, 404);
      // Who may not see projects is refused, as with any part of an account that the owner keeps from them.
      assert.strictEqual((yield* ask("/api/projects", max, lena)).status, 403);
      assert.strictEqual((yield* ask(`/api/projects/${shop}`, max, lena)).status, 403);
    }),
  );
});

/** The letters to a member of staff, whose address begins with their name. */
const lettersTo = (name: string) =>
  Effect.map(
    Post.letters,
    Array.filter(({ recipient }) => String.startsWith(`${name}@`)(recipient)),
  );

layer(Post.layer, { buildPerTest: true })("Mails about projects", (test) => {
  test.effect("tell what happened and quote who named the reader, each in the language of the reader", () =>
    Effect.gen(function* () {
      yield* switchOn;
      const ada = yield* addMember("Ada");
      const grace = yield* addMember("Grace");
      yield* addMember("Alan");
      yield* operation(
        Writer.use((writer) =>
          writer.update(tables.admins).set({ language: "de" }).where(eq(tables.admins.id, grace.id)),
        ),
      );
      const id = yield* begin(ada, { title: "Shop relaunch", assigneeId: grace.id });
      yield* World.work;
      yield* Post.clear;
      yield* by(ada, (who) =>
        Projects.post(id, { message: "@Grace, @Alan: could you check the <b>copy</b>?", toCustomer: false }, who),
      );
      const task = yield* addTask(ada, id, "Proofread the copy");
      yield* by(ada, (who) => Projects.tick(id, task, true, who));
      yield* World.work;

      const [named, added, done] = yield* lettersTo("grace");
      assert.strictEqual(named?.subject, "Ada nennt Sie: Shop relaunch");
      assert.include(named?.text, "@Grace, @Alan: could you check the <b>copy</b>?");
      assert.include(named?.html, "could you check the &lt;b&gt;copy&lt;/b&gt;?");
      assert.include(added?.text, "Aufgabe „Proofread the copy“ zum Projekt „Shop relaunch“ hinzugefügt");
      assert.include(done?.text, "als erledigt markiert");
      assert.deepStrictEqual(Array.map(yield* lettersTo("alan"), Struct.get("subject")), [
        "Ada names you: Shop relaunch",
        "News: Shop relaunch",
        "News: Shop relaunch",
      ]);
    }),
  );
});
