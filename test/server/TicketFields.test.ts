import { assert, layer } from "@effect/vitest";
import { Array, Effect, Record, Redacted, Schema, Struct } from "effect";
import { TestClock } from "effect/testing";

import { noAction } from "#domain/Automation";
import { type Answers, type FieldInput, type NewField, FieldKey, type FilledField } from "#domain/CustomFields";
import { besideFiles } from "#domain/Files";
import type { AdminId, CustomerId, DepartmentId, FieldId, TicketId } from "#domain/Ids";
import { type StaffTicketView, TicketInput, type TicketNumber, type TicketView } from "#domain/Support";
import { Email } from "#domain/Text";
import type { TicketCondition } from "#domain/TicketConditions";
import * as Automation from "#server/Automation";
import * as CustomFields from "#server/CustomFields";
import { Database } from "#server/database/Database";
import * as Filing from "#server/Filing";
import { inquiry, known, operation } from "#server/Operation";
import * as Support from "#server/Support";
import * as TicketFields from "#server/TicketFields";
import * as TicketStatuses from "#server/TicketStatuses";

import {
  addAdmin,
  addDepartment,
  addStatus,
  answer,
  answerOf,
  asAdmin,
  openAsGuest,
  question,
  staffView,
  view,
} from "../support/desk.ts";
import * as Post from "../support/mail.ts";
import * as World from "../support/world.ts";

const field = (key: string, values: Partial<FieldInput> = {}): Omit<NewField, "owner"> => ({
  key: FieldKey.make(key),
  name: { en: key },
  description: {},
  shape: { _tag: "Line", most: 40, pattern: null },
  staffOnly: false,
  required: false,
  asked: true,
  onInvoice: false,
  origin: false,
  enabled: true,
  ...values,
});

const text = (value: string) => Redacted.make(value);

/** A line that has to be as a pattern says. */
const matching = (pattern: string) => ({ shape: { _tag: "Line", most: 40, pattern } }) as const;

/** An office whose desk asks for the server, keeps a password, and has a field only for staff. */
const office = Effect.gen(function* () {
  const { id } = yield* World.addCustomer();
  const admin = yield* addAdmin("Grace");
  const desk = yield* addDepartment("Desk");
  const define = (departmentId: DepartmentId, input: ReturnType<typeof field>) =>
    operation(CustomFields.add({ ...input, owner: { _tag: "Department", departmentId } })).pipe(asAdmin(admin));
  const root = yield* define(desk, field("root_password", { shape: { _tag: "Password", pattern: null } }));
  const server = yield* define(
    desk,
    field("server_name", { required: true, shape: { _tag: "Line", most: 40, pattern: "[a-z0-9]+" } }),
  );
  const risk = yield* define(desk, field("risk", { staffOnly: true }));
  return { id, admin, desk, define, fieldIds: { server, root, risk } };
});

const ask = (id: CustomerId, departmentId: DepartmentId, answers: Answers) =>
  World.onAccount(id, Support.open({ ...question, departmentId, answers }, []));

const valuesOf = (fields: ReadonlyArray<FilledField>) => Array.map(fields, ({ key, value }) => [key, value]);

const changesOf = ({ events }: StaffTicketView) =>
  Array.flatMap(events, ({ activity }) => (activity._tag === "TicketFieldsChanged" ? [activity.fields] : []));

const fill = (id: CustomerId, ticket: TicketView, answers: Answers) =>
  World.onAccount(id, Support.asCustomer(Support.fill(ticket.number, { answers })));

const staffFill = (admin: AdminId, ticket: TicketId, answers: Answers) =>
  operation(Support.staffFill(ticket, { answers })).pipe(asAdmin(admin));

const moveTo = Effect.fnUntraced(function* (admin: AdminId, id: TicketId, departmentId: DepartmentId) {
  const { assignee, service, status, ...ticket } = yield* staffView(admin, id);
  yield* operation(
    Filing.edit(id, {
      subject: ticket.subject,
      departmentId,
      priority: ticket.priority,
      pinned: ticket.pinned,
      tags: ticket.tags,
      closedBy: ticket.closedBy,
      copies: ticket.copies,
      status: status.id,
      assigneeId: assignee?.id ?? null,
      serviceId: service?.id ?? null,
    }),
  ).pipe(asAdmin(admin));
});

