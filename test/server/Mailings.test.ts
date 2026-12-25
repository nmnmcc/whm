import { assert, layer } from "@effect/vitest";
import { Array, Effect, Redacted, Ref, Struct } from "effect";

import { allRights } from "#domain/ContactRights";
import type { CustomerFileId, CustomerId } from "#domain/Ids";
import type { Addressee } from "#domain/Job";
import type { MailAgain, Mailing } from "#domain/Mailings";
import { Email } from "#domain/Text";
import * as Attachments from "#server/Attachments";
import * as CustomerFiles from "#server/CustomerFiles";
import { Database } from "#server/database/Database";
import * as Mails from "#server/Mails";
import { inquiry, operation } from "#server/Operation";
import * as Templates from "#server/Templates";

import { addContact, answerOf, upload } from "../support/desk.ts";
import * as Post from "../support/mail.ts";
import * as World from "../support/world.ts";

const keep = (customerId: CustomerId, name: string) =>
  Attachments.withFiles(
    [upload(name, "signed")],
    (stored) =>
      World.onAccount(
        customerId,
        CustomerFiles.add({ title: name, standing: "internal", signBy: null, serviceId: null }, stored),
      ),
    "accounts",
  );

const about = (
  id: CustomerId,
  to?: readonly [Addressee, ...Array<Addressee>],
  files?: ReadonlyArray<CustomerFileId>,
  isMarketing = false,
): Mailing => ({
  audience: { _tag: "Customer", id, ...(to === undefined ? {} : { to }), ...(files === undefined ? {} : { files }) },
  draft: { en: { subject: "Your contract", body: "{{greeting}} Here it is." } },
  templateId: null,
  isMarketing,
});

/** Delivers the mails that something orders. */
const delivered = Effect.fnUntraced(function* <A, E, R>(ordering: Effect.Effect<A, E, R>) {
  const { letters, waiting } = yield* World.Outside;
  yield* Ref.set(waiting, []);
  yield* Ref.set(letters, []);
  yield* ordering;
  for (const { job } of yield* Ref.get(waiting)) {
    if (job._tag === "Mail") yield* Post.deliver(job.recipient, job.message);
  }
  return yield* Post.letters;
});

/** Who gets what staff wrote, with which files. */
const sent = Effect.fnUntraced(function* (mailing: Mailing) {
  yield* Post.clear;
  return Array.map(yield* delivered(operation(Mails.send(mailing))), ({ enclosures, recipient }) => [
    recipient,
    ...Array.map(enclosures, Struct.get("name")),
  ]);
});

const logged = Database.use(({ read }) => read.query.emailLogs.findMany({ orderBy: { id: "asc" } }));

const office = Email.make("office@example.com");

const tried = (mailing: Mailing) => answerOf(operation(Mails.send(mailing)));

const beginningsOf = (topic: "Customer" | "Invoice") =>
  Effect.map(inquiry(Templates.beginnings(topic)), Array.map(Struct.get("message")));

