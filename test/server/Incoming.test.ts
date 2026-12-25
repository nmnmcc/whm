/** What becomes of a mail that is no plain question or answer: it waits, is not wanted, or is sent back. */
import { assert, layer } from "@effect/vitest";
import { eq, sql } from "drizzle-orm";
import { Array, DateTime, Effect, Option, Record, Stream, String, Struct } from "effect";

import type { TimelineFilter } from "#domain/Logs";
import { block as blackened } from "#domain/Redaction";
import { ticketTag } from "#domain/Support";
import { Email } from "#domain/Text";
import type { MailFilterKind } from "#domain/Vocabulary";
import { messages as en } from "#localization/catalogs/en/index";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Filing from "#server/Filing";
import * as GuestKeys from "#server/GuestKeys";
import * as Inbound from "#server/Inbound";
import * as Incoming from "#server/Incoming";
import { borderOf } from "#server/mail/Quoted";
import { inquiry, known, operation } from "#server/Operation";
import * as Support from "#server/Support";

import { addAdmin, addDepartment, answerOf, asAdmin, stored, telling } from "../support/desk.ts";
import * as World from "../support/world.ts";

const desk = Email.make("support@host.example");
const cleo = Email.make("cleo@example.net");
const bo = Email.make("bo@example.net");
const eve = Email.make("eve@example.org");

const encoder = new TextEncoder();

/** What the mail server hears of a mail with these headers. */
const send = (headers: Readonly<Record<string, string>>, body = "Nothing arrives.") =>
  Effect.match(
    Inbound.forMailServers(
      Inbound.receive(
        Stream.succeed(
          encoder.encode(
            Array.join(
              [
                ...Array.map(
                  Record.toEntries({ From: bo, To: desk, Subject: "No mail", ...headers }),
                  ([name, value]) => `${name}: ${value}`,
                ),
                "",
                body,
              ],
              "\r\n",
            ),
          ),
        ),
      ),
    ),
    { onFailure: (error): string => ("reason" in error ? error.reason : error._tag), onSuccess: () => "done" },
  );

const log = (filter: TimelineFilter = {}) => Effect.map(inquiry(Incoming.list(filter)), ({ entries }) => entries);
const lastEntry = Effect.flatMap(log(), (entries) => known(Effect.succeed(entries[0])));

const tickets = Database.use(({ read }) =>
  read.query.tickets.findMany({ orderBy: { id: "asc" }, with: { replies: { orderBy: { id: "asc" } } } }),
);
const lastTicket = Effect.flatMap(tickets, (all) => known(Effect.succeed(Option.getOrUndefined(Array.last(all)))));

/** The ticket of a guest, and the subject of an answer to it. */
const asked = Effect.gen(function* () {
  yield* send({});
  const ticket = yield* lastTicket;
  const key = yield* GuestKeys.open(yield* Effect.fromNullishOr(ticket.accessKey));
  return { ...ticket, key, Subject: `Re: ${ticketTag(ticket.number)} No mail` };
});

const block = (kind: MailFilterKind, value: string) => operation(Incoming.addFilter({ kind, value }));

