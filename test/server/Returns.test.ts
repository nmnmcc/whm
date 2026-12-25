import { assert, layer } from "@effect/vitest";
import { Array, Effect, Ref, Stream, String } from "effect";
import { Base64Url } from "effect/encoding";
import { TestClock } from "effect/testing";

import { anyCustomer } from "#domain/Conditions";
import { MailId } from "#domain/Ids";
import { type MailState, mailStateOf } from "#domain/Mail";
import { Email } from "#domain/Text";
import * as Campaigns from "#server/Campaigns";
import * as Health from "#server/Health";
import * as Inbound from "#server/Inbound";
import * as Incoming from "#server/Incoming";
import * as Logs from "#server/Logs";
import type { Letter } from "#server/mail/Mailer";
import * as Mails from "#server/Mails";
import { inquiry, operation } from "#server/Operation";

import * as Desk from "../support/desk.ts";
import * as Post from "../support/mail.ts";
import * as World from "../support/world.ts";

const encoder = new TextEncoder();

/** What a mail server writes to the sender of a letter about somebody whom it knows, or does not know. */
const report = ({ id, recipient, subject }: Pick<Letter, "id" | "recipient" | "subject">, action = "failed") =>
  Array.join(
    [
      "From: Mail Delivery System <MAILER-DAEMON@mx.example.net>",
      "To: billing@host.example",
      "Subject: Undelivered Mail Returned to Sender",
      "Auto-Submitted: auto-replied",
      'Content-Type: multipart/report; report-type=delivery-status; boundary="frontier"',
      "",
      "--frontier",
      "Content-Type: text/plain",
      "",
      "I am sorry to have to inform you that your message could not be delivered.",
      "--frontier",
      "Content-Type: message/delivery-status",
      "",
      "Reporting-MTA: dns; mx.example.net",
      "",
      `Final-Recipient: rfc822; ${recipient}`,
      `Action: ${action}`,
      "Status: 5.1.1",
      `Diagnostic-Code: smtp; 550 5.1.1 <${recipient}>:`,
      "    No such user",
      "",
      "--frontier",
      "Content-Type: message/rfc822",
      "",
      "From: billing@host.example",
      `To: ${recipient}`,
      `Subject: ${subject}`,
      `Message-ID: <${id}@host.example>`,
      "",
      "What was written.",
      "--frontier--",
      "",
    ],
    "\r\n",
  );

const receive = (text: string) => Inbound.receive(Stream.succeed(encoder.encode(text)));

/** The mails that went as far as this. */
const log = (state: MailState) =>
  Effect.map(inquiry(Mails.log({})), ({ entries }) => Array.filter(entries, (mail) => mailStateOf(mail) === state));

/** Why the last mail that came in is in no ticket. */
const reason = Effect.map(inquiry(Incoming.list({})), ({ entries }) => entries[0]?.reason);

const found = Effect.map(inquiry(Health.state), ({ findings }) =>
  Array.filter(findings, ({ _tag }) => _tag === "MailsNotSent" || _tag === "MailsReturned"),
);

const told = Effect.map(inquiry(Logs.activities({})), ({ entries }) =>
  Array.flatMap(entries, ({ activity }) => (activity._tag === "MailReturned" ? [activity] : [])),
);

const ordered = World.Outside.use(({ waiting }) =>
  Effect.map(Ref.get(waiting), (jobs) =>
    Array.flatMap(jobs, ({ job }) => (job._tag === "Mail" && job.message._tag === "StaffMailReturned" ? [job] : [])),
  ),
);

const another = MailId.make("7a1c1d2e-3b4a-7c5d-8e6f-7a8b9c0d1e2f");

