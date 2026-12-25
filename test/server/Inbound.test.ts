import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, Exit, Fiber, pipe, Record, Runtime, Schema, Stream, String, Struct } from "effect";
import { Base64 } from "effect/encoding";

import type { AdminId, DepartmentId, IncomingMailId } from "#domain/Ids";
import type { TicketFromMail } from "#domain/Incoming";
import { ticketTag } from "#domain/Support";
import { Email, HostName } from "#domain/Text";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Inbound from "#server/Inbound";
import * as Incoming from "#server/Incoming";
import { inquiry, known, operation } from "#server/Operation";
import * as Support from "#server/Support";

import {
  addAdmin,
  addContact,
  addDepartment,
  addMember,
  answerOf,
  asAdmin,
  open,
  share,
  stored,
  telling,
} from "../support/desk.ts";
import * as World from "../support/world.ts";

const desk = Email.make("support@host.example");
const ada = Email.make("ada@example.com");
const grace = "Grace Hopper <Grace@Example.org>";

const encoder = new TextEncoder();

/** A message with these headers, besides the ones that each has. */
const letter = (headers: Readonly<Record<string, string>>, body = "Nothing arrives.") =>
  pipe(
    { From: grace, To: desk, Subject: "No mail", ...headers },
    Record.toEntries,
    Array.map(([name, value]) => `${name}: ${value}`),
    (lines) => encoder.encode(Array.join([...lines, "", body], "\r\n")),
  );

const receive = (bytes: Uint8Array) => Inbound.forMailServers(Inbound.receive(Stream.succeed(bytes)));

/** How the mail server sees it. */
const outcome = (bytes: Uint8Array) =>
  Effect.match(receive(bytes), {
    onFailure: (error): string => ("reason" in error ? error.reason : error._tag),
    onSuccess: () => "done",
  });

const all = Database.use(({ read }) =>
  read.query.tickets.findMany({
    orderBy: { id: "asc" },
    with: { replies: { orderBy: { id: "asc" }, with: { attachments: { orderBy: { id: "asc" } } } } },
  }),
);

/** The ticket that was opened last. */
const last = Effect.flatMap(all, (tickets) => known(Effect.succeed(tickets.at(-1))));
const lastMessage = Effect.flatMap(last, ({ replies }) => known(Effect.succeed(replies.at(-1))));

/** The mail that came in last, as staff read it. */
const newest = Effect.gen(function* () {
  const { entries } = yield* inquiry(Incoming.list({}));
  const { id } = yield* known(Effect.succeed(entries[0]));
  return (yield* inquiry(Incoming.view(id))).entry;
});

/** What becomes the subject and the message of a ticket. */
const textsOf = Effect.fnUntraced(function* (bytes: Uint8Array) {
  yield* receive(bytes);
  const { replies, subject } = yield* last;
  return [subject, replies[0]?.message];
});

const languageOf = Effect.fnUntraced(function* (headers: Readonly<Record<string, string>>) {
  yield* receive(letter(headers));
  return (yield* last).language;
});

/** A message of several parts, each of which has its own headers. */
const parts = (headers: Readonly<Record<string, string>>, ...bodies: ReadonlyArray<string>) =>
  letter(
    { "Content-Type": "multipart/mixed; boundary=frontier", ...headers },
    `${Array.join(
      Array.map(bodies, (body) => `--frontier\r\n${body}\r\n`),
      "",
    )}--frontier--\r\n`,
  );

const plain = "Content-Type: text/plain\r\n\r\nSee the file.";
const attached = (name: string, content = "content") =>
  `Content-Type: application/octet-stream\r\nContent-Disposition: attachment; filename="${name}"\r\nContent-Transfer-Encoding: base64\r\n\r\n${Base64.encode(content)}`;