layer(Post.layer, { buildPerTest: true })("Ticket fields", (test) => {
  test.effect("go with their answers to the department that takes the place of theirs", () =>
    Effect.gen(function* () {
      const { admin, define, desk, fieldIds, id } = yield* office;
      const sales = yield* addDepartment("Sales");
      const server = yield* define(sales, field("server_name", matching("[a-z0-9]+")));
      // Under the same key, customers would read there what is only for staff here.
      yield* define(sales, field("risk"));
      yield* define(desk, field("risk_2"));
      const ruled = (fieldId: FieldId, value: string) =>
        operation(
          Automation.addRule({
            name: value,
            enabled: true,
            conditions: { needs: "all", of: [{ _tag: "Department", isNot: false, departments: [desk] }] },
            does: { ...noAction, field: { fieldId, value } },
            tells: { adminIds: [], department: false },
          }),
        );
      yield* ruled(fieldIds.server, "web9");
      yield* ruled(fieldIds.risk, "low");
      const ticket = yield* ask(id, desk, { server_name: text("web1"), root_password: text("hunter2") });
      yield* staffFill(admin, ticket.id, { risk: text("high") });
      World.isWith(yield* inquiry(Support.departmentUses(desk)), { fields: 4, rules: 2 });

      yield* operation(Support.removeDepartment(desk, { successor: sales })).pipe(asAdmin(admin));
      const seen = yield* staffView(admin, ticket.id);
      assert.deepStrictEqual(seen.keptFields, []);
      assert.deepStrictEqual(valuesOf(seen.fields), [
        ["server_name", "web1"],
        ["risk", ""],
        ["root_password", { isStored: true }],
        ["risk_3", "high"],
        ["risk_2", ""],
      ]);
      assert.deepStrictEqual(Array.map((yield* view(id, ticket.number)).fields, Struct.get("key")), [
        "server_name",
        "risk",
        "root_password",
        "risk_2",
      ]);
      assert.deepStrictEqual(
        Array.map(yield* inquiry(Automation.ruleList), ({ does }) => does.field),
        [
          { fieldId: server, value: "web9" },
          { fieldId: fieldIds.risk, value: "low" },
        ],
      );
    }),
  );

  test.effect("stay apart if a ticket has an answer to each of two that ask the same", () =>
    Effect.gen(function* () {
      const { admin, define, desk, id } = yield* office;
      const sales = yield* addDepartment("Sales");
      yield* define(sales, field("server_name", matching("[a-z0-9]+")));
      const ticket = yield* ask(id, sales, { server_name: text("web1") });
      yield* moveTo(admin, ticket.id, desk);
      yield* staffFill(admin, ticket.id, { server_name: text("web2") });
      yield* operation(Support.removeDepartment(desk, { successor: sales })).pipe(asAdmin(admin));
      const { fields, keptFields } = yield* staffView(admin, ticket.id);
      assert.deepStrictEqual(keptFields, []);
      assert.deepStrictEqual(valuesOf(fields), [
        ["server_name", "web1"],
        ["root_password", { isStored: false }],
        ["server_name_2", "web2"],
        ["risk", ""],
      ]);
    }),
  );

  test.effect("are asked when a ticket is opened, and bind customers and visitors but not staff", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      assert.strictEqual(yield* answerOf(ask(id, desk, {})), "field_answer");
      assert.strictEqual(yield* answerOf(ask(id, desk, { server_name: text("Web 1") })), "field_answer");
      assert.strictEqual(
        yield* answerOf(ask(id, desk, { server_name: text("web1"), risk: text("high") })),
        "field_unknown",
      );
      const { number } = yield* ask(id, desk, { server_name: text("web1"), root_password: text("hunter2") });
      assert.deepStrictEqual(valuesOf((yield* view(id, number)).fields), [
        ["root_password", { isStored: true }],
        ["server_name", "web1"],
      ]);

      assert.strictEqual(yield* answerOf(openAsGuest(desk)), "field_answer");
      assert.strictEqual(yield* answerOf(openAsGuest(desk, { answers: { server_name: text("web2") } })), "done");

      const byStaff = World.onAccount(id, Support.openFor({ ...question, departmentId: desk, answers: {} }, []));
      const opened = yield* byStaff.pipe(asAdmin(admin));
      const forGuest = Support.openForGuest(
        {
          ...question,
          departmentId: desk,
          answers: { risk: text("low") },
          name: "Grace Hopper",
          email: Email.make("grace@example.org"),
          language: "en",
        },
        [],
      );
      assert.strictEqual(yield* answerOf(operation(forGuest).pipe(asAdmin(admin))), "done");
      assert.deepStrictEqual(valuesOf((yield* staffView(admin, opened.id)).fields), [
        ["root_password", { isStored: false }],
        ["server_name", ""],
        ["risk", ""],
      ]);
    }),
  );

  test.effect("are sent beside files as they were typed, also a password", () =>
    Effect.gen(function* () {
      const { desk } = yield* office;
      const sent: TicketInput = {
        ...question,
        departmentId: desk,
        answers: { server_name: text("web1"), root_password: text("hunter2"), backup: true },
      };
      const input = besideFiles(TicketInput);
      const { answers } = yield* Effect.flatMap(Schema.encodeEffect(input)(sent), Schema.decodeEffect(input));
      assert.deepStrictEqual(
        Record.map(answers, (each) => (Redacted.isRedacted(each) ? Redacted.value(each) : each)),
        { server_name: "web1", root_password: "hunter2", backup: true },
      );
    }),
  );

  test.effect("are changed by both sides, each of their own, and the log names them but tells no value", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      const opened = yield* ask(id, desk, { server_name: text("web1") });
      const ticket = yield* view(id, opened.number);
      assert.deepStrictEqual(
        Array.map(ticket.fields, ({ key }) => key),
        ["root_password", "server_name"],
      );

      assert.strictEqual(yield* answerOf(fill(id, ticket, { risk: text("low") })), "field_unknown");
      assert.strictEqual(yield* answerOf(fill(id, ticket, { server_name: text("") })), "field_answer");
      yield* fill(id, ticket, { server_name: text("web2"), root_password: text("hunter2") });
      yield* staffFill(admin, opened.id, { server_name: text(""), risk: text("high") });

      const seen = yield* staffView(admin, opened.id);
      assert.deepStrictEqual(valuesOf(seen.fields), [
        ["root_password", { isStored: true }],
        ["server_name", ""],
        ["risk", "high"],
      ]);
      assert.deepStrictEqual(changesOf(seen), [
        ["server_name", "risk"],
        ["root_password", "server_name"],
      ]);
      // Saving what is there already changes nothing, and the log says nothing.
      yield* staffFill(admin, opened.id, { risk: text("high") });
      assert.lengthOf(changesOf(yield* staffView(admin, opened.id)), 2);
    }),
  );

  test.effect("of the tickets of others are not there", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      const opened = yield* ask(id, desk, { server_name: text("web1") });
      const ticket = yield* view(id, opened.number);
      const stranger = yield* World.addCustomer();
      assert.strictEqual(yield* answerOf(fill(stranger.id, ticket, { server_name: text("web2") })), "NotFound");
      const { key, number } = yield* openAsGuest(desk, { answers: { server_name: text("web3") } });
      assert.isNotNull(key);
      const asGuest = (of: TicketNumber) =>
        answerOf(operation(Support.asGuest(key)(Support.fill(of, { answers: { server_name: text("web4") } }))));
      assert.strictEqual(yield* asGuest(opened.number), "NotFound");
      assert.strictEqual(yield* asGuest(number), "done");
      const sales = yield* addDepartment("Sales");
      const seller = yield* addAdmin("Ada", [sales]);
      assert.strictEqual(yield* answerOf(staffFill(seller, opened.id, { risk: text("low") })), "NotFound");
      assert.deepStrictEqual(valuesOf((yield* staffView(admin, opened.id)).fields), [
        ["root_password", { isStored: false }],
        ["server_name", "web1"],
        ["risk", ""],
      ]);
    }),
  );

  test.effect("of a department that a ticket leaves stay, apart and unchanged, and come back with it", () =>
    Effect.gen(function* () {
      const { admin, define, desk, id } = yield* office;
      const sales = yield* addDepartment("Sales");
      yield* define(sales, field("contract"));
      const opened = yield* ask(id, desk, { server_name: text("web1") });
      yield* moveTo(admin, opened.id, sales);
      const moved = yield* view(id, opened.number);
      assert.deepStrictEqual(valuesOf(moved.fields), [["contract", ""]]);
      assert.deepStrictEqual(valuesOf(moved.keptFields), [["server_name", "web1"]]);
      // What is kept is not asked: the customer saves the fields of the new department without it.
      yield* fill(id, moved, { contract: text("A-7") });
      yield* moveTo(admin, opened.id, desk);
      const back = yield* staffView(admin, opened.id);
      assert.deepStrictEqual(valuesOf(back.fields)[1], ["server_name", "web1"]);
      assert.deepStrictEqual(valuesOf(back.keptFields), [["contract", "A-7"]]);
    }),
  );

  test.effect("lose a password once the ticket has been closed for thirty days, and nothing else", () =>
    Effect.gen(function* () {
      yield* World.setDay("2025-03-01");
      const { desk, id } = yield* office;
      const { number } = yield* ask(id, desk, { server_name: text("web1"), root_password: text("hunter2") });
      const act = (doing: typeof Support.close) => World.onAccount(id, Support.asCustomer(doing(number)));
      const isStored = Effect.map(view(id, number), ({ fields }) => valuesOf(fields));
      const [kept, gone] = Array.map([true, false] as const, (isThere) => [
        ["root_password", { isStored: isThere }],
        ["server_name", "web1"],
      ]);
      yield* World.liveThrough("2025-04-15");
      assert.deepStrictEqual(yield* isStored, kept);
      yield* act(Support.close);
      yield* World.liveThrough("2025-05-10");
      yield* act(Support.reopen);
      yield* World.liveThrough("2025-05-20");
      assert.deepStrictEqual(yield* isStored, kept);
      yield* act(Support.close);
      yield* World.liveThrough("2025-06-18");
      assert.deepStrictEqual(yield* isStored, kept);
      yield* World.liveThrough("2025-06-21");
      assert.deepStrictEqual(yield* isStored, gone);
    }),
  );

  test.effect("count a ticket as closed since its status means that, or another one has taken its place", () =>
    Effect.gen(function* () {
      yield* World.setDay("2025-03-01");
      const { admin, desk, id } = yield* office;
      const shelved = yield* addStatus("Shelved", "resting");
      const { id: ticket, number } = yield* ask(id, desk, {
        server_name: text("web1"),
        root_password: text("hunter2"),
      });
      yield* answer(admin, ticket, { status: shelved });
      const isStored = Effect.map(view(id, number), ({ fields }) => valuesOf(fields)[0]);
      yield* operation(TicketStatuses.edit(shelved, { name: { en: "Shelved" }, hue: null, meaning: "done" }));
      yield* World.liveThrough("2025-03-20");
      yield* operation(TicketStatuses.remove(shelved, { successor: "closed" }));
      assert.deepStrictEqual(yield* isStored, ["root_password", { isStored: true }]);
      yield* World.liveThrough("2025-04-02");
      assert.deepStrictEqual(yield* isStored, ["root_password", { isStored: false }]);
    }),
  );

  test.effect("show a password to staff who ask for it, also of a department that the ticket has left", () =>
    Effect.gen(function* () {
      const { admin, define, desk, fieldIds, id } = yield* office;
      const sales = yield* addDepartment("Sales");
      const other = yield* define(sales, field("root_password", { shape: { _tag: "Password", pattern: null } }));
      const opened = yield* ask(id, desk, { server_name: text("web1"), root_password: text("hunter2") });
      const shownTo = (who: AdminId, fieldId: FieldId) =>
        operation(Support.showPassword(opened.id, fieldId)).pipe(asAdmin(who));
      assert.strictEqual(Redacted.value((yield* shownTo(admin, fieldIds.root)).password), "hunter2");
      const { read } = yield* Database;
      const last = yield* known(read.query.activities.findFirst({ orderBy: { id: "desc" } }));
      assert.deepStrictEqual(last.activity, {
        _tag: "TicketFieldPasswordShown",
        ticketId: opened.id,
        ticket: opened.number,
        field: "root_password",
      });
      assert.strictEqual(last.customerId, id);

      // What is no password, what is empty, and the tickets of other departments are not there.
      assert.strictEqual(yield* answerOf(shownTo(admin, fieldIds.server)), "NotFound");
      assert.strictEqual(yield* answerOf(shownTo(admin, other)), "NotFound");
      const seller = yield* addAdmin("Ada", [sales]);
      assert.strictEqual(yield* answerOf(shownTo(seller, fieldIds.root)), "NotFound");

      // The field with the same key in the next department has a password of its own.
      yield* moveTo(admin, opened.id, sales);
      yield* staffFill(admin, opened.id, { root_password: text("swordfish") });
      assert.strictEqual(Redacted.value((yield* shownTo(admin, fieldIds.root)).password), "hunter2");
      assert.strictEqual(Redacted.value((yield* shownTo(admin, other)).password), "swordfish");
    }),
  );

  test.effect("go with the messages when tickets are merged, unless the one that stays has a value", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      const older = yield* ask(id, desk, { server_name: text("web1") });
      const newer = yield* ask(id, desk, { server_name: text("web2"), root_password: text("hunter2") });
      yield* operation(Filing.merge({ tickets: [newer.id, older.id] })).pipe(asAdmin(admin));
      assert.deepStrictEqual(valuesOf((yield* staffView(admin, older.id)).fields), [
        ["root_password", { isStored: true }],
        ["server_name", "web1"],
        ["risk", ""],
      ]);
    }),
  );

  test.effect("fill placeholders with the value of the ticket, or else of its customer, and never with secrets", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      const define = (input: ReturnType<typeof field>) =>
        operation(CustomFields.add({ ...input, owner: { _tag: "Customers" } })).pipe(asAdmin(admin));
      yield* define(field("server_name"));
      const plan = yield* define(field("plan_name"));
      yield* define(field("port"));
      yield* World.onAccount(
        id,
        CustomFields.answer(
          { _tag: "Customer", customerId: id },
          { server_name: text("home"), plan_name: text("Gold") },
          "staff",
        ),
      );
      const opened = yield* ask(id, desk, { server_name: text("web1"), root_password: text("hunter2") });
      yield* answer(admin, opened.id, {
        message:
          "{{fields.server_name}} on {{ fields.plan_name }}{{fields.port}}, {{fields.root_password}} {{fields.risk}}",
      });
      const said = (yield* view(id, opened.number)).replies[1]?.message;
      assert.strictEqual(said, "web1 on Gold, {{fields.root_password}} {{fields.risk}}");

      const canned = (message: string) =>
        answerOf(
          operation(
            Support.addCannedReply({ category: "Servers", name: "Which", message: { en: "Which?", de: message } }),
          ).pipe(asAdmin(admin)),
        );
      assert.strictEqual(yield* canned("Your {{fields.plan_name}} plan, {{name}}."), "done");
      assert.strictEqual(yield* canned("{{fields.root_password}}"), "placeholder_unknown");
      assert.strictEqual(yield* canned("{{fields.nothing}}"), "placeholder_unknown");
      assert.strictEqual(yield* canned("{{fields.risk}}"), "placeholder_unknown");
      const placeholders = yield* inquiry(TicketFields.placeholders);
      assert.deepStrictEqual(
        Array.map(placeholders, ({ key }) => key),
        ["server_name", "plan_name", "port"],
      );

      // One that is off says nothing in a text that was kept, and is offered to none.
      const off = Struct.omit(field("plan_name", { enabled: false }), ["key"]);
      yield* operation(TicketFields.editField(plan, off)).pipe(asAdmin(admin));
      yield* answer(admin, opened.id, { message: "Your {{fields.plan_name}}plan" });
      assert.strictEqual((yield* view(id, opened.number)).replies[2]?.message, "Your plan");
      assert.strictEqual(yield* canned("{{fields.plan_name}}"), "placeholder_unknown");
    }),
  );

  test.effect("are set by plans and rules, by the rules of the field when saved and when done", () =>
    Effect.gen(function* () {
      const { admin, define, desk, fieldIds, id } = yield* office;
      const opened = yield* ask(id, desk, { server_name: text("web1") });
      const plan = (
        fieldId: typeof fieldIds.server,
        value: string | boolean,
        departmentId: DepartmentId | null = null,
      ) =>
        answerOf(
          operation(
            Automation.plan(opened.id, {
              due: { _tag: "After", hours: 1 },
              limit: "always",
              does: { ...noAction, departmentId, field: { fieldId, value } },
            }),
          ).pipe(asAdmin(admin)),
        );
      assert.strictEqual(yield* plan(fieldIds.root, "secret"), "field_not_settable");
      assert.strictEqual(yield* plan(fieldIds.server, "Web 9"), "field_answer");
      assert.strictEqual(yield* plan(fieldIds.server, true), "field_answer");
      const sales = yield* addDepartment("Sales");
      const contract = yield* define(sales, field("contract"));
      assert.strictEqual(yield* plan(contract, "A-7"), "field_not_settable");
      assert.strictEqual(yield* plan(fieldIds.server, "web9", sales), "field_not_settable");
      assert.strictEqual(yield* plan(fieldIds.server, "web9"), "done");
      assert.strictEqual(yield* plan(fieldIds.risk, "high"), "done");
      yield* TestClock.adjust("1 hour");
      yield* Automation.run;
      const seen = yield* staffView(admin, opened.id);
      assert.deepStrictEqual(valuesOf(seen.fields), [
        ["root_password", { isStored: false }],
        ["server_name", "web9"],
        ["risk", "high"],
      ]);
      assert.deepStrictEqual(changesOf(seen), [["risk"], ["server_name"]]);

      const rule = (of: ReadonlyArray<TicketCondition>, fieldId: typeof fieldIds.server) =>
        answerOf(
          operation(
            Automation.addRule({
              name: "Server unknown",
              enabled: true,
              conditions: { needs: "all", of },
              does: { ...noAction, field: { fieldId, value: "unknown" } },
              tells: { adminIds: [], department: false },
            }),
          ),
        );
      assert.strictEqual(yield* rule([], fieldIds.risk), "field_setting_department");
      assert.strictEqual(
        yield* rule([{ _tag: "Department", isNot: false, departments: [sales] }], fieldIds.risk),
        "field_not_settable",
      );
      assert.strictEqual(
        yield* rule([{ _tag: "Department", isNot: false, departments: [desk] }], fieldIds.risk),
        "done",
      );
      // Nothing can become of a field that the rule could not set any more.
      const change = (values: Partial<FieldInput>) =>
        answerOf(
          operation(
            TicketFields.editField(fieldIds.risk, Struct.omit(field("risk", { staffOnly: true, ...values }), ["key"])),
          ).pipe(asAdmin(admin)),
        );
      assert.strictEqual(yield* change(matching("low|high")), "field_setting_kept");
      assert.strictEqual(yield* change(matching("unknown|low|high")), "done");
      assert.strictEqual(yield* change({ enabled: false }), "field_setting_kept");
      yield* operation(CustomFields.remove(fieldIds.risk)).pipe(asAdmin(admin));
      assert.deepStrictEqual(
        Array.map(yield* inquiry(Automation.ruleList), ({ does }) => does),
        [noAction],
      );
    }),
  );
});
