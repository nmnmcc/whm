import { NodeHttpServer } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, DateTime, Effect, Layer, Option, Redacted, Schema, Stream, String, Struct } from "effect";
import { HttpEffect } from "effect/http";
import { TestClock } from "effect/testing";

import * as Amount from "#domain/Amount";
import { customerCookie } from "#domain/api/Access";
import { addDays, CalendarDate } from "#domain/CalendarDate";
import {
  type CustomerId,
  OwnProjectStatusId,
  type ProjectId,
  type ProjectTaskId,
  type TimeEntryId,
  type UserId,
} from "#domain/Ids";
import type { Related } from "#domain/Matter";
import { Page } from "#domain/Page";
import type { Permission } from "#domain/Permission";
import {
  OwnProjectEntry,
  type OwnProjectFilter,
  OwnProjectView,
  limitOf,
  minutesIn,
  type ProjectCosts,
  type ProjectEdit,
  type ProjectFilter,
  type ProjectInput,
  type ProjectTaskFilter,
  type ProjectView,
  type TaskAnswerInput,
} from "#domain/Projects";
import { noTargets } from "#domain/ReplyTimes";
import type { Cell, ReportName } from "#domain/Reports";
import { CurrencyCode, Email } from "#domain/Text";
import type { PriceInvoicing, ProjectPart } from "#domain/Vocabulary";
import { always } from "#domain/WorkTime";
import * as Attachments from "#server/Attachments";
import * as Currencies from "#server/Currencies";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Filing from "#server/Filing";
import { Backend } from "#server/http/Backend";
import * as Mails from "#server/Mails";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import * as ProjectList from "#server/ProjectList";
import * as Projects from "#server/Projects";
import * as ProjectStatuses from "#server/ProjectStatuses";
import * as ProjectTime from "#server/ProjectTime";
import * as ReplyTimes from "#server/ReplyTimes";
import * as Reports from "#server/Reports";
import * as Sessions from "#server/Sessions";

import * as Desk from "../support/desk.ts";
import * as Post from "../support/mail.ts";
import { blank } from "../support/projects.ts";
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

const rowsOf = (name: ReportName) => Effect.map(inquiry(Reports.view(name, {})), ({ rows }) => rows);
const text = (value: string): Cell => ({ _tag: "Text", value });
const record = (name: string, about: Related): Cell => ({ _tag: "Record", value: { name, about } });
const decimal = (value: number): Cell => ({ _tag: "Decimal", value });
const count = (value: number): Cell => ({ _tag: "Count", value });

/** Does something as a member of staff, in one transaction. */
const by = <A, E, R>(member: Projects.Member, act: (member: Projects.Member) => Effect.Effect<A, E, R>) =>
  operation(act(member)).pipe(Desk.asAdmin(member.id));

const seen = <A, E, R>(member: Projects.Member, look: (member: Projects.Member) => Effect.Effect<A, E, R>) =>
  inquiry(look(member)).pipe(Desk.asAdmin(member.id));

const begin = (member: Projects.Member, values: Partial<ProjectInput> = {}) =>
  by(member, (who) => Projects.create({ ...blank, ...values }, who));

const fixed = (amount: number, invoicing: PriceInvoicing): ProjectCosts => ({
  terms: { _tag: "Fixed", amount: Amount.Price.make(amount), invoicing },
  hours: null,
});

const hourly = (rate: number | null): ProjectCosts["terms"] => ({
  _tag: "Hours",
  rate: rate === null ? null : Amount.Price.make(rate),
});

const addTask = (member: Projects.Member, id: ProjectId, title: string) =>
  by(member, (who) => Projects.addTask(id, { title, assigneeId: null, dueOn: null, checklist: [] }, who));

/** Time that ended some minutes before now, after it began some minutes before that. */
const enter = (
  member: Projects.Member,
  id: ProjectId,
  {
    ago = 0,
    isCharged = true,
    minutes,
    taskId = null,
  }: {
    readonly minutes: number;
    readonly ago?: number;
    readonly taskId?: ProjectTaskId | null;
    readonly isCharged?: boolean;
  },
) =>
  Effect.gen(function* () {
    const now = yield* DateTime.now;
    const endedAt = DateTime.subtract(now, { minutes: ago });
    const span = { _tag: "Clock", startedAt: DateTime.subtract(endedAt, { minutes }), endedAt } as const;
    return yield* by(member, (who) =>
      ProjectTime.enter(id, { adminId: member.id, taskId, span, note: "", isCharged }, who),
    );
  });

/** How long each entry of time is, and nothing for a timer that runs. */
const lengthsOf = (time: ProjectView["time"]) =>
  Effect.map(DateTime.now, (now) =>
    Array.map(time, ({ span }) => (span._tag === "Running" ? null : minutesIn(span, now))),
  );

const bill = (member: Projects.Member, id: ProjectId, entries: ReadonlyArray<TimeEntryId>, rate: number) =>
  by(member, (who) =>
    ProjectTime.bill(id, { entries, rate: Amount.Price.make(rate), taxable: false, invoicing: "now" }, who),
  );

const start = (member: Projects.Member, id: ProjectId, on: ProjectTaskId | null) =>
  by(member, (who) => ProjectTime.start(id, { taskId: on }, who));

const post = (
  member: Projects.Member,
  id: ProjectId,
  message: string,
  toCustomer: boolean,
  files: ReadonlyArray<string> = [],
) =>
  Attachments.withFiles(
    Array.map(files, (name) => ({ name, content: Stream.make(new TextEncoder().encode("9.99")) })),
    (kept) => by(member, (who) => Projects.post(id, { message, toCustomer }, kept, who)),
    "attachments",
  );

const show = (member: Projects.Member, id: ProjectId, part: ProjectPart, shows: boolean) =>
  by(member, (who) => Projects.show(id, part, shows, who));

