/** Answers by mail to the notices of wsctl, from administrators and from those who only look like them. */
import { assert, describe, it, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, Option, Stream, String } from "effect";
import { SecureRandom } from "effect/crypto";

import { type AdminId, type DepartmentId, MailId, type TicketId } from "#domain/Ids";
import { ticketTag } from "#domain/Support";
import { Email } from "#domain/Text";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Inbound from "#server/Inbound";
import type { Letter } from "#server/mail/Mailer";
import { answerIn, isForward } from "#server/mail/Quoted";
import { known, operation } from "#server/Operation";
import * as Support from "#server/Support";

import { addAdmin, addDepartment, asAdmin, telling } from "../support/desk.ts";
import * as Post from "../support/mail.ts";
import * as World from "../support/world.ts";

const desk = Email.make("support@host.example");
const ada = Email.make("ada@staff.example");
const charles = Email.make("charles@staff.example");

const nextMail = SecureRandom.SecureRandom.use((random) => Effect.map(random.uuidV7(), (id) => MailId.make(id)));

interface Written {
  readonly from: string;
  readonly to?: string;
  readonly subject?: string;
  readonly body?: string;
  /** Headers that a program takes from the mail that it answers. */
  readonly headers?: ReadonlyArray<string>;
}

const encoder = new TextEncoder();

const receive = ({ body = "It works again.", from, headers = [], subject = "Re: Website", to = desk }: Written) =>
  Inbound.forMailServers(
    Inbound.receive(
      Stream.succeed(
        encoder.encode(Array.join([`From: ${from}`, `To: ${to}`, `Subject: ${subject}`, ...headers, "", body], "\r\n")),
      ),
    ),
  );

const named = (id: string) => `<${id}@host.example>`;

/** What a program puts into the headers of an answer. */
const answering = ({ id, references }: Letter) => [
  `In-Reply-To: ${named(id)}`,
  `References: ${Array.join(Array.map([...references, id], named), "\r\n ")}`,
];

const repliesOf = (ticketId: TicketId) =>
  Database.use(({ read }) =>
    read.query.ticketReplies.findMany({
      where: { ticketId, held: false, internal: false },
      orderBy: { id: "asc" },
      offset: 1,
    }),
  );

/** What was added to a ticket that both sides see, and by whom. */
const added = (ticketId: TicketId) =>
  Effect.map(
    repliesOf(ticketId),
    Array.map(({ adminId, author, message }) => [author, adminId, message]),
  );

const updateAdmin = (id: AdminId, values: Partial<typeof tables.admins.$inferInsert>) =>
  operation(Writer.use((writer) => writer.update(tables.admins).set(values).where(eq(tables.admins.id, id))));

/** Opens a ticket and tells the staff, whose notices are returned. */
const ask = Effect.fnUntraced(function* (departmentId: DepartmentId, guestEmail = "bo@example.net") {
  const guest = { guestName: "Bo", guestEmail: Email.make(guestEmail), language: "en" } as const;
  const question = { departmentId, priority: "medium", subject: "Website", message: "It is down." } as const;
  const { id, number } = yield* operation(Support.begin(guest, { author: "guest", sender: null }, question, []));
  const { replies } = yield* known(
    Database.use(({ read }) => read.query.tickets.findFirst({ where: { id }, with: { replies: true } })),
  );
  const replyId = Option.getOrThrow(Array.head(replies)).id;
  yield* Post.clear;
  yield* Post.deliver({ _tag: "Staff", notice: "tickets" }, { _tag: "StaffTicket", replyId }, yield* nextMail);
  return { id, number, subject: `Re: ${ticketTag(number)} Website` };
});

