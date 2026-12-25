import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Inspectable, Record, Redacted, Schema, Struct } from "effect";
import { TestClock } from "effect/testing";

import type { AdminId, CustomerId, TicketId } from "#domain/Ids";
import {
  numberAlphabet,
  type OwnTicketFilter,
  StaffTicketView,
  type TicketEditInput,
  type TicketFilter,
  type TicketInput,
  TicketNumber,
  TicketView,
} from "#domain/Support";
import { Email, HostName, Tag } from "#domain/Text";
import { withFiles } from "#server/Attachments";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Filing from "#server/Filing";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import { Vault } from "#server/security/Vault";
import * as Support from "#server/Support";

import {
  addAdmin,
  addContact,
  addMember,
  addDepartment,
  addStatus,
  answer,
  answerOf,
  as,
  asAdmin,
  ip,
  look,
  open,
  mailedKey,
  openAsGuest,
  question,
  reply,
  share,
  staffView,
  status,
  stored,
  telling,
  told,
  upload,
  view,
} from "../support/desk.ts";
import * as World from "../support/world.ts";

const letters = Array.fromIterable(numberAlphabet);
/** Numbers in their order: NNNNNNAA, NNNNNNAB, and so on. */
const numbers = Array.cartesianWith(letters, letters, (one, two) => TicketNumber.make(`NNNNNN${one}${two}`));

const listed = (admin: AdminId, filter: TicketFilter) =>
  Effect.map(inquiry(Support.staffList(filter)).pipe(asAdmin(admin)), ({ entries }) =>
    Array.map(entries, ({ id }) => id),
  );

/** The tickets that are not closed. */
const pending = (admin: AdminId) => listed(admin, { status: "pending" });

const next = (who: AdminId) => inquiry(Support.nextWaiting).pipe(asAdmin(who));