layer(Post.layer, { buildPerTest: true })("Mails that staff write", (test) => {
  test.effect("to one customer go to whom staff choose, with files of the account", () =>
    Effect.gen(function* () {
      const owner = "ada@example.com";
      const { id } = yield* World.addCustomer("Ada", { marketing: "all", email: Email.make(owner) });
      yield* addContact(id, { email: Email.make("kim@example.com"), name: "Kim", copies: ["general"] });
      const lou = yield* addContact(id, { email: Email.make("lou@example.com"), name: "Lou" });
      const contract = yield* keep(id, "contract.pdf");
      const { files, people } = yield* inquiry(Mails.belongings({ _tag: "Customer", id }));
      assert.deepStrictEqual(
        Array.map(people, ({ isUsual, name }) => [name, isUsual]),
        [
          ["Ada", true],
          ["Kim", true],
          ["Lou", false],
        ],
      );
      assert.deepStrictEqual(Array.map(files, Struct.get("id")), [contract]);

      assert.deepStrictEqual(yield* sent(about(id)), [[owner], ["kim@example.com"]]);
      assert.deepStrictEqual(yield* sent(about(id, [{ _tag: "Contact", id: lou.id }], [contract])), [
        ["lou@example.com", "contract.pdf"],
      ]);
      // News go to an owner who wants them, and never to contacts.
      assert.deepStrictEqual(yield* sent(about(id, [{ _tag: "Owner" }, { _tag: "Contact", id: lou.id }], [], true)), [
        [owner],
      ]);
    }),
  );

  test.effect("go to the customers who were chosen from the list, and to nobody else", () =>
    Effect.gen(function* () {
      const [ada, , cleo] = yield* Effect.forEach(["ada", "ben", "cleo"], (name) =>
        World.addCustomer(name, {
          email: Email.make(`${name}@example.com`),
          marketing: name === "ada" ? "all" : "none",
        }),
      );
      assert.isDefined(ada);
      assert.isDefined(cleo);
      const chosen = (isMarketing: boolean): Mailing => ({
        ...about(ada.id, undefined, undefined, isMarketing),
        audience: { _tag: "Customers", ids: [ada.id, cleo.id] },
      });
      assert.sameDeepMembers(yield* sent(chosen(false)), [["ada@example.com"], ["cleo@example.com"]]);
      // Being chosen is no consent to news.
      assert.deepStrictEqual(yield* sent(chosen(true)), [["ada@example.com"]]);
    }),
  );

  test.effect("take nobody and nothing from another account", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ada");
      const other = yield* World.addCustomer("Bob");
      const theirs = yield* addContact(other.id, { email: Email.make("kim@example.com") });
      const file = yield* keep(other.id, "contract.pdf");
      assert.strictEqual(yield* tried(about(id, [{ _tag: "Contact", id: theirs.id }])), "NotFound");
      assert.strictEqual(yield* tried(about(id, undefined, [file])), "NotFound");
    }),
  );

  test.effect("can begin with the words of a message that fits", () =>
    Effect.gen(function* () {
      const forInvoices = yield* beginningsOf("Invoice");
      assert.includeMembers(forInvoices, ["InvoiceCreated", "InvoiceReminder", "InvoicePaid"]);
      assert.notInclude(forInvoices, "DomainRenewed");
      const forCustomers = yield* beginningsOf("Customer");
      assert.include(forCustomers, "EmailChanged");
      // Its link would be the page of the account, not one that lets in.
      assert.notInclude(forCustomers, "ResetPassword");
      assert.notInclude(forCustomers, "StaffProfileChanged");
    }),
  );

  test.effect("in the log go again to anybody of the account, in the language that staff choose", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ada");
      const other = yield* World.addCustomer("Bob");
      const contact = yield* addContact(id, { email: office });
      const productId = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice } = yield* World.order(id, { products: [World.cartProduct(productId)] });
      yield* Post.deliver({ _tag: "Owner", customerId: id }, { _tag: "InvoiceCreated", invoiceId: invoice.id });
      const [entry] = yield* logged;
      assert.isDefined(entry);
      const again = { to: { _tag: "Contact", id: contact.id }, language: "de" } as const;
      assert.strictEqual(yield* answerOf(operation(Mails.again(other.id, entry.id, again))), "NotFound");

      const preview = yield* inquiry(Mails.previewAgain(id, entry.id, again));
      assert.strictEqual(preview.recipient, office);
      assert.include(preview.subject, "Rechnung");
      assert.notStrictEqual(preview.subject, entry.subject);
      assert.lengthOf(yield* logged, 1);

      const letters = yield* delivered(operation(Mails.again(id, entry.id, again)));
      assert.deepStrictEqual(Array.map(letters, Struct.pick(["recipient", "language", "subject"])), [
        { recipient: office, language: "de", subject: preview.subject },
      ]);
      assert.deepStrictEqual(Array.map(yield* logged, Struct.get("recipient")), [entry.recipient, office]);
      const told = yield* Database.use(({ read }) => read.query.activities.findMany());
      assert.isTrue(
        Array.some(told, ({ activity, customerId }) => activity._tag === "MessageSent" && customerId === id),
      );
    }),
  );

  test.effect("do not go again if they let their reader in, or if nobody would get them", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ada");
      const contact = yield* addContact(id, { email: office, rights: allRights });
      const send = (to: MailAgain["to"]) =>
        Effect.gen(function* () {
          const [entry] = yield* logged;
          assert.isDefined(entry);
          return yield* answerOf(operation(Mails.again(id, entry.id, { to, language: "en" })));
        });

      yield* Post.deliver(
        { _tag: "Contact", id: contact.id },
        { _tag: "AccountInvitation", contactId: contact.id, link: Redacted.make("https://example.com/i/secret") },
      );
      const [invitation] = yield* logged;
      assert.isNull(invitation?.content);
      assert.strictEqual(yield* send({ _tag: "Owner" }), "mail_for_one_person");

      // Nobody has given a contact the choice to want news.
      yield* Post.clear;
      yield* Post.deliver(
        { _tag: "Owner", customerId: id },
        {
          _tag: "Custom",
          about: { _tag: "Customer", id },
          draft: { en: { subject: "News", body: "Something is new." } },
          templateId: null,
          isMarketing: true,
        },
      );
      assert.strictEqual(yield* send({ _tag: "Contact", id: contact.id }), "mail_without_reader");

      yield* Post.clear;
      yield* Post.deliver({ _tag: "Customer", id }, { _tag: "Welcome" });
      assert.strictEqual(yield* send({ _tag: "Owner" }), "done");
      yield* operation(Templates.change({ messages: ["Welcome"], change: "off" }));
      assert.strictEqual(yield* send({ _tag: "Owner" }), "mail_without_reader");
    }),
  );
});