layer(Post.layer, { buildPerTest: true })("Answers by mail", (test) => {
  const staffed = Effect.gen(function* () {
    const departmentId = yield* addDepartment("Support", { email: desk });
    const adaId = yield* addAdmin("Ada", [], { notices: { tickets: "now" } });
    const charlesId = yield* addAdmin("Charles", [], { notices: { tickets: "now" } });
    return { departmentId, adaId, charlesId };
  });

  test.effect("of an administrator go to whoever asked, without what they quote", () =>
    Effect.gen(function* () {
      const { adaId, departmentId } = yield* staffed;
      const { id, subject } = yield* ask(departmentId);
      const notice = yield* Post.letterTo(ada);
      const quoted = String.replaceAll(/^/gm, "> ")(notice.text);
      const body = `It works again.\n\nOn Wed, 15 Jan 2025, wsctl <wsctl@host.example>\nwrote:\n\n${quoted}`;
      const ordered = yield* telling(receive({ from: `Ada <${ada}>`, subject, body, headers: answering(notice) }));
      assert.deepStrictEqual(ordered, ["TicketReplied to bo@example.net"]);
      assert.deepStrictEqual(yield* added(id), [["staff", adaId, "It works again."]]);
      const entry = yield* Database.use(({ read }) => read.query.activities.findFirst({ orderBy: { id: "desc" } }));
      World.isWith(entry, { actor: "admin", actorId: adaId });

      // Some mail servers give a mail another ID, and some programs repeat only one of the headers.
      const [, references = ""] = answering(notice);
      yield* receive({ from: ada, subject: "Re: Website", body: "One more thing.", headers: [references] });
      assert.lengthOf(yield* added(id), 2);
    }),
  );

  test.effect("are not believed to be of an administrator by their sender alone", () =>
    Effect.gen(function* () {
      const { adaId, departmentId } = yield* staffed;
      const { id, subject } = yield* ask(departmentId);
      const adas = yield* Post.letterTo(ada);
      const made = { ...adas, id: String.replace(/.{8}$/, "AAAAAAAA")(adas.id), references: [] };
      yield* receive({ from: ada, subject });
      yield* receive({ from: ada, subject, headers: answering(made) });
      // A colleague got the same notice, and has another mark in it.
      yield* receive({ from: charles, subject, headers: answering(adas) });
      yield* updateAdmin(adaId, { disabled: true });
      yield* receive({ from: ada, subject, headers: answering(adas) });
      assert.deepStrictEqual(yield* added(id), []);
    }),
  );

  test.effect("count for the ticket of the notice, for a month, and not if they are passed on", () =>
    Effect.gen(function* () {
      const { adaId, departmentId } = yield* staffed;
      yield* addDepartment("Sales", { email: Email.make("sales@host.example") });
      const first = yield* ask(departmentId);
      const old = yield* Post.letterTo(ada);
      const second = yield* ask(departmentId, "cleo@example.net");
      const notice = yield* Post.letterTo(ada);
      const both = Array.appendAll(answering(old), answering(notice));

      yield* receive({ from: ada, subject: second.subject, body: "To the second", headers: both });
      yield* receive({ from: ada, subject: first.subject, body: "To the first", headers: both });
      assert.deepStrictEqual(yield* added(first.id), [["staff", adaId, "To the first"]]);
      assert.deepStrictEqual(yield* added(second.id), [["staff", adaId, "To the second"]]);

      yield* receive({ from: ada, subject: `Fwd: ${first.subject}`, headers: answering(old) });
      yield* receive({ from: ada, to: "sales@host.example", subject: first.subject, headers: answering(old) });
      yield* World.setDay("2025-02-15");
      yield* receive({ from: ada, subject: first.subject, headers: answering(old) });
      assert.lengthOf(yield* added(first.id), 1);
    }),
  );

  test.effect("are only taken from who sees the ticket", () =>
    Effect.gen(function* () {
      const { adaId, departmentId } = yield* staffed;
      const sales = yield* addDepartment("Sales");
      const { id, subject } = yield* ask(departmentId);
      const notice = yield* Post.letterTo(ada);
      yield* operation(
        Writer.use((writer) => writer.insert(tables.adminDepartments).values({ adminId: adaId, departmentId: sales })),
      );
      yield* receive({ from: ada, subject, headers: answering(notice) });
      assert.deepStrictEqual(yield* added(id), []);
    }),
  );

  test.effect("to a note wait in the ticket, as the customer knows nothing of the note", () =>
    Effect.gen(function* () {
      const { adaId, charlesId, departmentId } = yield* staffed;
      const { id, subject } = yield* ask(departmentId);
      yield* operation(Support.answer(id, { message: "@Ada, is it down?", internal: true }, [])).pipe(
        asAdmin(charlesId),
      );
      const { id: replyId } = yield* known(
        Database.use(({ read }) => read.query.ticketReplies.findFirst({ where: { ticketId: id, internal: true } })),
      );
      yield* Post.clear;
      const mention = { _tag: "StaffMention", replyId } as const;
      yield* Post.deliver({ _tag: "Person", person: { _tag: "Admin", id: adaId } }, mention, yield* nextMail);
      const notice = yield* Post.letterTo(ada);
      assert.notInclude(notice.text, "above this line");
      yield* receive({ from: ada, subject, body: "Yes, since noon.", headers: answering(notice) });
      assert.deepStrictEqual(yield* added(id), []);
      const held = yield* Database.use(({ read }) =>
        read.query.ticketReplies.findFirst({ where: { ticketId: id, held: true } }),
      );
      World.isWith(held, { message: "Yes, since noon.", sender: ada });
    }),
  );

  test.effect("do not send an empty one to the customer", () =>
    Effect.gen(function* () {
      const { departmentId } = yield* staffed;
      const { id, subject } = yield* ask(departmentId);
      const notice = yield* Post.letterTo(ada);
      const error = yield* Effect.flip(receive({ from: ada, subject, body: notice.text, headers: answering(notice) }));
      World.isWith(error, { reason: "empty" });
      assert.deepStrictEqual(yield* added(id), []);
    }),
  );

  test.effect("of a customer find their ticket without its number, and lose what they quote", () =>
    Effect.gen(function* () {
      const { departmentId } = yield* staffed;
      const { id } = yield* ask(departmentId);
      const thread = [`References: ${named(`ticket.${id}`)}`];
      const body = "Thank you\n\n----- Bitte antworten Sie oberhalb dieser Zeile -----\n\nGuten Tag";
      yield* receive({ from: "bo@example.net", subject: "Thanks", body, headers: thread });
      yield* receive({ from: "eve@example.org", subject: "Thanks", headers: thread });
      assert.deepStrictEqual(yield* added(id), [["guest", null, "Thank you"]]);
    }),
  );
});