layer(World.layer, { buildPerTest: true })("Inbound", (test) => {
  test.effect("opens a ticket of a guest in the department that the message was sent to", () =>
    Effect.gen(function* () {
      yield* addDepartment("Sales", { email: Email.make("sales@host.example") });
      const department = yield* addDepartment("Desk", { email: desk, hidden: true });
      const ordered = yield* telling(
        receive(letter({ To: '"Old list" <old@host.example>', "Delivered-To": "Support@Host.Example" })),
      );
      assert.deepStrictEqual(ordered, ["TicketOpened to grace@example.org", "StaffTicket to Staff"]);
      const ticket = yield* last;
      World.isWith(ticket, {
        departmentId: department,
        guestName: "Grace Hopper",
        guestEmail: "grace@example.org",
        subject: "No mail",
        status: "open",
        language: "en",
      });
      assert.strictEqual(ticket.replies[0]?.message, "Nothing arrives.");
    }),
  );

  test.effect("holds what somebody writes about a website that they do not get to", () =>
    Effect.gen(function* () {
      const department = yield* addDepartment("Desk", { email: desk });
      const { id: customerId } = yield* World.addCustomer();
      const { number } = yield* open(customerId, department);
      const website = HostName.make("one.com");
      yield* addMember(customerId, {
        email: Email.make("grace@example.org"),
        rights: { ...World.rightsTo("support"), website },
      });
      const written = Database.use(({ read }) =>
        read.query.ticketReplies.findMany({ where: { ticket: { number } }, orderBy: { id: "asc" } }),
      );
      const before = (yield* written).length;
      yield* receive(letter({ Subject: `Re: [${number}] No mail` }));
      assert.lengthOf(yield* written, before);
    }),
  );

  test.effect("knows customers, and contacts who may ask for support", () =>
    Effect.gen(function* () {
      yield* addDepartment("Desk", { email: desk, customersOnly: true });
      const customer = yield* World.addCustomer("Ada", { email: ada });
      const contact = yield* addMember(customer.id, { email: Email.make("grace@example.org"), language: "fr" });
      // Somebody has entered this address, and would read what its holder writes to others.
      yield* addContact(customer.id, { email: Email.make("charles@example.org"), rights: World.rightsTo("support") });
      yield* receive(letter({ From: "charles@example.org" }));
      World.isWith(yield* last, { customerId: null, guestEmail: "charles@example.org" });
      yield* receive(letter({ From: ada }));
      World.isWith(yield* last, { customerId: customer.id, contactId: null, guestEmail: null });
      yield* receive(letter({}));
      World.isWith(yield* last, { customerId: customer.id, contactId: contact.id, language: "fr" });
      yield* operation(
        Writer.use((writer) =>
          writer
            .update(tables.contacts)
            .set({ rights: World.rightsTo("billing") })
            .where(eq(tables.contacts.id, contact.id)),
        ),
      );
      assert.strictEqual(yield* outcome(letter({})), "customers_only");
      assert.lengthOf(yield* all, 3);
    }),
  );

  test.effect("opens no ticket for a department that takes new ones only on the pages, but adds answers", () =>
    Effect.gen(function* () {
      const departmentId = yield* addDepartment("Desk", { email: desk });
      yield* receive(letter({}));
      const { number } = yield* last;
      yield* operation(
        Writer.use((writer) =>
          writer.update(tables.departments).set({ opensByMail: false }).where(eq(tables.departments.id, departmentId)),
        ),
      );
      assert.strictEqual(yield* outcome(letter({ Subject: "Another one" })), "replies_only");
      assert.strictEqual(yield* outcome(letter({ Subject: `Re: ${ticketTag(number)} No mail` }, "Still down")), "done");
      assert.lengthOf(yield* all, 1);
      World.isWith(yield* lastMessage, { message: "Still down" });
    }),
  );

  test.effect("adds to a ticket what its members answer, and only what they do", () =>
    Effect.gen(function* () {
      yield* addDepartment("Desk", { email: desk });
      const customer = yield* World.addCustomer("Ada", { email: ada });
      yield* receive(letter({ From: ada }));
      const { number } = yield* last;
      yield* share(customer.id, number, Email.make("colleague@example.net"));
      yield* World.onAccount(customer.id, Support.asCustomer(Support.close(number)));
      const Subject = `Re: ${ticketTag(number)} No mail`;
      yield* receive(letter({ From: ada, Subject }, "Me"));
      yield* receive(letter({ From: "colleague@example.net", Subject }, "My colleague"));
      yield* receive(letter({ From: "eve@example.org", Subject }, "A stranger"));

      const [own, ...others] = yield* all;
      assert.deepStrictEqual(others, []);
      World.isWith(own, { status: "customer_reply", customerId: customer.id });
      assert.deepStrictEqual(
        Array.map(own?.replies ?? [], ({ author, held, message, sender }) => [author, sender, held, message]),
        [
          ["customer", null, false, "Nothing arrives."],
          ["customer", null, false, "Me"],
          ["guest", "colleague@example.net", false, "My colleague"],
          ["guest", "eve@example.org", true, "A stranger"],
        ],
      );
    }),
  );

  test.effect("does not answer programs", () =>
    Effect.gen(function* () {
      yield* addDepartment("Desk", { email: desk });
      yield* World.setRules({ companyEmail: "billing@host.example" });
      const automatic: ReadonlyArray<Readonly<Record<string, string>>> = [
        { "Auto-Submitted": "auto-replied" },
        { "Auto-Submitted": "auto-generated (rejected)" },
        { Precedence: "bulk" },
        { Precedence: "List" },
        { "Return-Path": "<>" },
        { "Content-Type": "multipart/report; boundary=x" },
        { From: desk },
        { From: "wsctl <billing@host.example>" },
      ];
      const results = yield* Effect.forEach(automatic, (headers) => outcome(letter(headers)));
      assert.deepStrictEqual(Array.dedupe(results), ["done"]);
      assert.lengthOf(yield* all, 0);
      yield* receive(letter({ "Auto-Submitted": "no", "Return-Path": "<grace@example.org>" }));
      assert.lengthOf(yield* all, 1);
    }),
  );

  test.effect("takes the files that the operator accepts, and the message without the others", () =>
    Effect.gen(function* () {
      yield* addDepartment("Desk", { email: desk });
      yield* World.setRules({ attachmentMegabytes: 1, attachmentTypes: [".png", ".txt"] });
      const large = attached("large.png", String.repeat(1024 * 1024 + 1)("x"));
      const many = Array.makeBy(12, (index) => attached(`${index}.txt`));
      yield* receive(parts({}, plain, attached("run.exe"), large, attached("../../shot.png"), ...many));
      const { attachments, message } = yield* lastMessage;
      assert.strictEqual(message, "See the file.");
      assert.deepStrictEqual(
        Array.map(attachments, ({ name }) => name),
        ["shot.png", ...Array.makeBy(9, (index) => `${index}.txt`)],
      );
      assert.lengthOf(yield* stored, 10);
      // Nothing is left of a message that has no place.
      assert.strictEqual(
        yield* outcome(parts({ To: "nobody@host.example" }, plain, attached("a.txt"))),
        "no_department",
      );
      assert.lengthOf(yield* stored, 10);
    }),
  );

  test.effect("reads the text of HTML, and nothing that a browser would run", () =>
    Effect.gen(function* () {
      yield* addDepartment("Desk", { email: desk });
      const html =
        "<html><head><style>p{color:red}</style><script>alert(1)</script></head><body><p>Hello &amp; good day</p><p>1 &lt; 2 – grüße 你好</p></body></html>";
      yield* receive(letter({ "Content-Type": "text/html; charset=utf-8" }, html));
      const { message } = yield* lastMessage;
      assert.include(message, "Hello & good day");
      assert.include(message, "1 < 2 – grüße 你好");
      assert.notInclude(message, "alert");
      assert.notInclude(message, "color");
      assert.notInclude(message, "<p>");
    }),
  );

  test.effect("makes do with what a message has", () =>
    Effect.gen(function* () {
      yield* addDepartment("Desk", { email: desk });
      assert.deepStrictEqual(yield* textsOf(letter({ Subject: "" }, "One\r\nTwo\0")), ["One", "One\nTwo"]);
      assert.deepStrictEqual(yield* textsOf(letter({ Subject: "Call me" }, " ")), ["Call me", "Call me"]);
      assert.deepStrictEqual(yield* textsOf(parts({ Subject: "" }, attached("a.txt"))), ["a.txt", "a.txt"]);
      const long = yield* textsOf(letter({ Subject: String.repeat(1000)("é ") }, String.repeat(200_000)("a")));
      assert.isAtMost(long[0]?.length ?? 0, 250);
      assert.lengthOf(long[1] ?? "", 100_000);
      assert.strictEqual(yield* outcome(letter({ Subject: "" }, "")), "empty");
    }),
  );

  test.effect("speaks the language that a guest reads, or else that of the operator", () =>
    Effect.gen(function* () {
      yield* addDepartment("Desk", { email: desk });
      yield* World.setRules({ language: "de" });
      assert.strictEqual(yield* languageOf({ "Content-Language": "zh-TW" }), "zh-Hant");
      assert.strictEqual(
        yield* languageOf({ "Accept-Language": "fr-CA, en;q=0.5", "Content-Language": "en-US" }),
        "fr",
      );
      assert.strictEqual(yield* languageOf({}), "de");
      assert.strictEqual(yield* languageOf({ "Content-Language": "it" }), "de");
    }),
  );

  test.effect("is not kept busy by a mail that names languages without end", () =>
    Effect.gen(function* () {
      yield* addDepartment("Desk", { email: desk });
      const letters = String.split("")("abcdefghijklmnopqrstuvwxyz");
      const pairs = Array.cartesianWith(letters, letters, String.concat);
      const some = Array.take(pairs, 200);
      const tags = Array.cartesianWith(pairs, some, (language, region) => `${language}-${region}`);
      const before = performance.now();
      assert.strictEqual(yield* languageOf({ "Accept-Language": Array.join(["fr", ...tags], ",") }), "fr");
      assert.isBelow(performance.now() - before, 3000);
    }),
  );

  test.effect("tells a message that is never accepted from one that can come again", () =>
    Effect.gen(function* () {
      yield* addDepartment("Desk", { email: desk });
      assert.strictEqual(yield* outcome(letter({ From: "undisclosed" })), "no_sender");
      assert.strictEqual(yield* outcome(letter({ To: "nobody@host.example" })), "no_department");
      const endless = Stream.forever(Stream.succeed(new Uint8Array(1024 * 1024)));
      const tooLarge = yield* Effect.flip(Inbound.forMailServers(Inbound.receive(endless)));
      assert.strictEqual(Runtime.getErrorExitCode(tooLarge), 65);

      const broken = yield* Effect.flip(Inbound.forMailServers(Inbound.receive(Stream.fail("the pipe is closed"))));
      assert.isTrue(Schema.is(Inbound.Postponed)(broken));
      assert.strictEqual(Runtime.getErrorExitCode(broken), 75);

      const stopped = yield* Effect.forkChild(Inbound.forMailServers(Inbound.receive(Stream.never)), {
        startImmediately: true,
      });
      assert.isTrue(Exit.hasInterrupts(yield* Effect.andThen(Fiber.interrupt(stopped), Fiber.await(stopped))));
    }),
  );

  test.effect("asks the mail server to wait if the message cannot be stored", () =>
    Effect.gen(function* () {
      yield* addDepartment("Desk", { email: desk });
      const database = yield* Database;
      const broken = Effect.provideService(outcome(parts({}, plain, attached("a.txt"))), Database, {
        ...database,
        transaction: () => Effect.die("The database is gone."),
      });
      assert.strictEqual(yield* broken, "Postponed");
      assert.lengthOf(yield* stored, 0);
    }),
  );

  test.effect("makes a ticket of a mail that nobody got to read, for whoever staff say that it is from", () =>
    Effect.gen(function* () {
      const departmentId = yield* addDepartment("Desk", { email: desk, customersOnly: true });
      const { id: customerId } = yield* World.addCustomer("Ada", { email: ada });
      const colleague = yield* addAdmin("Bea");
      const reader = yield* addAdmin("Cy");
      const usual = { departmentId, assigneeId: colleague, priority: "high" } as const;
      const take = (id: IncomingMailId, asker: TicketFromMail["asker"]) =>
        operation(Inbound.openFrom(id, { ...usual, asker })).pipe(asAdmin(reader));

      // As a contact, whose further mails get in by themselves.
      assert.strictEqual(yield* outcome(letter({}, "<b>Friday</b>")), "customers_only");
      const first = yield* newest;
      assert.isEmpty(first.accounts);
      const keeping = { _tag: "Customer", id: customerId, keepsSender: true } as const;
      const ordered = yield* telling(take(first.id, keeping));
      assert.include(ordered, "StaffAssignment to Colleague");
      const ticket = yield* last;
      World.isWith(ticket, {
        customerId,
        departmentId,
        subject: "No mail",
        priority: "high",
        assigneeId: colleague,
        source: "mail",
      });
      // What a stranger writes is never markup, whoever has let it in.
      World.isWith(ticket.replies[0], { author: "customer", message: "<b>Friday</b>", notation: "plain" });
      const contact = yield* known(
        Database.use(({ read }) => read.query.contacts.findFirst({ where: { customerId } })),
      );
      World.isWith(contact, { email: "grace@example.org", name: "Grace Hopper", rights: null });
      assert.strictEqual(ticket.contactId, contact.id);
      assert.strictEqual(yield* outcome(letter({ Subject: `Re: ${ticketTag(ticket.number)}` }, "Thanks")), "done");
      World.isWith(yield* lastMessage, { message: "Thanks", held: false });
      World.isWith((yield* inquiry(Incoming.view(first.id))).entry, {
        outcome: "opened",
        reason: null,
        accounts: [],
        ticket: { id: ticket.id, number: ticket.number },
      });
      // Nobody makes another ticket of the same mail.
      assert.strictEqual(yield* answerOf(take(first.id, keeping)), "NotFound");

      // Known by now, and still not somebody who may open a ticket by mail.
      assert.strictEqual(yield* outcome(letter({ Subject: "Another one" })), "customers_only");
      const second = yield* newest;
      assert.deepStrictEqual(Array.map(second.accounts, Struct.get("id")), [customerId]);
      yield* take(second.id, keeping);
      World.isWith(yield* last, { contactId: contact.id });

      // For the account, without becoming a part of it.
      yield* outcome(letter({ From: "Eve <eve@example.org>" }));
      yield* take((yield* newest).id, { ...keeping, keepsSender: false });
      const third = yield* last;
      World.isWith(third, { customerId, contactId: null });
      World.isWith(third.replies[0], { author: "guest", sender: "eve@example.org" });
      assert.deepStrictEqual(Array.map(third.copies, Struct.get("email")), ["eve@example.org"]);
      assert.lengthOf(yield* Database.use(({ read }) => read.query.contacts.findMany()), 1);

      // As a guest.
      yield* outcome(letter({ From: "Eve <eve@example.org>", Subject: "A quote" }));
      yield* take((yield* newest).id, { _tag: "Guest" });
      World.isWith(yield* last, { customerId: null, guestName: "Eve", guestEmail: "eve@example.org" });
      const activities = yield* Database.use(({ read }) => read.query.activities.findMany());
      const admitted = Array.filter(activities, ({ activity }) => activity._tag === "TicketMailAdmitted");
      assert.deepStrictEqual(Array.map(admitted, Struct.get("actorId")), [reader, reader, reader, reader]);

      // Nothing can be made of what has no sender.
      assert.strictEqual(yield* outcome(letter({ From: "undisclosed" })), "no_sender");
      assert.strictEqual(yield* answerOf(take((yield* newest).id, { _tag: "Guest" })), "mail_incomplete");
      assert.lengthOf(yield* all, 4);
    }),
  );

  test.effect("lets only those of the department make a ticket of a mail that was written to it", () =>
    Effect.gen(function* () {
      const departmentId = yield* addDepartment("Desk", { email: desk, customersOnly: true });
      const sales = yield* addDepartment("Sales");
      yield* outcome(letter({}, "Friday"));
      const { id } = yield* newest;
      const take = (reader: AdminId, to: DepartmentId) =>
        answerOf(
          operation(
            Inbound.openFrom(id, { asker: { _tag: "Guest" }, departmentId: to, assigneeId: null, priority: "medium" }),
          ).pipe(asAdmin(reader)),
        );
      const seller = yield* addAdmin("Sales", [sales]);
      assert.strictEqual(yield* take(seller, sales), "NotFound");
      assert.strictEqual(yield* take(seller, departmentId), "NotFound");
      assert.lengthOf(yield* all, 0);
      assert.strictEqual(yield* take(yield* addAdmin("Desk", [departmentId]), departmentId), "done");
    }),
  );
});
