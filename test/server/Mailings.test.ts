import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, Option, Redacted, Ref, Struct } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import { allRights, type Rights } from "#domain/ContactRights";
import type { CustomerFileId, CustomerId } from "#domain/Ids";
import type { Addressee } from "#domain/Job";
import type { MailAgain, Mailing } from "#domain/Mailings";
import type { About, OpenMessage } from "#domain/Message";
import { Email, HostName } from "#domain/Text";
import type { AccountMailKind } from "#domain/Vocabulary";
import * as Attachments from "#server/Attachments";
import * as CustomerFiles from "#server/CustomerFiles";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Mails from "#server/Mails";
import { inquiry, known, operation } from "#server/Operation";
import * as Projects from "#server/Projects";
import * as Templates from "#server/Templates";
import * as Timeline from "#server/Timeline";

import { addAdmin, addClerk, addContact, addDepartment, answerOf, asAdmin, open, upload } from "../support/desk.ts";
import * as Post from "../support/mail.ts";
import { blank } from "../support/projects.ts";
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

/** What staff have written about something. */
const written = (topic: About): OpenMessage => ({
  _tag: "Custom",
  about: topic,
  draft: { en: { subject: "Your matter", body: "It is like this." } },
  templateId: null,
  isMarketing: false,
});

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

  test.effect("stand in the history of a record only for whoever may read them", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ada");
      const { invoice } = yield* World.order(id, {
        products: [World.cartProduct(yield* World.addProduct({ prices: { monthly: 1000 } }))],
      });
      yield* sent(about(id));
      yield* sent({ ...about(id), audience: { _tag: "Invoice", id: invoice.id } });
      yield* addAdmin("Grete");
      const support = yield* addClerk("Sam", ["customers"]);
      const seller = yield* addClerk("Bea", ["customers", "billing"]);
      const mails = Effect.map(
        inquiry(Timeline.of("Customer", id, {})),
        ({ entries }) =>
          Array.filter(entries, (entry) => entry._tag === "Activity" && entry.activity._tag === "MessageSent").length,
      );
      assert.strictEqual(yield* mails.pipe(asAdmin(support)), 1);
      assert.strictEqual(yield* mails.pipe(asAdmin(seller)), 2);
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
      const contact = yield* addContact(id, { email: office, copies: ["invoice"] });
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

  test.effect("say whom of the account they tell something new", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ada");
      const { invoice } = yield* World.order(id, {
        products: [World.cartProduct(yield* World.addProduct({ prices: { monthly: 1000 } }))],
      });
      const add = (name: string, values: Pick<typeof tables.contacts.$inferInsert, "copies" | "rights">) =>
        addContact(id, { name, email: Email.make(`${name}@example.com`), ...values });
      yield* add("copies", { copies: ["invoice"], rights: null });
      yield* add("billing", { copies: [], rights: World.rightsTo("billing") });
      const support = yield* add("support", { copies: [], rights: World.rightsTo("support") });
      const matter = { _tag: "Invoice", id: invoice.id } as const;
      const { people } = yield* inquiry(Mails.belongings(matter));
      const outsiders = Array.filter(people, ({ mayKnow }) => !mayKnow);
      assert.deepStrictEqual(Array.map(outsiders, Struct.get("name")), ["support"]);
      // Staff can write to them all the same.
      const to = [{ _tag: "Contact", id: support.id }] as const;
      const letters = yield* sent({ ...about(id), audience: { ...matter, to } });
      assert.deepStrictEqual(Array.map(letters, Array.head), [Option.some(support.email)]);
    }),
  );

  test.effect("go again only to contacts who may read what they tell", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ada");
      const contact = yield* addContact(id, { email: office });
      const productId = yield* World.addProduct({ prices: { monthly: 1000 } });
      const [service, other] = yield* Effect.all([World.running(id, productId), World.running(id, productId)]);
      const website = HostName.make("one.example");
      yield* operation(
        Writer.use((writer) =>
          writer.update(tables.services).set({ domain: website }).where(eq(tables.services.id, service.id)),
        ),
      );
      const { id: invoiceId } = yield* known(
        Database.use(({ read }) => read.query.invoices.findFirst({ where: { customerId: id } })),
      );
      yield* World.setRules({ projects: true });
      const admin = yield* addAdmin("Bea");
      const projectId = yield* operation(
        Projects.create({ ...blank, title: "Move", customerId: id }, { id: admin, permissions: ["all"] }),
      ).pipe(asAdmin(admin));
      const { replyId } = yield* open(id, yield* addDepartment("Desk"));

      const invoice = written({ _tag: "Invoice", id: invoiceId });
      const project = written({ _tag: "Project", id: projectId });
      const ticket: OpenMessage = { _tag: "TicketOpened", replyId };
      const ofService = (one: typeof service) => written({ _tag: "Service", id: one.id });

      /** Whom a mail to the owner reaches as it goes again to the contact, who has these rights and copies by then. */
      const reached = Effect.fnUntraced(function* (
        message: OpenMessage,
        rights: Rights | null,
        copies: ReadonlyArray<AccountMailKind> = [],
      ) {
        yield* Post.clear;
        yield* Post.deliver({ _tag: "Owner", customerId: id }, message);
        const [entry] = yield* logged;
        assert.isDefined(entry);
        const has = (values: Pick<typeof tables.contacts.$inferInsert, "copies" | "rights">) =>
          operation(
            Writer.use((writer) =>
              writer.update(tables.contacts).set(values).where(eq(tables.contacts.id, contact.id)),
            ),
          );
        const again = operation(Mails.again(id, entry.id, { to: { _tag: "Contact", id: contact.id }, language: "en" }));
        yield* has({ copies, rights });
        const answer = yield* answerOf(again);
        // Rights can go while the mail waits.
        yield* has({ copies: [], rights: allRights });
        const letters = yield* delivered(Effect.andThen(again, has({ copies, rights })));
        assert.lengthOf(letters, answer === "done" ? 1 : 0);
        return answer;
      });
      const no = "mail_without_reader";
      const past = CalendarDate.make("2020-01-01");

      assert.strictEqual(yield* reached(invoice, null), no);
      assert.strictEqual(yield* reached(invoice, null, ["invoice"]), "done");
      assert.strictEqual(yield* reached(invoice, World.rightsTo("support", "services", "projects")), no);
      assert.strictEqual(yield* reached(invoice, World.rightsTo("billing")), "done");
      assert.strictEqual(yield* reached(invoice, { ...World.rightsTo("billing"), until: past }, ["invoice"]), no);

      assert.strictEqual(yield* reached(ticket, World.rightsTo("billing", "projects")), no);
      assert.strictEqual(yield* reached(ticket, World.rightsTo("support")), "done");
      assert.strictEqual(yield* reached(project, World.rightsTo("support", "profile")), no);
      assert.strictEqual(yield* reached(project, World.rightsTo("projects")), "done");

      const limited = { ...World.rightsTo("services", "support"), website };
      assert.strictEqual(yield* reached(ofService(service), limited), "done");
      assert.strictEqual(yield* reached(ofService(other), limited), no);
      assert.strictEqual(yield* reached(ofService(other), World.rightsTo("services")), "done");
      assert.strictEqual(yield* reached(ofService(other), World.rightsTo("support")), no);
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
        {
          _tag: "AccountInvitation",
          contactId: contact.id,
          link: Redacted.make("https://example.com/i/secret"),
          until: World.soon,
        },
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