const border = "----- Please write your answer above this line -----";
const senders = ["Acme Hosting", "support@host.example"];
const answer = (...lines: ReadonlyArray<string>) => Option.getOrNull(answerIn(Array.join(lines, "\n"), senders));

describe("What is quoted", () => {
  it("is left out with the words that introduce it", () => {
    const introductions: ReadonlyArray<ReadonlyArray<string>> = [
      [],
      ["", "On Wed, Jan 15, 2025 at 12:00 PM Acme Hosting <support@host.example>", "wrote:", ""],
      ["Am 15.01.25 um 12:00 schrieb Acme Hosting:"],
      ["", "2025年1月15日(水) 12:00 Acme Hosting <support@host.example>:", "", ">"],
      ["", "Acme Hosting <support@host.example> 于2025年1月15日周三 12:00写道："],
      [
        "",
        "________________________________",
        "Von: Acme Hosting <support@host.example>",
        "Gesendet: Mittwoch",
        "An: Bo",
        "Betreff: Website",
        "",
      ],
      ["", "-----Original Message-----", "From: Acme Hosting", "Sent: Wednesday", "Subject: Website"],
    ];
    for (const introduction of introductions) {
      assert.strictEqual(
        answer("Thank you", "It works:", "yes", ...introduction, border, "Hello"),
        "Thank you\nIt works:\nyes",
      );
    }
  });

  it("is found at once in whatever a stranger sends", () => {
    for (const line of [`${String.repeat(50_000)("-")}x`, `${String.repeat(50_000)(" ")}x`]) {
      const before = performance.now();
      assert.strictEqual(answer(line, border, "Hello"), String.trim(line));
      assert.isBelow(performance.now() - before, 1000);
    }
  });

  it("is told apart from what somebody has written", () => {
    assert.strictEqual(answer("No border here", "> but a quotation"), "No border here\n> but a quotation");
    assert.strictEqual(answer("I asked them this:", "", border), "I asked them this:");
    assert.strictEqual(
      answer(`What does “Please write your answer above this line” mean?`),
      "What does “Please write your answer above this line” mean?",
    );
    assert.strictEqual(
      answer("On Wednesday Acme Hosting wrote:", `> ${border}`, ">", "> Hello", "", "My answer is below."),
      "My answer is below.",
    );
    assert.isNull(answer("On Wednesday Acme Hosting wrote:", border, "Hello"));
    assert.isNull(answer("", `> ${border}`, "> Hello"));
  });

  it("is what matters in a mail that is passed on", () => {
    for (const subject of [
      "Fwd: [#ABCD2345] Website",
      "WG: Website",
      "FW: Re: Website",
      "TR : Website",
      "转发：Website",
    ]) {
      assert.isTrue(isForward(subject), subject);
    }
    for (const subject of ["Re: Fwd: Website", "[#ABCD2345] Fwd: Website", "Forward: zones"]) {
      assert.isFalse(isForward(subject), subject);
    }
  });
});