const projectsFor = (member: Projects.Member, filter: ProjectFilter) => seen(member, () => ProjectList.list(filter));

const counted = (member: Projects.Member) => seen(member, () => ProjectList.counts);

const switchOn = World.setRules({ projects: true, projectsShown: ["tasks"] });

/** A project as somebody in the account sees it who may see tickets as well. */
const ownView = (customerId: CustomerId, id: ProjectId) =>
  inquiry(ofAccount(customerId)(Projects.ownView(id, World.contactOf(customerId, ["projects", "support"]))));

layer(World.layer, { buildPerTest: true })("Projects", (test) => {
  test.effect("are not there until the operator keeps them", () =>
    Effect.gen(function* () {
      const ada = yield* addMember("Ada");
      assert.strictEqual(yield* Desk.answerOf(begin(ada)), "projects_disabled");
      yield* switchOn;
      assert.strictEqual(yield* Desk.answerOf(begin(ada)), "done");
    }),
  );
  test.effect("are listed by how they stand, who works on them, when they are due and what is not billed yet", () =>
    Effect.gen(function* () {
      yield* switchOn;
      const ada = yield* addMember("Ada");
      const grace = yield* addMember("Grace", ["projects", "projects.change"]);
      const { id: lena } = yield* World.addCustomer("Lena Schmidt");
      const today = CalendarDate.make("2025-01-15");

      const shop = yield* begin(ada, {
        title: "Shop",
        customerId: lena,
        assigneeId: grace.id,
        dueOn: addDays(today, 3),
      });
      const move = yield* begin(ada, {
        title: "Move",
        customerId: lena,
        startsOn: addDays(today, -13),
        dueOn: addDays(today, -1),
      });
      const ideas = yield* begin(ada, { title: "Ideas" });
      const old = yield* begin(ada, { title: "Old", status: "done" });
      yield* by(ada, (who) => Projects.setCosts(shop, { terms: hourly(6000), hours: null }, who));
      yield* by(ada, (who) => Projects.setCosts(move, fixed(40_000, "done"), who));

      const task = yield* addTask(ada, shop, "Write the texts");
      const asked = yield* by(ada, (who) =>
        Projects.addTask(
          shop,
          { title: "Send the pictures", assigneeId: "customer", dueOn: addDays(today, -2), checklist: [] },
          who,
        ),
      );
      yield* enter(ada, shop, { minutes: 30, taskId: task });
      yield* enter(ada, shop, { minutes: 15, isCharged: false });
      yield* start(grace, shop, task);

      const titled = (filter: ProjectFilter, member = ada) =>
        Effect.map(projectsFor(member, filter), ({ entries }) => Array.map(entries, Struct.get("title")));
      const byDay = { order: { by: "dueOn", isDescending: false } } as const;

      assert.deepStrictEqual(yield* titled({}), ["Old", "Ideas", "Move", "Shop"]);
      // What is due on no day comes last.
      assert.deepStrictEqual(yield* titled({ state: "unfinished", ...byDay }), ["Move", "Shop", "Ideas"]);
      assert.deepStrictEqual(yield* titled({ state: "finished" }), ["Old"]);
      assert.deepStrictEqual(yield* titled({ state: "done" }), ["Old"]);
      assert.deepStrictEqual(yield* titled({ state: "waiting" }), ["Shop"]);
      assert.deepStrictEqual(yield* titled({ assigneeId: grace.id }), ["Shop"]);
      assert.deepStrictEqual(yield* titled({ only: "mine" }, grace), ["Shop"]);
      assert.deepStrictEqual(yield* titled({ due: "late" }), ["Move"]);
      assert.deepStrictEqual(yield* titled({ due: "week", ...byDay }), ["Move", "Shop"]);
      assert.deepStrictEqual(yield* titled({ billing: "unbilled" }), ["Move", "Shop"]);
      assert.deepStrictEqual(yield* titled({ search: "schmidt" }), ["Move", "Shop"]);

      // Only time that has ended and is charged is not billed yet, and all of it was worked.
      const { entries } = yield* projectsFor(ada, { search: "shop" });
      const [entry] = entries;
      assert.lengthOf(entries, 1);
      World.isWith(entry ?? {}, { minutes: 45, isWaiting: true, progress: { tasks: 2, done: 0 } });
      assert.strictEqual(entry?.unbilled?.amount, 3000);
      assert.deepStrictEqual(
        Array.map(entry?.timers ?? [], ({ admin }) => admin?.name),
        ["Grace"],
      );

      const open = (filter: ProjectTaskFilter, member = ada) =>
        Effect.map(
          seen(member, () => ProjectList.tasks(filter)),
          ({ entries: found }) => Array.map(found, Struct.get("title")),
        );
      yield* addTask(ada, old, "Never done");
      yield* by(ada, (who) =>
        Projects.addTask(ideas, { title: "Collect", assigneeId: ada.id, dueOn: null, checklist: [] }, who),
      );
      assert.deepStrictEqual(yield* open({}), ["Send the pictures", "Write the texts", "Collect"]);
      assert.deepStrictEqual(yield* open({}, grace), ["Send the pictures", "Write the texts"]);
      assert.deepStrictEqual(yield* open({ only: "mine" }), ["Collect"]);
      assert.deepStrictEqual(yield* open({ holder: "customer" }), ["Send the pictures"]);
      assert.deepStrictEqual(yield* open({ projectId: ideas }), ["Collect"]);
      // The words may be of the task and of its project.
      assert.deepStrictEqual(yield* open({ search: "shop texts" }), ["Write the texts"]);
      assert.deepStrictEqual(yield* open({ search: "ideas texts" }), []);
      assert.deepStrictEqual(yield* open({ due: "late" }), ["Send the pictures"]);

      // Whoever begins a project watches it, so that it is theirs too.
      assert.deepStrictEqual(yield* counted(ada), {
        projects: { unfinished: 3, mine: 3, waiting: 1, late: 1, unbilled: 2, finished: 1 },
        tasks: { all: 3, mine: 1, late: 1, week: 1 },
      });
      assert.deepStrictEqual(yield* counted(grace), {
        projects: { unfinished: 1, mine: 1, waiting: 1, late: 0, unbilled: 1, finished: 0 },
        tasks: { all: 2, mine: 0, late: 1, week: 1 },
      });

      // A price that does not wait until the project is done is billed at once.
      yield* by(ada, (who) => Projects.setCosts(move, fixed(40_000, "next"), who));
      assert.deepStrictEqual(yield* titled({ billing: "unbilled" }), ["Shop"]);

      yield* by(ada, (who) => Projects.tick(shop, asked, true, who));
      assert.deepStrictEqual(yield* titled({ state: "waiting" }), []);
      assert.deepStrictEqual(yield* open({ holder: "customer" }), []);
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
          seen(member, () => ProjectList.list({})),
          ({ entries }) => Array.map(entries, Struct.get("title")),
        );
      assert.deepStrictEqual(yield* titlesFor(grace), ["Website relaunch"]);
      assert.deepStrictEqual(yield* titlesFor(alan), []);
      assert.deepStrictEqual(yield* titlesFor(lead), ["Mail migration", "Website relaunch"]);
      assert.strictEqual(yield* Desk.answerOf(seen(alan, (who) => Projects.view(theirs, who))), "NotFound");

      // A task of one's own is enough to see the project.
      const task = yield* addTask(lead, other, "Move the mailboxes");
      yield* by(lead, (who) =>
        Projects.editTask(
          other,
          task,
          { title: "Move the mailboxes", assigneeId: alan.id, dueOn: null, checklist: [] },
          who,
        ),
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
      yield* Effect.forEach([one, other], (id) => start(ada, id, null), { concurrency: 2 });
      const isRunning = (id: ProjectId) =>
        Effect.map(
          seen(ada, (who) => Projects.view(id, who)),
          ({ time }) => Array.isReadonlyArrayNonEmpty(time),
        );
      const [running = assert.fail("No timer runs"), ...more] = yield* Effect.filter([one, other], isRunning);
      assert.deepStrictEqual(more, []);
      yield* TestClock.adjust("95 minutes");
      yield* by(ada, (who) => ProjectTime.stop(running, who));
      const lengths = Effect.flatMap(
        seen(ada, (who) => Projects.view(running, who)),
        ({ time }) => lengthsOf(time),
      );
      assert.deepStrictEqual(yield* lengths, [95]);
      // Whoever has only pressed the wrong button has not worked.
      yield* start(ada, running, null);
      assert.deepStrictEqual(yield* lengths, [null, 95]);
      yield* TestClock.adjust("20 seconds");
      yield* by(ada, (who) => ProjectTime.stop(running, who));
      assert.deepStrictEqual(yield* lengths, [95]);
      assert.strictEqual(yield* Desk.answerOf(by(ada, (who) => ProjectTime.stop(running, who))), "NotFound");
    }),
  );

  test.effect("end the timer of whoever begins with something else", () =>
    Effect.gen(function* () {
      yield* switchOn;
      const ada = yield* addMember("Ada");
      const grace = yield* addMember("Grace");
      const one = yield* begin(ada);
      const other = yield* begin(ada, { title: "Mail migration" });
      const taskId = yield* addTask(ada, one, "Design");
      const times = (id: ProjectId) =>
        Effect.gen(function* () {
          const { time } = yield* seen(ada, (who) => Projects.view(id, who));
          const names = Array.map(time, ({ admin }) => admin?.name);
          return Array.zip(names, yield* lengthsOf(time));
        });
      yield* start(grace, one, null);
      yield* start(ada, one, taskId);
      yield* TestClock.adjust("20 minutes");
      yield* start(ada, other, null);
      assert.deepStrictEqual(yield* times(one), [
        ["Ada", 20],
        ["Grace", null],
      ]);
      assert.deepStrictEqual(yield* times(other), [["Ada", null]]);
      yield* TestClock.adjust("5 minutes");
      yield* start(ada, one, null);
      assert.deepStrictEqual(yield* times(other), [["Ada", 5]]);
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
      const span = { _tag: "Clock", startedAt: DateTime.subtract(now, { hours: 2 }), endedAt: now } as const;
      const changed = { adminId: ada.id, taskId: null, span, note: "", isCharged: true };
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

  test.effect("take time of a day whose hours nobody has noted, and charge only what costs something", () =>
    Effect.gen(function* () {
      yield* switchOn;
      const ada = yield* addMember("Ada");
      const { id: customerId } = yield* World.addCustomer();
      const id = yield* begin(ada, { customerId });
      const design = yield* addTask(ada, id, "Design");
      const today = CalendarDate.make("2025-01-15");
      const onDay = (day: CalendarDate) =>
        by(ada, (who) =>
          ProjectTime.enter(
            id,
            {
              adminId: ada.id,
              taskId: null,
              span: { _tag: "Day", day, minutes: 75 },
              note: "Mended what we had broken",
              isCharged: false,
            },
            who,
          ),
        );
      assert.strictEqual(yield* Desk.answerOf(onDay(addDays(today, 1))), "time_in_future");
      const free = yield* onDay(today);
      assert.strictEqual(yield* Desk.answerOf(bill(ada, id, [free], 5000)), "time_free");

      const short = yield* Effect.forEach([200, 300, 400], (ago) =>
        enter(ada, id, { minutes: 10, ago, taskId: design }),
      );
      yield* bill(ada, id, short, 5000);
      const { time } = yield* seen(ada, (who) => Projects.view(id, who));
      World.isWith(Option.getOrThrow(Array.findFirst(time, (entry) => entry.id === free)), {
        span: { _tag: "Day", day: today, minutes: 75 },
        note: "Mended what we had broken",
        isCharged: false,
        billed: null,
      });
      // Half an hour is one item of 25.00, of which each third has its share.
      const billed = Array.flatMap(time, (entry) => (entry.billed === null ? [] : [entry.billed]));
      assert.deepStrictEqual(Array.map(billed, Struct.get("amount")), [834, 833, 833]);
      assert.lengthOf(Array.dedupe(Array.map(billed, Struct.get("billableId"))), 1);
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
        startsOn: blank.startsOn,
        dueOn: null,
        serviceId: null,
        draft: null,
      };
      assert.strictEqual(
        yield* Desk.answerOf(by(ada, (who) => Projects.edit(id, moved, who))),
        "project_customer_linked",
      );
      const loose = yield* begin(ada, { title: "Ideas" });
      // A ticket that takes in another one is of its projects too, and one that goes to somebody else of none of them.
      const older = yield* Desk.open(lena, department);
      const projectsOf = (ticketId: typeof ticket) =>
        seen(ada, () => ProjectList.list({ ticketId })).pipe(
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
      yield* post(ada, id, "Only for us.", false);
      yield* post(ada, id, "The design is ready.", true);
      const shown = yield* ownView(lena, id);
      assert.deepStrictEqual(Array.map(shown.tasks ?? [], Struct.get("title")), ["Design"]);
      assert.isNull(shown.time);
      assert.isNull(shown.messages);
      assert.strictEqual(yield* Desk.answerOf(ownView(sam, id)), "NotFound");

      yield* World.setRules({ projects: true, projectsShown: ["messages", "time"] });
      const more = yield* ownView(lena, id);
      assert.isNull(more.tasks);
      assert.lengthOf(more.time ?? [], 1);
      assert.deepStrictEqual(Array.map(more.messages ?? [], Struct.get("message")), ["The design is ready."]);

      yield* World.setRules({ projects: true, projectsShown: null });
      assert.strictEqual(yield* Desk.answerOf(ownView(lena, id)), "NotFound");
    }),
  );

  test.effect("show more of one of them, and less of another", () =>
    Effect.gen(function* () {
      yield* switchOn;
      const ada = yield* addMember("Ada");
      const { id: lena } = yield* World.addCustomer("Lena");
      const id = yield* begin(ada, { customerId: lena });
      const other = yield* begin(ada, { customerId: lena, title: "Logo" });
      yield* addTask(ada, id, "Design");
      yield* post(ada, id, "Only for us.", false, ["costs.txt"]);
      yield* post(ada, id, "The design is ready.", true, ["design.txt"]);
      yield* show(ada, id, "tasks", false);
      yield* show(ada, id, "files", true);
      yield* show(ada, id, "messages", true);
      const { files, messages, tasks } = yield* ownView(lena, id);
      assert.isNull(tasks);
      assert.deepStrictEqual(Array.map(messages ?? [], Struct.get("message")), ["The design is ready."]);
      // What staff keep with a note is theirs.
      assert.deepStrictEqual(Array.map(files ?? [], Struct.get("name")), ["design.txt"]);
      const view = yield* seen(ada, (who) => Projects.view(id, who));
      assert.deepStrictEqual(view.shown, ["files", "messages"]);
      assert.deepStrictEqual(
        Array.map(view.messages, (message) => Array.map(message.files, Struct.get("name"))),
        [["design.txt"], ["costs.txt"]],
      );
      const own = (name: string) =>
        Option.match(
          Array.findFirst(view.files, (file) => file.name === name),
          {
            onNone: () => assert.fail("The file is gone."),
            onSome: (file) => Desk.answerOf(inquiry(ofAccount(lena)(Projects.ownFile(id, file.id)))),
          },
        );
      assert.strictEqual(yield* own("design.txt"), "done");
      assert.strictEqual(yield* own("costs.txt"), "NotFound");
      assert.isNotNull((yield* ownView(lena, other)).tasks);

      // The settings say it for the others, and whether customers see any.
      yield* World.setRules({ projects: true, projectsShown: ["time"] });
      assert.isNull((yield* ownView(lena, id)).time);
      assert.isNotNull((yield* ownView(lena, other)).time);
      yield* World.setRules({ projects: true, projectsShown: null });
      assert.strictEqual(yield* Desk.answerOf(ownView(lena, id)), "NotFound");
      assert.isNull((yield* seen(ada, (who) => Projects.view(id, who))).shown);
    }),
  );

  test.effect("tell their customer when what was billed comes with an invoice", () =>
    Effect.gen(function* () {
      yield* switchOn;
      const ada = yield* addMember("Ada");
      const { id: lena } = yield* World.addCustomer("Lena");
      const id = yield* begin(ada, { customerId: lena });
      const invoicedOn = Effect.map(ownView(lena, id), Struct.get("invoicedOn"));
      yield* by(ada, (who) => Projects.setCosts(id, fixed(40_000, "next"), who));
      // Nothing else is invoiced for the account, so nobody knows the day.
      assert.isNull(yield* invoicedOn);
      yield* World.running(lena, yield* World.addProduct({ prices: { monthly: 1000 } }));
      assert.strictEqual(yield* invoicedOn, "2025-02-01");
    }),
  );

  test.effect("do not hide a task from the customer who has to confirm it", () =>
    Effect.gen(function* () {
      yield* switchOn;
      const ada = yield* addMember("Ada");
      const { id: lena } = yield* World.addCustomer("Lena");
      const id = yield* begin(ada, { customerId: lena });
      const task = { title: "Look at the design", assigneeId: "customer", dueOn: null, checklist: [] } as const;
      const showTasks = (shows: boolean) => Desk.answerOf(show(ada, id, "tasks", shows));
      const add = Desk.answerOf(by(ada, (who) => Projects.addTask(id, task, who)));
      assert.strictEqual(yield* showTasks(false), "done");
      assert.strictEqual(yield* add, "task_unseen");
      assert.strictEqual(yield* showTasks(true), "done");
      assert.strictEqual(yield* add, "done");
      assert.strictEqual(yield* showTasks(false), "task_waiting");
      const loose = yield* begin(ada);
      assert.strictEqual(yield* Desk.answerOf(show(ada, loose, "files", true)), "project_without_customer");
    }),
  );

  test.effect("change in one thing, and stay as they are in the others", () =>
    Effect.gen(function* () {
      yield* switchOn;
      const ada = yield* addMember("Ada");
      const { id: lena } = yield* World.addCustomer("Lena");
      const { id: sam } = yield* World.addCustomer("Sam");
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { id: serviceId } = yield* World.running(lena, product);
      const id = yield* begin(ada, { customerId: lena, serviceId, assigneeId: ada.id });
      const edit = (values: ProjectEdit) => Desk.answerOf(by(ada, (who) => Projects.edit(id, values, who)));
      const dueOn = addDays(blank.startsOn, 10);
      assert.strictEqual(yield* edit({ dueOn }), "done");
      const before = yield* seen(ada, (who) => Projects.view(id, who));
      World.isWith(before, { title: blank.title, dueOn, startsOn: blank.startsOn });
      assert.strictEqual(before.assignee?.id, ada.id);
      assert.strictEqual(before.service?.id, serviceId);
      // The day on which it begins is not in what is sent, and counts all the same.
      assert.strictEqual(yield* edit({ dueOn: addDays(blank.startsOn, -1) }), "projects_due");
      assert.strictEqual(yield* edit({ customerId: sam }), "done");
      const after = yield* seen(ada, (who) => Projects.view(id, who));
      World.isWith(after, { title: blank.title, dueOn, service: null });
      assert.strictEqual(after.customer?.id, sam);
    }),
  );

  test.effect("give a task to their customer, who confirms it or gives it back with a reason", () =>
    Effect.gen(function* () {
      yield* World.setRules({ projects: true, projectsShown: ["tasks", "messages"] });
      const ada = yield* addMember("Ada");
      const grace = yield* addMember("Grace");
      const { id: lena } = yield* World.addCustomer("Lena");
      const { id: sam } = yield* World.addCustomer("Sam");
      const id = yield* begin(ada, { customerId: lena, assigneeId: grace.id });
      const asked = {
        title: "Go online",
        assigneeId: "customer",
        dueOn: null,
        checklist: ["Prices", "Pictures"],
      } as const;
      const ask = (project: ProjectId) => by(ada, (who) => Projects.addTask(project, asked, who));
      const answer = (customerId: CustomerId, task: ProjectTaskId, values: Partial<TaskAnswerInput>) =>
        World.onAccount(
          customerId,
          Projects.answerTask(id, task, { isConfirmed: true, ticked: [], wishedFor: null, note: "", ...values }),
        );
      // Nobody can be asked who is not there or does not see the tasks.
      assert.strictEqual(yield* Desk.answerOf(ask(yield* begin(ada))), "task_unseen");
      const first = yield* ask(id);
      assert.deepStrictEqual(Array.map((yield* ownView(lena, id)).waiting, Struct.get("title")), ["Go online"]);

      assert.strictEqual(yield* Desk.answerOf(answer(sam, first, {})), "NotFound");
      yield* answer(lena, first, { isConfirmed: false, note: "The prices are old.", ticked: ["Pictures"] });
      assert.strictEqual(yield* Desk.answerOf(answer(lena, first, {})), "task_answered");
      const returned = yield* seen(ada, (who) => Projects.view(id, who));
      assert.deepStrictEqual(Array.map(returned.tasks, Struct.pick(["isForCustomer", "doneAt"])), [
        { isForCustomer: false, doneAt: null },
      ]);
      assert.strictEqual(returned.tasks[0]?.assignee?.id, grace.id);
      assert.deepStrictEqual(Array.map(returned.messages, Struct.pick(["isStaff", "name", "message", "answer"])), [
        {
          isStaff: false,
          name: "Lena",
          message: "The prices are old.",
          answer: {
            task: "Go online",
            isConfirmed: false,
            checklist: [
              { text: "Prices", isTicked: false },
              { text: "Pictures", isTicked: true },
            ],
            wishedFor: null,
          },
        },
      ]);

      // Staff give it to them once more, and this time it is done with what they say.
      yield* by(ada, (who) => Projects.editTask(id, first, asked, who));
      yield* answer(lena, first, {});
      const { messages, tasks, waiting } = yield* ownView(lena, id);
      assert.deepStrictEqual(waiting, []);
      assert.deepStrictEqual(Array.map(tasks ?? [], Struct.get("state")), ["done"]);
      assert.deepStrictEqual(
        Array.map(messages ?? [], (message) => message.answer?.isConfirmed),
        [false, true],
      );
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("TaskWaiting"), 2);
      assert.strictEqual(yield* World.mailsOf("TaskAnswered"), 2);
    }),
  );

  test.effect("take messages and files of their customer, where the operator shows them", () =>
    Effect.gen(function* () {
      yield* switchOn;
      const ada = yield* addMember("Ada");
      const { id: lena } = yield* World.addCustomer("Lena");
      const { id: sam } = yield* World.addCustomer("Sam");
      const id = yield* begin(ada, { customerId: lena });
      const write = (customerId: CustomerId) =>
        Attachments.withFiles(
          [{ name: "prices.txt", content: Stream.make(new TextEncoder().encode("9.99")) }],
          (files) => World.onAccount(customerId, Projects.write(id, { message: "Here they are." }, files)),
          "attachments",
        );
      assert.strictEqual(yield* Desk.answerOf(write(lena)), "NotFound");
      // Messages alone are not enough for files.
      yield* World.setRules({ projects: true, projectsShown: ["messages"] });
      assert.strictEqual(yield* Desk.answerOf(write(lena)), "NotFound");
      yield* World.setRules({ projects: true, projectsShown: ["messages", "files"] });
      assert.strictEqual(yield* Desk.answerOf(write(sam)), "NotFound");
      yield* write(lena);
      const { files, messages } = yield* seen(ada, (who) => Projects.view(id, who));
      const from = { isStaff: false, name: "Lena" };
      assert.deepStrictEqual(Array.map(messages, Struct.pick(["isStaff", "name", "toCustomer"])), [
        { ...from, toCustomer: true },
      ]);
      assert.deepStrictEqual(Array.map(files, Struct.pick(["adminId", "by", "name"])), [
        { adminId: null, by: from, name: "prices.txt" },
      ]);
      const [file] = files;
      const own = (customerId: CustomerId) =>
        inquiry(ofAccount(customerId)(Projects.ownFile(id, file?.id ?? assert.fail("The file is gone."))));
      assert.strictEqual((yield* own(lena)).name, "prices.txt");
      assert.strictEqual(yield* Desk.answerOf(own(sam)), "NotFound");
      // What staff write to the customer is told by mail, and what they write to each other is not.
      yield* post(ada, id, "Thank you.", true);
      yield* post(ada, id, "Cheap!", false);
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("ProjectMessage"), 1);
    }),
  );

  test.effect("stand in the account of their customer with those that go on first, and with what they cost", () =>
    Effect.gen(function* () {
      yield* switchOn;
      const ada = yield* addMember("Ada");
      const { id: lena } = yield* World.addCustomer("Lena");
      const { id: sam } = yield* World.addCustomer("Sam");
      yield* begin(ada, { customerId: sam, title: "Blog" });
      const older = yield* begin(ada, { customerId: lena, title: "Shop" });
      yield* begin(ada, { customerId: lena, title: "Logo", status: "done" });
      const titles = (filter: OwnProjectFilter) =>
        Effect.map(inquiry(ofAccount(lena)(Projects.ownList(filter))), ({ entries }) =>
          Array.map(entries, Struct.get("title")),
        );
      assert.deepStrictEqual(yield* titles({}), ["Shop", "Logo"]);
      assert.deepStrictEqual(yield* titles({ before: older }), ["Logo"]);
      assert.deepStrictEqual(yield* titles({ state: "done" }), ["Logo"]);
      assert.deepStrictEqual(yield* inquiry(ofAccount(lena)(Projects.ownSummary)), { open: 1, done: 1 });

      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { id: service } = yield* World.running(lena, product);
      const others = yield* World.running(sam, product);
      const about = {
        title: "Shop",
        customerId: lena,
        assigneeId: null,
        status: "open",
        startsOn: blank.startsOn,
        dueOn: null,
        serviceId: service,
        draft: new URL("https://draft.example.com/shop"),
      } as const;
      const edit = (values: ProjectEdit) => by(ada, (who) => Projects.edit(older, { ...about, ...values }, who));
      assert.strictEqual(yield* Desk.answerOf(edit({ serviceId: others.id })), "NotFound");
      yield* edit({});
      const entry = yield* enter(ada, older, { minutes: 90 });
      yield* bill(ada, older, [entry], 6000);
      const { draft, fee, service: named } = yield* ownView(lena, older);
      assert.strictEqual(draft, "https://draft.example.com/shop");
      assert.strictEqual(named?.id, service);
      World.isWith(fee ?? {}, { rate: null, limit: null, billed: 9000, minutes: 90 });

      // A service that somebody else has now is no longer named, and the project stays.
      yield* World.handOver(sam, { services: [service] });
      assert.strictEqual((yield* ownView(lena, older)).service, null);
    }),
  );

  test.effect("can wait for their customer, and are late only while somebody works on them", () =>
    Effect.gen(function* () {
      yield* switchOn;
      const ada = yield* addMember("Ada");
      const { id: customerId } = yield* World.addCustomer();
      const [startsOn, dueOn] = [CalendarDate.make("2025-01-02"), CalendarDate.make("2025-01-13")];
      const id = yield* begin(ada, { customerId, title: "Shop", startsOn, dueOn });
      const resting = OwnProjectStatusId.make(
        yield* operation(ProjectStatuses.add({ hue: null, name: { en: "With the customer" }, meaning: "resting" })),
      );
      const late = Effect.map(projectsFor(ada, { due: "late" }), ({ entries }) =>
        Array.map(entries, Struct.get("title")),
      );
      assert.deepStrictEqual(yield* late, ["Shop"]);

      const { costs: _costs, tasks: _tasks, ticketId: _ticketId, ...about } = blank;
      const values = { ...about, customerId, title: "Shop", startsOn, dueOn };
      yield* by(ada, (who) => Projects.edit(id, { ...values, status: resting }, who));
      assert.deepStrictEqual(yield* late, []);
      assert.strictEqual((yield* counted(ada)).projects.late, 0);
      assert.lengthOf((yield* projectsFor(ada, { state: "unfinished" })).entries, 1);
      assert.deepStrictEqual(yield* inquiry(ofAccount(customerId)(Projects.ownSummary)), { open: 1, done: 0 });
      assert.deepStrictEqual(yield* inquiry(ProjectStatuses.counts), [{ id: resting, projects: 1 }]);

      const order = Effect.map(inquiry(ProjectStatuses.list), Array.map(Struct.get("id")));
      yield* operation(ProjectStatuses.arrange([resting, "open", "done"]));
      assert.deepStrictEqual(yield* order, [resting, "open", "done"]);
      const remove = (successor: typeof resting | "open") => operation(ProjectStatuses.remove(resting, { successor }));
      assert.strictEqual(yield* Desk.answerOf(remove(resting)), "in_use");
      yield* remove("open");
      assert.deepStrictEqual(yield* order, ["open", "done"]);
      assert.deepStrictEqual(yield* late, ["Shop"]);
    }),
  );

  test.effect("tell those who watch them, and whoever is named", () =>
    Effect.gen(function* () {
      yield* switchOn;
      const ada = yield* addMember("Ada");
      const grace = yield* addMember("Grace");
      const alan = yield* addMember("Alan");
      const id = yield* begin(ada, { assigneeId: grace.id });
      const told = yield* Desk.telling(post(ada, id, "@Alan, can you look at it?", false));
      assert.sameMembers(told, ["StaffProjectMention to Person", "StaffProjectNews to Person"]);
      const { watchers } = yield* seen(ada, (who) => Projects.view(id, who));
      assert.sameMembers(Array.map(watchers, Struct.get("id")), [ada.id, grace.id, alan.id]);
      // Who acts is not told about it.
      assert.deepStrictEqual(yield* Desk.telling(by(alan, (who) => Projects.watch(id, false, who))), []);
    }),
  );

  test.effect("begin with their tasks, and whoever is given one watches", () =>
    Effect.gen(function* () {
      yield* switchOn;
      const ada = yield* addMember("Ada");
      const grace = yield* addMember("Grace");
      const { id: customerId } = yield* World.addCustomer();
      const task = { dueOn: null, checklist: [] };
      const tasks: ProjectInput["tasks"] = [
        { ...task, title: "Copy the files", assigneeId: grace.id },
        { ...task, title: "Look at the copy", assigneeId: "customer" },
      ];
      assert.strictEqual(yield* Desk.answerOf(begin(ada, { tasks })), "task_unseen");
      const id = yield* begin(ada, { customerId, tasks });
      const view = yield* seen(ada, (who) => Projects.view(id, who));
      assert.deepStrictEqual(
        Array.map(view.tasks, ({ assignee, isForCustomer, title }) => [title, assignee?.name ?? null, isForCustomer]),
        [
          ["Copy the files", "Grace", false],
          ["Look at the copy", null, true],
        ],
      );
      assert.sameMembers(Array.map(view.watchers, Struct.get("name")), ["Ada", "Grace"]);
    }),
  );

  test.effect("take the tasks that another one kept, each due so many working days after they begin", () =>
    Effect.gen(function* () {
      yield* switchOn;
      const ada = yield* addMember("Ada");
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
      const friday = CalendarDate.make("2025-01-17");
      const task = { assigneeId: null, checklist: [] };
      const model = yield* begin(ada, {
        startsOn: friday,
        tasks: [
          { ...task, title: "Plan", dueOn: CalendarDate.make("2025-01-21") },
          { ...task, title: "Build", dueOn: null },
        ],
      });
      const listId = yield* by(ada, (who) => Projects.keepList(model, { name: "Websites" }, who));
      const daysOf = (startsOn: CalendarDate) =>
        Effect.gen(function* () {
          const id = yield* begin(ada, { startsOn });
          yield* by(ada, (who) => Projects.takeList(id, listId, who));
          const { tasks } = yield* seen(ada, (who) => Projects.view(id, who));
          return Array.map(tasks, ({ dueOn, title }) => [title, dueOn]);
        });
      assert.deepStrictEqual(yield* daysOf(CalendarDate.make("2025-02-07")), [
        ["Plan", "2025-02-11"],
        ["Build", null],
      ]);
      // What has begun long ago has its tasks ahead all the same. Today is a Wednesday.
      assert.deepStrictEqual(yield* daysOf(CalendarDate.make("2024-12-02")), [
        ["Plan", "2025-01-17"],
        ["Build", null],
      ]);
    }),
  );

  test.effect("cost a price, which is billed once, as soon as they are done", () =>
    Effect.gen(function* () {
      yield* switchOn;
      const ada = yield* addMember("Ada");
      const { id: customerId } = yield* World.addCustomer();
      const costs = fixed(4900, "done");
      assert.strictEqual(yield* Desk.answerOf(begin(ada, { costs })), "project_without_customer");
      const id = yield* begin(ada, { customerId, costs });
      const entry = yield* enter(ada, id, { minutes: 90 });
      assert.strictEqual(yield* Desk.answerOf(bill(ada, id, [entry], 6000)), "project_not_hourly");
      assert.deepStrictEqual(yield* World.unpaid(customerId), []);

      const { costs: _costs, tasks: _tasks, ticketId: _ticketId, ...about } = { ...blank, customerId };
      const become = (status: "done" | "open") => by(ada, (who) => Projects.edit(id, { ...about, status }, who));
      yield* become("done");
      const [invoice, ...others] = yield* World.unpaid(customerId);
      assert.deepStrictEqual(others, []);
      assert.deepStrictEqual(Array.map(invoice?.items ?? [], Struct.pick(["amount", "description"])), [
        { amount: 4900, description: "Website relaunch" },
      ]);
      yield* become("open");
      yield* become("done");
      assert.lengthOf(yield* World.unpaid(customerId), 1);

      const view = yield* seen(ada, (who) => Projects.view(id, who));
      World.isWith(view.billing ?? {}, { billed: 4900, isPriceBilled: true });
      assert.deepStrictEqual(Array.map(view.invoices ?? [], Struct.get("isLinked")), [false]);
      const refused = [
        by(ada, (who) => Projects.setCosts(id, fixed(9900, "done"), who)),
        by(ada, (who) => Projects.remove(id, who)),
      ];
      assert.deepStrictEqual(yield* Effect.forEach(refused, Desk.answerOf), ["projects_billed", "projects_billed"]);

      yield* World.pay(yield* known(Effect.succeed(invoice)), "R-1");
      const [paid] = yield* rowsOf("project_money");
      assert.deepStrictEqual(
        Array.last(paid ?? []),
        Option.some({ _tag: "Money" as const, value: World.dollars(4900) }),
      );
    }),
  );

  test.effect("cost what an hour usually does, and as much for somebody who pays in another currency", () =>
    Effect.gen(function* () {
      yield* World.setRules({ projects: true, projectsShown: ["tasks"], projectRate: Amount.Price.make(9000) });
      const ada = yield* addMember("Ada");
      const { id: lena } = yield* World.addCustomer("Lena");
      const euro = CurrencyCode.make("EUR");
      yield* operation(Currencies.add({ code: euro, decimals: 2, rate: 0.5 }));
      const { id: sam } = yield* World.addCustomer("Sam", { currency: euro });
      const { costs: _costs, taskListId: _taskListId, tasks: _tasks, ticketId: _ticketId, ...about } = blank;
      const id = yield* begin(ada, { costs: { terms: hourly(null), hours: 8 } });
      const costOf = Effect.map(
        seen(ada, (who) => Projects.view(id, who)),
        ({ costs: now }): readonly [ProjectCosts["terms"], number | null] => [now.terms, limitOf(now)],
      );
      const give = (customerId: CustomerId | null) =>
        by(ada, (who) => Projects.edit(id, { ...about, customerId }, who));
      assert.deepStrictEqual(yield* costOf, [hourly(null), null]);
      yield* give(lena);
      assert.deepStrictEqual(yield* costOf, [hourly(9000), 72_000]);
      World.isWith((yield* ownView(lena, id)).fee ?? {}, { price: null, rate: 9000, limit: 72_000, billed: 0 });
      yield* give(sam);
      assert.deepStrictEqual(yield* costOf, [hourly(4500), 36_000]);
      yield* give(null);
      assert.deepStrictEqual(yield* costOf, [hourly(null), null]);
    }),
  );

  test.effect("cost what whoever may bill them says", () =>
    Effect.gen(function* () {
      yield* switchOn;
      const ada = yield* addMember("Ada");
      const grace = yield* addMember("Grace", ["projects", "projects.create"]);
      const { id: customerId } = yield* World.addCustomer();
      const costs = { terms: { _tag: "Free" }, hours: null } as const;
      assert.strictEqual(yield* Desk.answerOf(begin(grace, { customerId, costs })), "costs_of_billing");
      assert.strictEqual(yield* Desk.answerOf(begin(grace, { customerId })), "done");
      const id = yield* begin(ada, { customerId, costs });
      World.isWith((yield* ownView(customerId, id)).fee ?? {}, { price: 0, rate: null });
      yield* by(ada, (who) => Projects.setCosts(id, fixed(2500, "now"), who));
      assert.lengthOf(yield* World.unpaid(customerId), 1);
      const { entries } = yield* seen(ada, (who) => Projects.log(id, who));
      assert.deepStrictEqual(
        Array.map(Array.take(entries, 2), ({ activity }) => activity._tag),
        ["ProjectPriceBilled", "ProjectEdited"],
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
      const project = record("Website relaunch", { _tag: "Project", id });
      assert.deepStrictEqual(yield* rowsOf("project_time"), [[text("Ada"), project, decimal(2), decimal(1.5)]]);
      assert.deepStrictEqual(yield* rowsOf("project_money"), [
        [
          project,
          record("Ada Lovelace", { _tag: "Customer", id: customerId }),
          text("USD"),
          count(1),
          { _tag: "Money", value: World.dollars(15000) },
        ],
      ]);
      const [progress = []] = yield* rowsOf("projects");
      assert.deepStrictEqual(Array.drop(progress, 6), [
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
      yield* post(ada, shop, "Ready.", true);
      // Jo works in both accounts and may see projects there. Max is in Lena's account, but may not.
      const email = Email.make("jo@example.org");
      const { userId: jo } = yield* Desk.addMember(lena, { name: "Jo", email, rights: World.rightsTo("projects") });
      yield* Desk.addContact(sam, {
        name: "Jo",
        email,
        rights: World.rightsTo("projects"),
        userId: jo,
        joinedAt: yield* DateTime.now,
      });
      const { userId: max } = yield* Desk.addMember(lena, {
        name: "Max",
        email: Email.make("max@example.org"),
        rights: World.rightsTo("services", "support"),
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
  test.effect("are read in the log only by whoever sees the project", () =>
    Effect.gen(function* () {
      yield* World.setRules({ projects: true, projectsShown: ["messages"] });
      const { id: customerId } = yield* World.addCustomer();
      const ada = yield* addMember("Ada");
      const projectId = yield* begin(ada, { customerId });
      yield* World.work;
      yield* Post.clear;
      yield* by(ada, (who) => Projects.post(projectId, { message: "The price is secret.", toCustomer: true }, [], who));
      yield* World.work;
      const logged = (member: Projects.Member) =>
        Effect.map(
          seen(member, () => Mails.log({}, customerId)),
          ({ entries }) => entries.length,
        );
      assert.strictEqual(yield* logged(ada), 1);
      assert.strictEqual(yield* logged(yield* addMember("Bo", ["customers", "logs", "projects.all"])), 1);
      assert.strictEqual(yield* logged(yield* addMember("Cy", ["customers", "logs", "projects"])), 0);
      assert.strictEqual(yield* logged(yield* addMember("Di", ["customers", "logs"])), 0);
    }),
  );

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
        Projects.post(id, { message: "@Grace, @Alan: could you check the <b>copy</b>?", toCustomer: false }, [], who),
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