layer(World.layer, { buildPerTest: true })("Support", (test) => {
  test.effect("goes back and forth between a customer and staff", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const desk = yield* addDepartment("Desk", { email: Email.make("desk@host.example") });
      const admin = yield* addAdmin("Grace");
      const ticket = yield* open(id, desk);
      assert.match(ticket.number, /^[A-Z2-9]{8}$/);
      assert.isNull(ticket.key);
      assert.deepStrictEqual(yield* told, ["TicketOpened to Customer", "StaffTicket to Staff"]);
      assert.strictEqual(yield* status(ticket.id), "open");

      const waiting = listed(admin, { status: "waiting" });
      assert.deepStrictEqual(yield* waiting, [ticket.id]);
      assert.deepStrictEqual(yield* telling(answer(admin, ticket.id)), ["TicketReplied to Customer"]);
      assert.strictEqual(yield* status(ticket.id), "answered");
      assert.isEmpty(yield* waiting);

      assert.deepStrictEqual(yield* telling(reply(id, ticket.number)), ["StaffTicket to Staff"]);
      assert.strictEqual(yield* status(ticket.id), "open");

      yield* answer(admin, ticket.id, { status: "closed" });
      assert.strictEqual(yield* status(ticket.id), "closed");
      yield* reply(id, ticket.number);
      assert.strictEqual(yield* status(ticket.id), "open");

      const { replies } = yield* view(id, ticket.number);
      assert.deepStrictEqual(Array.map(replies, Struct.get("name")), [
        "Ada Lovelace",
        "Grace",
        "Ada Lovelace",
        "Grace",
        "Ada Lovelace",
      ]);
    }),
  );

  test.effect("puts in what placeholders stand for, and signs what staff say to the other side", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ada *Lovelace*");
      const admin = yield* addAdmin("Grace", [], { signature: "-- \n{{staff}}, {{company}}" });
      const ticket = yield* open(id, yield* addDepartment("Desk"));
      yield* answer(admin, ticket.id, { message: "Dear {{name}}, {{ ticket }}: {{unknown}} `{{name}}`" });
      yield* answer(admin, ticket.id, { message: "For {{name}}", internal: true });
      const messages = Array.map((yield* staffView(admin, ticket.id)).replies, Struct.get("message"));
      assert.deepStrictEqual(Array.drop(messages, 1), [
        `Dear Ada \\*Lovelace\\*, ${ticket.number}: {{unknown}} \`{{name}}\`\n\n-- \nGrace, wsctl`,
        "For {{name}}",
      ]);
    }),
  );

  test.effect("leads whoever has answered to the ticket that waits longest", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const [desk, sales] = [yield* addDepartment("Desk"), yield* addDepartment("Sales")];
      const seller = yield* addAdmin("Mary", [sales]);
      const admin = yield* addAdmin("Grace");
      assert.isNull(yield* next(admin));
      const one = yield* open(id, desk);
      yield* TestClock.adjust("1 minute");
      const two = yield* open(id, sales);
      assert.strictEqual(yield* next(admin), one.id);
      assert.strictEqual(yield* next(seller), two.id);
      yield* answer(admin, one.id);
      assert.strictEqual(yield* next(admin), two.id);
    }),
  );

  test.effect("shows the latest message first if the operator wants that", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const ticket = yield* open(id, yield* addDepartment("Desk"));
      yield* reply(id, ticket.number);
      const messages = Effect.map(view(id, ticket.number), ({ replies }) => Array.map(replies, Struct.get("message")));
      const asWritten = yield* messages;
      yield* World.setRules({ latestMessageFirst: true });
      assert.deepStrictEqual(yield* messages, Array.reverse(asWritten));
    }),
  );

  test.effect("has the number that the operator wants, and never one that another ticket has or had", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const desk = yield* addDepartment("Desk");
      const opened = Effect.map(Effect.all([open(id, desk), open(id, desk)]), Array.map(Struct.get("number")));
      yield* World.setRules({ ticketNumbers: "HELP-{{year}}-{{number}}" });
      assert.deepStrictEqual(yield* opened, ["HELP-2025-1", "HELP-2025-2"]);
      yield* World.setRules({ ticketNumbers: "HELP-2025-3{{number}}" });
      assert.deepStrictEqual(yield* opened, ["HELP-2025-33", "HELP-2025-34"]);
      yield* World.setRules({ ticketNumbers: "HELP-2025-{{number}}" });
      yield* operation(Writer.use((writer) => writer.update(tables.counters).set({ last: 31 })));
      assert.deepStrictEqual(yield* opened, ["HELP-2025-32", "HELP-2025-35"]);
    }),
  );

  test.effect("is closed once, by the one who asked", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const ticket = yield* open(id, yield* addDepartment("Desk"));
      const close = World.onAccount(id, Support.asCustomer(Support.close(ticket.number)));
      yield* close;
      yield* close;
      assert.strictEqual(yield* status(ticket.id), "closed");
      const log = yield* Database.use(({ read }) => read.query.activities.findMany({ where: { customerId: id } }));
      assert.lengthOf(
        Array.filter(log, ({ activity }) => activity._tag === "TicketClosed"),
        1,
      );
    }),
  );

  test.effect("shows notes and their files to staff only", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const admin = yield* addAdmin("Grace");
      const ticket = yield* open(id, yield* addDepartment("Desk"));
      const note = withFiles(
        [upload("log.txt")],
        (files) => operation(Support.answer(ticket.id, { message: "A difficult one.", internal: true }, files)),
        "attachments",
      ).pipe(asAdmin(admin));
      assert.deepStrictEqual(yield* telling(note), []);
      assert.strictEqual(yield* status(ticket.id), "open");

      const seen = yield* view(id, ticket.number);
      assert.lengthOf(seen.replies, 1);
      yield* Schema.encodeEffect(TicketView)(seen);

      const { replies } = yield* staffView(admin, ticket.id);
      const [, { attachments, internal }] = yield* Schema.decodeUnknownEffect(
        Schema.Tuple([Schema.Unknown, Schema.toType(StaffTicketView.fields.replies.value)]),
      )(replies);
      assert.isTrue(internal);
      const file = yield* known(Effect.succeed(attachments[0]));
      const asCustomer = inquiry(ofAccount(id)(Support.asCustomer(Support.attachment(ticket.number, file.id))));
      assert.strictEqual(yield* answerOf(asCustomer), "NotFound");
      const asStaff = yield* inquiry(Support.staffAttachment(file.id)).pipe(asAdmin(admin));
      assert.strictEqual(asStaff.name, "log.txt");

      const log = yield* Database.use(({ read }) => read.query.activities.findMany({ where: { customerId: id } }));
      assert.notInclude(
        Array.map(log, ({ activity }) => activity._tag),
        "TicketNoted",
      );
    }),
  );

  test.effect("hides everything about the tickets of others", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer();
      const eve = yield* World.addCustomer("Eve");
      const admin = yield* addAdmin("Grace");
      const desk = yield* addDepartment("Desk");
      const ticket = yield* withFiles(
        [upload("a.txt")],
        (files) => World.onAccount(ada.id, Support.open({ ...question, departmentId: desk }, files)),
        "attachments",
      );
      yield* answer(admin, ticket.id);
      const [first, second] = (yield* view(ada.id, ticket.number)).replies;
      const file = yield* known(Effect.succeed(first?.attachments[0]));
      const answered = yield* known(Effect.succeed(second));

      const asEve = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
        answerOf(World.onAccount(eve.id, Support.asCustomer(effect)));
      const all = yield* Effect.all([
        asEve(Support.view(ticket.number)),
        asEve(Support.reply(ticket.number, { message: "Hello" }, [])),
        asEve(Support.close(ticket.number)),
        asEve(Filing.share(ticket.number, { copies: [Email.make("eve@example.com")] })),
        asEve(Support.rate(ticket.number, answered.id, false)),
        asEve(Support.attachment(ticket.number, file.id)),
      ]);
      assert.deepStrictEqual(Array.dedupe(all), ["NotFound"]);
      assert.lengthOf((yield* inquiry(ofAccount(eve.id)(Support.list()))).entries, 0);

      // A message of another ticket is not rated through one's own.
      const own = yield* open(eve.id, desk);
      assert.strictEqual(yield* asEve(Support.rate(own.number, answered.id, false)), "NotFound");
    }),
  );

  test.effect("takes a service of the customer only", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer();
      const eve = yield* World.addCustomer("Eve");
      const desk = yield* addDepartment("Desk");
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      yield* World.order(ada.id, { products: [World.cartProduct(product)] });
      const service = yield* Database.use(({ read }) => known(read.query.services.findFirst()));
      assert.strictEqual(yield* answerOf(open(eve.id, desk, service.id)), "NotFound");
      const { number } = yield* open(ada.id, desk, service.id);
      assert.deepStrictEqual((yield* view(ada.id, number)).service, {
        id: service.id,
        product: { en: "Plan 1" },
        domain: HostName.make("example.com"),
      });
    }),
  );

  test.effect("does not keep the key of a guest as it is given, and can take it from one ticket alone", () =>
    Effect.gen(function* () {
      const desk = yield* addDepartment("Desk");
      const [ticket, other] = [yield* openAsGuest(desk), yield* openAsGuest(desk)];
      const [key, otherKey] = yield* Effect.all([Effect.fromNullishOr(ticket.key), Effect.fromNullishOr(other.key)]);
      const row = yield* Database.use(({ read }) => read.query.tickets.findFirst({ where: { id: ticket.id } }));
      const mailed = yield* mailedKey(ticket.number);
      assert.notInclude(Inspectable.toStringUnknown(row), Redacted.value(key));
      assert.notInclude(Inspectable.toStringUnknown(row), Redacted.value(mailed));

      const another = Redacted.make("another");
      const accessKey = yield* Vault.use((vault) => vault.seal("ticket", another));
      yield* operation(
        Writer.use((writer) =>
          writer.update(tables.tickets).set({ accessKey, openerKey: null }).where(eq(tables.tickets.id, ticket.id)),
        ),
      );
      assert.strictEqual(yield* look(ticket.number, key), "NotFound");
      assert.strictEqual(yield* look(ticket.number, another), "done");
      assert.strictEqual(yield* look(other.number, otherKey), "done");
    }),
  );

  test.effect("lets a guest in with the key of the ticket and nothing else", () =>
    Effect.gen(function* () {
      const desk = yield* addDepartment("Desk");
      const { id: customer } = yield* World.addCustomer();
      const ticket = yield* openAsGuest(desk);
      const other = yield* openAsGuest(desk, { email: Email.make("eve@example.org") });
      const key = yield* known(Effect.succeed(ticket.key ?? undefined));
      const otherKey = yield* known(Effect.succeed(other.key ?? undefined));
      assert.strictEqual(yield* look(ticket.number, key), "done");
      assert.strictEqual(yield* look(ticket.number, otherKey), "NotFound");
      assert.strictEqual(yield* look(ticket.number, Redacted.make("")), "NotFound");
      const owned = yield* open(customer, desk);
      assert.strictEqual(yield* look(owned.number, key), "NotFound");
      assert.strictEqual(yield* answerOf(view(customer, ticket.number)), "NotFound");

      const admin = yield* addAdmin("Grace");
      assert.deepStrictEqual(yield* telling(answer(admin, ticket.id)), ["TicketReplied to grace@example.org"]);
      yield* operation(Support.asGuest(key)(Support.reply(ticket.number, { message: "Thank you" }, [])));
      assert.strictEqual(yield* status(ticket.id), "open");
    }),
  );

  test.effect("shows administrators the tickets of their departments", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const sales = yield* addDepartment("Sales");
      const desk = yield* addDepartment("Desk");
      const seller = yield* addAdmin("Mary", [sales]);
      const admin = yield* addAdmin("Grace");
      const { id: ticket } = yield* withFiles(
        [upload("a.txt")],
        (files) => World.onAccount(id, Support.open({ ...question, departmentId: desk }, files)),
        "attachments",
      );
      const forSales = yield* open(id, sales);
      const [first] = (yield* staffView(admin, ticket)).replies;
      const file = yield* known(Effect.succeed(first?.attachments[0]));
      const edit = {
        subject: "Help",
        serviceId: null,
        departmentId: sales,
        priority: "high",
        assigneeId: null,
        pinned: true,
        tags: [],
        closedBy: null,
        copies: [],
      } as const;
      const asSeller = <A, E, R>(effect: Effect.Effect<A, E, R>) => answerOf(effect.pipe(asAdmin(seller)));
      const all = yield* Effect.all([
        answerOf(staffView(seller, ticket)),
        answerOf(answer(seller, ticket)),
        asSeller(operation(Filing.edit(ticket, { ...edit, status: "open" }))),
        asSeller(inquiry(Support.staffAttachment(file.id))),
        // Whoever is not an administrator has no part in this at all.
        answerOf(inquiry(Support.staffView(ticket)).pipe(as({ _tag: "Guest", ip }))),
      ]);
      assert.deepStrictEqual(Array.dedupe(all), ["NotFound"]);

      assert.sameMembers(yield* pending(admin), [ticket, forSales.id]);
      assert.deepStrictEqual(yield* pending(seller), [forSales.id]);
      World.isWith(yield* inquiry(Support.counts).pipe(asAdmin(seller)), { waiting: 1, all: 1 });

      const held = yield* addStatus("With the maker", "held");
      yield* operation(Filing.edit(ticket, { ...edit, status: held })).pipe(asAdmin(admin));
      const moved = yield* staffView(seller, ticket);
      World.isWith(moved, { priority: "high", pinned: true, department: { en: "Sales" } });
      assert.deepStrictEqual(moved.status, { id: held, name: { en: "With the maker" }, hue: null, meaning: "held" });
      yield* Schema.encodeEffect(StaffTicketView)(moved);
    }),
  );

  test.effect("takes tickets of visitors only where they are offered", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const desk = yield* addDepartment("Desk", { customersOnly: true });
      const hidden = yield* addDepartment("Hidden", { hidden: true });
      assert.strictEqual(yield* answerOf(openAsGuest(desk)), "department_closed");
      assert.strictEqual(yield* answerOf(openAsGuest(hidden)), "department_closed");
      assert.strictEqual(yield* answerOf(open(id, hidden)), "department_closed");
      assert.strictEqual(yield* answerOf(open(id, desk)), "done");
      const choices = yield* Effect.all([
        inquiry(Support.departmentChoices("guest")),
        inquiry(Support.departmentChoices("customer")),
      ]);
      assert.deepStrictEqual(choices, [
        [],
        [{ id: desk, name: { en: "Desk" }, description: {}, fields: [], answersBy: null }],
      ]);
    }),
  );

  test.effect("is opened by staff to ask something, and then waits for the customer", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const desk = yield* addDepartment("Desk");
      const admin = yield* addAdmin("Grace");
      const ticket = yield* World.onAccount(id, Support.openFor({ ...question, departmentId: desk }, [])).pipe(
        asAdmin(admin),
      );
      assert.deepStrictEqual(yield* told, ["TicketReplied to Customer"]);
      assert.strictEqual(yield* status(ticket.id), "answered");
      assert.strictEqual((yield* view(id, ticket.number)).replies[0]?.name, "Grace");
    }),
  );

  test.effect("answers the contact who asked, and everyone once", () =>
    Effect.gen(function* () {
      const customer = yield* World.addCustomer();
      const desk = yield* addDepartment("Desk");
      const admin = yield* addAdmin("Grace");
      const contact = yield* addMember(customer.id, { language: "fr" });
      const informed = yield* addContact(customer.id, {
        email: Email.make("informed@example.com"),
        copies: ["support"],
      });
      const ticket = yield* open(customer.id, desk).pipe(
        as({ _tag: "User", id: contact.userId, contactId: contact.id, ip }),
      );
      assert.deepStrictEqual(yield* told, [
        "TicketOpened to Customer",
        "TicketOpened to contact@example.com",
        "StaffTicket to Staff",
      ]);
      const seen = yield* staffView(admin, ticket.id);
      World.isWith(seen, { language: "fr" });
      assert.strictEqual(seen.replies[0]?.name, "Charles Babbage");

      const colleague = Email.make("colleague@example.net");
      const { departmentId, pinned, priority, subject } = seen;
      const copies = [colleague, customer.email, informed.email, contact.email];
      yield* operation(
        Filing.edit(ticket.id, {
          departmentId,
          pinned,
          tags: [],
          closedBy: null,
          priority,
          subject,
          serviceId: null,
          status: "open",
          assigneeId: admin,
          copies,
        }),
      ).pipe(asAdmin(admin));
      assert.deepStrictEqual(yield* telling(answer(admin, ticket.id)), [
        "TicketReplied to Customer",
        "TicketReplied to contact@example.com colleague@example.net",
      ]);
    }),
  );

  test.effect("stops to confirm tickets if someone opens many", () =>
    Effect.gen(function* () {
      const desk = yield* addDepartment("Desk");
      yield* Effect.replicateEffect(openAsGuest(desk), 7);
      const confirmed = Array.filter(yield* told, (message) => message === "TicketOpened to grace@example.org");
      assert.lengthOf(confirmed, 5);
      assert.deepStrictEqual(yield* telling(openAsGuest(desk, { email: Email.make("eve@example.org") })), [
        "TicketOpened to eve@example.org",
        "StaffTicket to Staff",
      ]);
      yield* World.setDay("2025-01-16");
      assert.lengthOf(yield* telling(openAsGuest(desk)), 2);
    }),
  );

  test.effect("has answers of staff rated, and nothing else", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const admin = yield* addAdmin("Grace");
      const ticket = yield* open(id, yield* addDepartment("Desk"));
      yield* answer(admin, ticket.id);
      yield* answer(admin, ticket.id, { internal: true });
      const { replies } = yield* staffView(admin, ticket.id);
      const results = yield* Effect.forEach(replies, (message) =>
        answerOf(World.onAccount(id, Support.asCustomer(Support.rate(ticket.number, message.id, true)))),
      );
      assert.deepStrictEqual(results, ["NotFound", "done", "NotFound"]);
      const said = Effect.map(view(id, ticket.number), ({ replies: seen }) => Array.map(seen, Struct.get("isUseful")));
      assert.deepStrictEqual(yield* said, [null, true]);
      const answered = replies[1];
      if (answered === undefined) return;
      yield* World.onAccount(id, Support.asCustomer(Support.rate(ticket.number, answered.id, null)));
      assert.deepStrictEqual(yield* said, [null, null]);
    }),
  );

  test.effect("tells whoever asked what became of a ticket, and nothing that staff do among themselves", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const desk = yield* addDepartment("Desk");
      const domains = yield* addDepartment("Domains");
      const admin = yield* addAdmin("Grace");
      const owner = yield* World.ownerOf(id);
      const asOwner = as({ ...owner, contactId: null, ip: "192.0.2.7" });
      const ticket = yield* open(id, desk).pipe(asOwner);
      const other = yield* open(id, desk).pipe(asOwner);
      const change = (values: TicketEditInput) => operation(Filing.edit(ticket.id, values)).pipe(asAdmin(admin));
      const close = World.onAccount(id, Support.asCustomer(Support.close(ticket.number))).pipe(asOwner);
      const reopen = World.onAccount(id, Support.asCustomer(Support.reopen(ticket.number))).pipe(asOwner);
      yield* change({ priority: "high", tags: [Tag.make("dns")], pinned: true });
      yield* change({ departmentId: domains });
      yield* answer(admin, ticket.id, { internal: true, message: "Not now" });
      yield* answer(admin, ticket.id);
      yield* operation(Filing.merge({ tickets: [ticket.id, other.id] })).pipe(asAdmin(admin));
      yield* close;
      yield* reopen;
      // One that is open already stays as it is.
      yield* reopen;
      yield* change({ status: "closed" });

      const { marks, status: now } = yield* view(id, ticket.number);
      assert.strictEqual(now.meaning, "done");
      assert.deepStrictEqual(
        Array.map(marks, ({ by, step }) => [by.name, step]),
        [
          ["Grace", { _tag: "Closed" }],
          ["Ada Lovelace", { _tag: "Reopened" }],
          ["Ada Lovelace", { _tag: "Closed" }],
          ["Grace", { _tag: "Merged", numbers: [other.number] }],
          ["Grace", { _tag: "Assigned", name: "Grace" }],
          ["Grace", { _tag: "Moved", department: { en: "Domains" } }],
          ["Ada Lovelace", { _tag: "Opened" }],
        ],
      );
    }),
  );

  test.effect("offers a customer the departments, the services and the years that their tickets have", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const eve = yield* World.addCustomer("Eve");
      const desk = yield* addDepartment("Desk");
      const sales = yield* addDepartment("Sales");
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { id: mine } = yield* World.running(id, plan);
      const { id: theirs } = yield* World.running(eve.id, plan);
      const ask = (of: CustomerId, values: Partial<TicketInput>) =>
        World.onAccount(of, Support.open({ ...question, departmentId: desk, ...values }, []));
      yield* ask(id, { subject: "Mail", serviceId: mine });
      yield* ask(eve.id, { subject: "Shop", serviceId: theirs });
      yield* World.setDay("2026-02-01");
      yield* ask(id, { subject: "Price", departmentId: sales });

      const offered = yield* inquiry(ofAccount(id)(Support.summary({})));
      assert.deepStrictEqual(
        Array.map(offered.departments, ({ id: department }) => department),
        [desk, sales],
      );
      assert.deepStrictEqual(
        Array.map(offered.services, ({ id: service }) => service),
        [mine],
      );
      assert.deepStrictEqual(offered.years, ["2026", "2025"]);
      const found = (filter: OwnTicketFilter) =>
        Effect.map(inquiry(ofAccount(id)(Support.list(filter))), ({ entries }) =>
          Array.map(entries, ({ service, subject }) => [subject, service?.id ?? null]),
        );
      assert.deepStrictEqual(yield* found({ department: sales }), [["Price", null]]);
      assert.deepStrictEqual(yield* found({ service: mine }), [["Mail", mine]]);
      assert.deepStrictEqual(yield* found({ year: "2025" }), [["Mail", mine]]);
      assert.deepStrictEqual(yield* found({ service: theirs }), []);
      const { counts } = yield* inquiry(ofAccount(id)(Support.summary({ department: sales })));
      assert.deepStrictEqual(counts, { yours: 0, open: 1, closed: 0 });
    }),
  );

  test.effect("lists tickets in parts and finds them by what is known of them", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ada Lovelace");
      const desk = yield* addDepartment("Desk");
      const admin = yield* addAdmin("Grace");
      const now = yield* DateTime.now;
      yield* operation(
        Writer.use((writer) =>
          writer.insert(tables.tickets).values(
            Array.map(Array.take(numbers, 52), (number, index) => ({
              number,
              subject: `Question ${index} of 100%`,
              source: "web" as const,
              customerId: id,
              departmentId: desk,
              copies: [],
              language: "en" as const,
              // The last ones wait for the customer.
              status: index < 49 ? ("open" as const) : ("answered" as const),
              // Two of them were answered last at the same time.
              lastReplyAt: DateTime.subtractDuration(now, Duration.minutes(Math.floor(index / 2))),
            })),
          ),
        ),
      );
      const part = (before?: TicketId) => inquiry(ofAccount(id)(Support.list(before === undefined ? {} : { before })));
      const one = yield* part();
      assert.lengthOf(one.entries, 50);
      assert.isFalse(one.isLast);
      const two = yield* part(one.entries.at(-1)?.id);
      assert.isTrue(two.isLast);
      const both = [...one.entries, ...two.entries];
      assert.lengthOf(Array.dedupe(Array.map(both, Struct.get("id"))), 52);
      assert.deepStrictEqual(
        Array.map(Array.take(both, 4), ({ subject }) => subject),
        ["Question 49 of 100%", "Question 50 of 100%", "Question 51 of 100%", "Question 0 of 100%"],
      );

      yield* openAsGuest(desk);
      const found = (search: string) =>
        Effect.map(inquiry(Support.staffList({ search })).pipe(asAdmin(admin)), ({ entries }) => entries.length);
      const expected = { "question 51": 1, "0%": 50, "100_": 0, nbv: 1, LOVELACE: 50, "grace@": 1, hopper: 1, "": 50 };
      const results = yield* Effect.forEach(Struct.keys(expected), found);
      assert.deepStrictEqual(results, Record.values(expected));
    }),
  );

  test.effect("shows customers first what waits for them, and finds what was said to them", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const eve = yield* World.addCustomer("Eve");
      const desk = yield* addDepartment("Desk");
      const admin = yield* addAdmin("Grace");
      const ask = (subject: string, of = id) =>
        TestClock.adjust("1 minute").pipe(
          Effect.andThen(World.onAccount(of, Support.open({ ...question, subject, departmentId: desk }, []))),
        );
      const mailbox = yield* ask("Mailbox");
      const domain = yield* ask("Domain");
      const closed = yield* ask("Invoice");
      const other = yield* ask("Certificate", eve.id);
      yield* answer(admin, mailbox.id, { message: "Your quota was too small. Is it ﾌﾙ now?" });
      yield* answer(admin, domain.id, { message: "Ask the reseller", internal: true });
      yield* answer(admin, other.id, { message: "The quota of Eve" });
      yield* World.onAccount(id, Support.asCustomer(Support.close(closed.number)));

      const subjects = (filter: OwnTicketFilter = {}) =>
        Effect.map(inquiry(ofAccount(id)(Support.list(filter))), ({ entries }) =>
          Array.map(entries, ({ subject }) => subject),
        );
      const count = (search?: string) =>
        Effect.map(
          inquiry(ofAccount(id)(Support.summary(search === undefined ? {} : { search }))),
          Struct.get("counts"),
        );
      assert.deepStrictEqual(yield* subjects(), ["Mailbox", "Invoice", "Domain"]);
      assert.deepStrictEqual(yield* count(), { yours: 1, open: 1, closed: 1 });
      assert.deepStrictEqual(yield* subjects({ turn: "yours" }), ["Mailbox"]);
      assert.deepStrictEqual(yield* subjects({ turn: "open" }), ["Domain"]);
      assert.deepStrictEqual(yield* subjects({ turn: "closed" }), ["Invoice"]);
      assert.deepStrictEqual(yield* subjects({ turn: "pending" }), ["Mailbox", "Domain"]);

      // One word may be in the subject and another in an answer.
      const expected = {
        QUOTA: ["Mailbox"],
        "mailbox quota": ["Mailbox"],
        フル: ["Mailbox"],
        "quota domain": [],
        eve: [],
        reseller: [],
        "100%": [],
        " ": ["Mailbox", "Invoice", "Domain"],
        [domain.number]: ["Domain"],
      };
      const found = yield* Effect.forEach(Struct.keys(expected), (search) => subjects({ search }));
      assert.deepStrictEqual(found, Record.values(expected));
      assert.deepStrictEqual(yield* count("quota"), { yours: 1, open: 0, closed: 0 });
      assert.deepStrictEqual(yield* subjects({ search: "quota", turn: "open" }), []);

      // The number that a ticket had leads to the one that it has become a part of.
      yield* operation(Filing.merge({ tickets: [mailbox.id, domain.id] })).pipe(asAdmin(admin));
      assert.deepStrictEqual(yield* subjects({ search: domain.number }), ["Mailbox"]);
    }),
  );

  test.effect("sends the answers also to whom the customer names, once staff have written", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const desk = yield* addDepartment("Desk");
      const admin = yield* addAdmin("Grace");
      const { id: ticketId, number } = yield* open(id, desk);
      const bo = Email.make("bo@example.net");
      const owner = yield* World.ownerOf(id);
      const asOwner = as({ ...owner, contactId: null, ip: "192.0.2.7" });
      assert.deepStrictEqual(yield* telling(share(id, number, bo).pipe(asOwner)), []);
      assert.deepStrictEqual((yield* view(id, number)).copies, [{ email: bo, name: null, source: "customer" }]);
      assert.deepStrictEqual(yield* telling(answer(admin, ticketId)), [
        "TicketReplied to Customer",
        "TicketReplied to bo@example.net",
      ]);
      const { events } = yield* staffView(admin, ticketId);
      assert.deepStrictEqual(
        Array.flatMap(events, ({ activity, actor }) =>
          activity._tag === "TicketEdited"
            ? Array.map(activity.changes, ({ field, to }) => ({ actor, field, to }))
            : [],
        ),
        [
          // Whoever answers first looks after it.
          { actor: "admin", field: "assignee", to: "Grace" },
          { actor: "customer", field: "copies", to: bo },
        ],
      );
      yield* share(id, number);
      assert.deepStrictEqual(yield* telling(answer(admin, ticketId)), ["TicketReplied to Customer"]);
    }),
  );

  test.effect("knows of everybody who gets copies who has named them", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const desk = yield* addDepartment("Desk");
      const admin = yield* addAdmin("Grace");
      const { id: ticketId, number } = yield* open(id, desk);
      const [bo, cleo, dan] = [
        Email.make("bo@example.net"),
        Email.make("cleo@example.net"),
        Email.make("dan@example.net"),
      ] as const;
      const sources = Effect.map(view(id, number), ({ copies }) =>
        Array.map(copies, ({ email, source }) => [email, source]),
      );
      yield* share(id, number, bo);
      yield* operation(Filing.edit(ticketId, { copies: [bo, cleo] })).pipe(asAdmin(admin));
      // Whoever was there already stays as they were named, whoever saves the list.
      yield* share(id, number, dan, cleo, bo);
      assert.deepStrictEqual(yield* sources, [
        [dan, "customer"],
        [cleo, "staff"],
        [bo, "customer"],
      ]);
      // A contact is shown as one, also if they became it later.
      yield* addContact(id, { email: cleo });
      assert.deepStrictEqual(yield* sources, [
        [dan, "customer"],
        [cleo, "contact"],
        [bo, "customer"],
      ]);
      // As many others as there can be take the place of all who were there.
      const [before, after] = Array.splitAt(
        Array.makeBy(40, (index) => Email.make(`${index}@example.net`)),
        20,
      );
      yield* share(id, number, ...before);
      yield* share(id, number, ...after);
      assert.deepStrictEqual(
        yield* sources,
        Array.map(after, (email) => [email, "customer"]),
      );
    }),
  );

  test.effect("goes to the department that takes the place of another, with its staff", () =>
    Effect.gen(function* () {
      const desk = yield* addDepartment("Desk");
      const sales = yield* addDepartment("Sales");
      const billing = yield* addDepartment("Billing");
      yield* openAsGuest(sales);
      yield* openAsGuest(billing);
      const admin = yield* addAdmin("Grace", [sales]);
      World.isWith(yield* inquiry(Support.departmentUses(sales)), { open: 1, staff: 1, tickets: 1 });
      const remove = (successor: typeof desk) => operation(Support.removeDepartment(sales, { successor }));
      assert.strictEqual(yield* answerOf(remove(sales)), "in_use");
      yield* remove(desk);
      const list = yield* inquiry(Support.departmentList);
      assert.deepStrictEqual(
        Array.map(list, ({ id, staff }) => [id, staff]),
        [
          [desk, [{ id: admin, name: "Grace" }]],
          [billing, []],
        ],
      );
      // Whoever has lost their only department would see the tickets of all of them.
      const { entries } = yield* inquiry(Support.staffList({})).pipe(asAdmin(admin));
      assert.lengthOf(entries, 1);
      assert.deepStrictEqual(yield* stored, []);
    }),
  );
});