layer(Post.layer, { buildPerTest: true })("Mails that come back", (test) => {
  test.effect("are told of at the mail, to the staff, and with the health of wsctl", () =>
    Effect.gen(function* () {
      yield* Desk.addAdmin("Grace");
      const { email, id } = yield* World.addCustomer("Ada");
      const welcome = Post.deliver({ _tag: "Customer", id }, { _tag: "Welcome" });
      yield* welcome;
      const letter = yield* Post.onlyLetter;
      yield* receive(report(letter));

      const why = `550 5.1.1 <${email}>: No such user`;
      const [mail] = yield* log("returned");
      World.isWith(mail ?? {}, { recipient: email, returned: why, error: null });
      assert.strictEqual(mail?.customer?.id, id);
      assert.deepStrictEqual(yield* log("sent"), []);
      assert.strictEqual(yield* reason, "returned");
      const news = { _tag: "MailReturned", recipient: email, subject: letter.subject, reason: why } as const;
      assert.deepStrictEqual(yield* told, [news]);
      assert.deepStrictEqual(yield* found, [{ _tag: "MailsReturned", mails: 1 }]);
      assert.lengthOf(yield* ordered, 1);

      // The mail server took it, so that nothing is to be sent once more, and the same report says nothing new.
      yield* welcome;
      yield* receive(report(letter));
      assert.lengthOf(yield* Post.letters, 1);
      assert.lengthOf(yield* told, 1);

      // One mail to the staff is enough for an address, until it is long ago.
      yield* Post.deliver({ _tag: "Customer", id }, { _tag: "Welcome" }, another);
      yield* receive(report((yield* Post.letters)[1] ?? letter));
      assert.lengthOf(yield* told, 2);
      assert.lengthOf(yield* ordered, 1);
      yield* TestClock.adjust("31 days");
      const third = MailId.make("7b1c1d2e-3b4a-7c5d-8e6f-7a8b9c0d1e2f");
      yield* Post.deliver({ _tag: "Customer", id }, { _tag: "Welcome" }, third);
      yield* receive(report((yield* Post.letters)[2] ?? letter));
      assert.lengthOf(yield* ordered, 2);
    }),
  );

  test.effect("are only those of which a report says so that knows the mail", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ada");
      yield* Post.deliver({ _tag: "Customer", id }, { _tag: "Welcome" });
      const letter = yield* Post.onlyLetter;
      const elsewhere = `${Post.someMail}.${Base64Url.encode("eve@example.com")}`;
      yield* Effect.forEach(
        [
          report(letter, "delayed"),
          report({ ...letter, id: elsewhere }),
          report({ ...letter, id: "1234" }),
          String.replace("multipart/report", "multipart/mixed")(report(letter)),
        ],
        (text) =>
          Effect.andThen(
            receive(text),
            Effect.map(reason, (why) => assert.strictEqual(why, "automatic")),
          ),
      );
      assert.lengthOf(yield* log("sent"), 1);
      assert.deepStrictEqual(yield* told, []);
    }),
  );

  test.effect("stand at the mail alone if they were for the staff, and at the campaign that they are of", () =>
    Effect.gen(function* () {
      const grace = yield* Post.addAdmin({ email: Email.make("grace@host.example"), notices: { tickets: "now" } });
      const { id: customerId } = yield* World.addCustomer("Ada");
      const desk = yield* Desk.addDepartment("Support", { email: Email.make("support@host.example") });
      yield* Desk.open(customerId, desk);
      yield* World.work;
      yield* receive(report(yield* Post.letterTo(grace.email)));
      const [notice] = yield* log("returned");
      World.isWith(notice ?? {}, { recipient: grace.email, message: "StaffTicket" });
      assert.deepStrictEqual(yield* told, []);

      const { email } = yield* World.addCustomer("Bob", { marketing: "all" });
      const id = yield* operation(
        Campaigns.add({
          name: "Spring",
          conditions: anyCustomer,
          draft: { en: { subject: "News", body: "Something is new." } },
          isMarketing: true,
          portion: 2,
          minutes: 5,
          failureLimit: null,
        }),
      );
      yield* operation(Campaigns.start(id, null));
      yield* TestClock.adjust("2 minutes");
      yield* Campaigns.advance;
      yield* World.work;
      yield* receive(report(yield* Post.letterTo(email)));
      const { entries } = yield* inquiry(Campaigns.receipts(id, { state: "returned" }));
      assert.deepStrictEqual(
        Array.map(entries, ({ customer, error }) => [customer.name, error]),
        [["Bob", `550 5.1.1 <${email}>: No such user`]],
      );
      assert.lengthOf(yield* log("returned"), 2);
      assert.deepStrictEqual(yield* ordered, []);
    }),
  );
});