layer(World.layer, { buildPerTest: true })("Incoming mail", (test) => {
  test.effect("waits in the ticket if its sender has no part there, until staff let it in", () =>
    Effect.gen(function* () {
      yield* addDepartment("Desk", { email: desk });
      const admin = asAdmin(yield* addAdmin("Ada"));
      const { id, key, number, Subject } = yield* asked;
      const ordered = yield* telling(send({ From: eve, Subject }, "It is mine as well."));
      assert.deepStrictEqual(ordered, ["StaffHeldMail to Staff"]);

      const seenByStaff = yield* admin(inquiry(Support.staffView(id)));
      const held = yield* known(Effect.succeed(seenByStaff.replies[1]));
      World.isWith(held, { author: "guest", held: true, message: "It is mine as well.", sender: eve });
      World.isWith(yield* lastEntry, { id: held.mail, outcome: "held", reason: null, ticket: { id, number } });
      const asGuest = Support.asGuest(key);
      assert.lengthOf((yield* inquiry(asGuest(Support.view(number)))).replies, 1);
      assert.strictEqual((yield* lastTicket).status, "open");

      const letIn = yield* telling(admin(operation(Support.admit(id, held.id, { copies: true }))));
      assert.deepStrictEqual(letIn, []);
      const shown = yield* inquiry(asGuest(Support.view(number)));
      assert.deepStrictEqual(
        Array.map(shown.replies, ({ name }) => name),
        [bo, eve],
      );
      World.isWith(yield* lastTicket, { copies: [{ email: eve, source: "staff" }], status: "customer_reply" });
      assert.strictEqual((yield* lastEntry).outcome, "answered");
      assert.strictEqual(yield* answerOf(admin(operation(Support.admit(id, held.id, { copies: false })))), "NotFound");
      yield* send({ From: eve, Subject }, "Thank you.");
      assert.strictEqual((yield* lastEntry).outcome, "answered");
    }),
  );

  test.effect("loses what is blacked out in its ticket, also where it only quotes that", () =>
    Effect.gen(function* () {
      yield* addDepartment("Desk", { email: desk });
      const admin = asAdmin(yield* addAdmin("Ada"));
      const { id, replies, Subject } = yield* asked;
      const quoted = `> ${borderOf(en.mail.border)}\n> Nothing arrives.`;
      yield* send({ Subject }, `It works now.\n\n${quoted}`);
      const { entry: before } = yield* Incoming.view((yield* lastEntry).id);
      assert.include(before.message, "> Nothing arrives.");

      const words = ["Nothing arrives", "No mail"];
      const counts = yield* admin(inquiry(Filing.foreseeRedaction(id, { words })));
      assert.deepStrictEqual(counts, [
        { _tag: "Messages", count: 1 },
        { _tag: "Copies", count: 2 },
      ]);
      yield* admin(operation(Filing.redact(id, { words })));
      const { entry: after } = yield* Incoming.view(before.id);
      assert.strictEqual(after.message, `It works now.\n\n${String.replace("Nothing arrives", blackened)(quoted)}`);
      assert.include(after.subject, blackened);
      const ticket = yield* lastTicket;
      assert.strictEqual(ticket.subject, blackened);
      assert.deepStrictEqual(
        Array.map(ticket.replies, ({ message }) => message),
        [`${blackened}.`, "It works now."],
      );
      assert.strictEqual(replies[0]?.message, "Nothing arrives.");
    }),
  );

  test.effect("is gone with its files if staff do without it, but for its text", () =>
    Effect.gen(function* () {
      yield* addDepartment("Desk", { email: desk });
      const admin = asAdmin(yield* addAdmin("Ada"));
      const { id, Subject } = yield* asked;
      yield* send({ From: eve, Subject }, "Buy this.");
      const reply = yield* known(Effect.succeed((yield* lastTicket).replies[1]));
      yield* admin(operation(Support.dismissMail(id, reply.id)));
      assert.lengthOf((yield* lastTicket).replies, 1);
      const { id: mail } = yield* lastEntry;
      World.isWith((yield* Incoming.view(mail)).entry, {
        message: "Buy this.",
        outcome: "ignored",
        reason: "dismissed",
        sender: eve,
      });
    }),
  );

  test.effect("is not for staff of other departments to let in, nor any other message", () =>
    Effect.gen(function* () {
      yield* addDepartment("Desk", { email: desk });
      const sales = yield* addDepartment("Sales");
      const all = asAdmin(yield* addAdmin("Ada"));
      const other = asAdmin(yield* addAdmin("Charles", [sales]));
      const { id, replies, Subject } = yield* asked;
      yield* send({ From: eve, Subject });
      const [question, held] = (yield* lastTicket).replies;
      assert.isDefined(held);
      assert.isDefined(question);
      assert.strictEqual(yield* answerOf(other(operation(Support.admit(id, held.id, { copies: true })))), "NotFound");
      assert.strictEqual(yield* answerOf(other(operation(Support.dismissMail(id, held.id)))), "NotFound");
      assert.strictEqual(yield* answerOf(all(operation(Support.dismissMail(id, question.id)))), "NotFound");
      assert.lengthOf(replies, 1);
    }),
  );

  test.effect("is from nobody in particular if a mail server has found its sender forged", () =>
    Effect.gen(function* () {
      yield* addDepartment("Desk", { email: desk, customersOnly: true });
      const ada = Email.make("ada@example.com");
      yield* World.addCustomer("Ada", { email: ada });
      yield* send({ From: ada });
      const { number } = yield* lastTicket;
      const forged = { From: ada, "Authentication-Results": "mx.host.example; spf=pass; dmarc=fail (p=none)" };
      yield* send({ ...forged, Subject: `Re: ${ticketTag(number)}` });
      assert.strictEqual((yield* lastEntry).outcome, "held");
      assert.strictEqual(yield* send(forged), "customers_only");
    }),
  );

  test.effect("is no ticket of an account whose owner has only signed up with the address of the sender", () =>
    Effect.gen(function* () {
      yield* addDepartment("Desk", { email: desk, customersOnly: true });
      const ada = Email.make("ada@example.com");
      const { id, ownerId } = yield* World.addCustomer("Ada", { email: ada, isProven: false });
      yield* send({ From: ada });
      World.isWith(yield* lastTicket, { customerId: null, guestEmail: ada });
      yield* operation(
        Writer.use((writer) =>
          writer
            .update(tables.users)
            .set({ verifiedAt: sql`now()` })
            .where(eq(tables.users.id, ownerId)),
        ),
      );
      yield* send({ From: ada, Subject: "Once more" });
      World.isWith(yield* lastTicket, { customerId: id, guestEmail: null });
    }),
  );

  test.effect("is ignored if someone does not want it", () =>
    Effect.gen(function* () {
      yield* addDepartment("Desk", { email: desk });
      yield* block("sender", "Spam@Example.org");
      yield* block("sender", "@casino.example");
      yield* block("subject_start", "[SPAM]");
      yield* block("subject", "100 % free");
      yield* block("text", "Ünwanted words");
      const unwanted: ReadonlyArray<readonly [Readonly<Record<string, string>>, string?]> = [
        [{ From: "Friend <spam@example.org>" }],
        [{ From: "me@casino.example" }],
        [{ Subject: "[Spam] Re: Hello" }],
        [{ Subject: "Hosting is 100 % FREE today" }],
        [{ "Content-Type": "text/plain; charset=utf-8" }, "Some üNWANTED words here"],
      ];
      assert.deepStrictEqual(Array.dedupe(yield* Effect.forEach(unwanted, ([headers, body]) => send(headers, body))), [
        "done",
      ]);
      assert.lengthOf(yield* tickets, 0);
      assert.lengthOf(yield* log({ only: "failed" }), 5);
      const { id } = yield* lastEntry;
      World.isWith((yield* Incoming.view(id)).entry, { filter: "Ünwanted words", reason: "filtered" });

      yield* send({ From: "me@sub.casino.example", Subject: "Re: [SPAM] Hello" });
      yield* send({ From: "notspam@example.org" });
      assert.lengthOf(yield* tickets, 2);
      assert.strictEqual(yield* answerOf(block("sender", "SPAM@example.org")), "mail_filters_taken");
      const [filter] = yield* Incoming.filters;
      assert.isDefined(filter);
      yield* operation(Incoming.removeFilter(filter.id));
      assert.lengthOf(yield* Incoming.filters, 4);
    }),
  );

  test.effect("is ignored after ten of one sender, until some time has passed", () =>
    Effect.gen(function* () {
      yield* addDepartment("Desk", { email: desk });
      yield* Effect.forEach(Array.range(1, 12), () => send({}));
      assert.lengthOf(yield* tickets, 10);
      World.isWith(yield* lastEntry, { outcome: "ignored", reason: "too_many" });
      yield* send({ From: eve });
      assert.lengthOf(yield* tickets, 11);
      yield* operation(
        Writer.use((writer) =>
          writer
            .update(tables.incomingMails)
            .set({ createdAt: DateTime.makeUnsafe("2000-01-01T00:00:00Z") })
            .where(eq(tables.incomingMails.sender, bo)),
        ),
      );
      yield* send({});
      assert.lengthOf(yield* tickets, 12);
    }),
  );

  test.effect("is refused for a closed ticket if the operator wants a new one", () =>
    Effect.gen(function* () {
      yield* addDepartment("Desk", { email: desk });
      yield* World.setRules({ reopenByMail: false });
      const { id, key, number, Subject } = yield* asked;
      const asGuest = Support.asGuest(key);
      yield* operation(asGuest(Support.close(number)));
      assert.strictEqual(yield* send({ Subject }), "ticket_closed");
      World.isWith(yield* lastEntry, { outcome: "refused", reason: "ticket_closed", ticket: { id, number } });
      assert.strictEqual((yield* lastTicket).status, "closed");
      yield* World.setRules({ reopenByMail: true });
      yield* send({ Subject });
      assert.strictEqual((yield* lastTicket).status, "customer_reply");
    }),
  );

  test.effect("brings others into the ticket if the operator wants that, whom wsctl does not write to at first", () =>
    Effect.gen(function* () {
      yield* addDepartment("Desk", { email: desk });
      const admin = asAdmin(yield* addAdmin("Ada"));
      const genuine = { "Authentication-Results": "mx.host.example; spf=pass; dmarc=pass (p=none)" };
      const Cc = `Cleo <cleo@example.net>, ${desk}, ${bo}`;
      yield* send({ ...genuine, Cc });
      assert.deepStrictEqual((yield* lastTicket).copies, []);
      yield* World.setRules({ copiesByMail: true });
      // Anyone can write under the address of a customer, and would have the answers sent to themselves.
      yield* send({ Cc });
      assert.deepStrictEqual((yield* lastTicket).copies, []);
      yield* send({ "Authentication-Results": "mx.host.example; spf=pass; dmarc=none", Cc });
      assert.deepStrictEqual((yield* lastTicket).copies, []);
      const ordered = yield* telling(send({ ...genuine, Cc }));
      assert.deepStrictEqual(ordered, ["TicketOpened to bo@example.net", "StaffTicket to Staff"]);
      const { copies, id, number } = yield* lastTicket;
      assert.deepStrictEqual(copies, [{ email: cleo, source: "mail" }]);
      const many = Array.join(
        Array.makeBy(30, (index) => `${index}@example.net`),
        ", ",
      );
      const Subject = `Re: ${ticketTag(number)}`;
      yield* send({ ...genuine, Subject, From: eve, Cc: "mallory@example.org" });
      yield* send({ ...genuine, Subject, Cc: many });
      const all = new Set<string>(Array.map((yield* lastTicket).copies, Struct.get("email")));
      assert.strictEqual(all.size, 20);
      assert.isFalse(all.has("mallory@example.org"));
      const answered = yield* telling(admin(operation(Support.answer(id, { message: "Yes." }, []))));
      assert.include(Array.join(answered, " "), "bo@example.net cleo@example.net 0@example.net");
    }),
  );

  test.effect("is in the log whatever became of it, for some months", () =>
    Effect.gen(function* () {
      yield* addDepartment("Desk", { email: desk });
      const endless = Stream.concat(
        Stream.succeed(encoder.encode(`From: Bo <${bo}>\r\nSubject: My holiday\r\n\r\n`)),
        Stream.forever(Stream.succeed(new Uint8Array(1024 * 1024))),
      );
      yield* Effect.ignore(Inbound.receive(endless));
      World.isWith(yield* lastEntry, {
        outcome: "refused",
        reason: "too_large",
        sender: bo,
        senderName: "Bo",
        subject: "My holiday",
      });
      yield* send({ "Auto-Submitted": "auto-replied" });
      yield* send({ From: "undisclosed" });
      yield* send({ To: "nobody@host.example" });
      yield* send({ From: desk });
      const { Subject } = yield* asked;
      yield* send({ From: eve, Subject });
      assert.deepStrictEqual(
        Array.map(yield* log(), ({ outcome, reason, recipient }) => [outcome, reason, recipient]),
        [
          ["held", null, desk],
          ["opened", null, desk],
          ["ignored", "own", desk],
          ["refused", "no_department", "nobody@host.example"],
          ["refused", "no_sender", desk],
          ["ignored", "automatic", desk],
          ["refused", "too_large", null],
        ],
      );
      assert.lengthOf(yield* log({ search: "HOLIDAY" }), 1);
      assert.deepStrictEqual(yield* log({ only: "failed" }), Array.drop(yield* log(), 2));

      yield* World.setDay("2030-01-01");
      yield* World.dailyWork;
      assert.deepStrictEqual(
        Array.map(yield* log(), ({ outcome }) => outcome),
        ["held"],
      );
      assert.lengthOf(yield* stored, 0);
    }),
  );
});
