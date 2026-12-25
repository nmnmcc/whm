/** Closing accounts, erasing them, and making two of them one. */
import { assert, layer } from "@effect/vitest";
import { count, eq, is, sql } from "drizzle-orm";
import { getTableConfig, PgTable, snakeCase, text, uuid } from "drizzle-orm/pg-core";
import { Array, DateTime, Effect, Exit, Option, Order, Record, Redacted, Ref, Schema, String, Struct } from "effect";
import { SecureRandom } from "effect/crypto";
import { SqlClient } from "effect/sql";

import * as Amount from "#domain/Amount";
import { anyCustomer } from "#domain/Conditions";
import { allRights } from "#domain/ContactRights";
import { type Answers, FieldKey } from "#domain/CustomFields";
import { Destination, unconditional } from "#domain/Hooks";
import { type CustomerId, MailId } from "#domain/Ids";
import { Job } from "#domain/Job";
import type { Message } from "#domain/Message";
import { PayoutAccount } from "#domain/Payouts";
import { Phone } from "#domain/Phone";
import { CurrencyCode, Email } from "#domain/Text";
import * as Accounts from "#server/Accounts";
import { Actor } from "#server/Actor";
import * as Affiliates from "#server/Affiliates";
import * as Attachments from "#server/Attachments";
import * as Billing from "#server/Billing";
import * as Campaigns from "#server/Campaigns";
import * as CustomerFiles from "#server/CustomerFiles";
import * as CustomerNotes from "#server/CustomerNotes";
import * as CustomFields from "#server/CustomFields";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Digests from "#server/Digests";
import * as Entrance from "#server/Entrance";
import * as Erasure from "#server/Erasure";
import * as Failures from "#server/Failures";
import * as Hooks from "#server/hooks/Hooks";
import * as JobStore from "#server/JobStore";
import * as Ledger from "#server/Ledger";
import * as Mails from "#server/Mails";
import * as Merging from "#server/Merging";
import * as Modules from "#server/Modules";
import { inquiry, ofAccount, operation } from "#server/Operation";
import * as PaymentLinks from "#server/PaymentLinks";
import * as PayoutRequests from "#server/PayoutRequests";
import * as Projects from "#server/Projects";
import * as Stores from "#server/stores/Stores";
import * as Support from "#server/Support";

import * as Desk from "../support/desk.ts";
import { someMail } from "../support/mail.ts";
import { blank } from "../support/projects.ts";
import * as World from "../support/world.ts";

const email = Email.make("zenobia@quillworks.example");
const euro = CurrencyCode.make("EUR");
const contactEmail = Email.make("clerk@quillworks.example");

/** What tells of the customer, in whatever place it stands. */
const personal = ["Zenobia", "quillworks", "Feather Lane", "5550142", "Barnaby"];

const all = Array.filter(Record.values(tables), (value) => is(value, PgTable));

/** What an invoice says of whom it is for, and of what it is for. */
const inBooks = ["invoice_items", "invoices"];

/** The tables that say one of some texts anywhere, in the order of the alphabet. */
const tablesWith = (texts: ReadonlyArray<string>) =>
  Database.use(({ read }) =>
    Effect.map(
      Effect.forEach(all, (table) =>
        Effect.map(
          read
            .select({ rows: count() })
            .from(table)
            .where(
              sql`to_jsonb(${table})::text ilike any(${sql.param(Array.map(texts, (each) => `%${each}%`))}::text[])`,
            ),
          (found) => ({ name: getTableConfig(table).name, rows: found[0]?.rows ?? 0 }),
        ),
      ),
      (found) =>
        Array.sort(
          Array.map(
            Array.filter(found, ({ rows }) => rows > 0),
            Struct.get("name"),
          ),
          Order.String,
        ),
    ),
  );

const waiting = World.Outside.use(({ waiting: jobs }) => Effect.map(Ref.get(jobs), Array.map(Struct.get("job"))));

// oxlint-disable-next-line effecttsgo/schema-sync -- It is plain JSON that cannot fail.
const asText = Schema.encodeSync(Schema.fromJsonString(Job));
const jobsNaming = (word: string) =>
  Effect.map(
    waiting,
    Array.filter((job) => String.includes(asText(job), word)),
  );

/** Writes down a mail as sent, as the postman does. */
const logMail = (customerId: CustomerId | null, address: Email, message: Message) =>
  operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const random = yield* SecureRandom.SecureRandom;
      const mailId = MailId.make(yield* random.uuidV7());
      const recipient = { _tag: "Addresses", customerId, to: [address] } as const;
      yield* writer.insert(tables.emailLogs).values({
        customerId,
        isOwn: customerId !== null,
        mailId,
        message: message._tag,
        kind: "general",
        names: yield* JobStore.namesOf({ _tag: "Mail", id: mailId, recipient, message }),
        recipient: address,
        language: "en",
        subject: "About Zenobia Quill",
        body: "",
      });
    }),
  );

const addCustomer = (values: Parameters<typeof World.addCustomer>[1] = {}) =>
  World.addCustomer("Zenobia Quill", {
    email,
    company: "Quillworks",
    phone: Phone.make("+15555550142"),
    address: { ...World.registrant.address, lines: ["7 Feather Lane"] },
    ...values,
  });

const answer = (customerId: CustomerId, answers: Answers) =>
  World.onAccount(customerId, CustomFields.answer({ _tag: "Customer", customerId }, answers, "customer"));

/** An account in which much has happened, with something personal in every place that has room for it. */
const lived = Effect.gen(function* () {
  yield* World.setRules({
    affiliates: true,
    minimumPayout: 1,
    projects: true,
    projectsShown: ["tasks"],
    creditToBank: true,
  });
  yield* operation(
    Hooks.add({
      name: "Accounting",
      enabled: true,
      events: ["InvoicePaid", "TicketOpened"],
      conditions: unconditional,
      withContact: true,
      language: "en",
      destination: Destination.make({ _tag: "Program", url: "https://program.example/events" }),
    }),
  );
  const admin = yield* Desk.addAdmin("Ida");
  const desk = yield* Desk.addDepartment("Help");
  // Nobody has the address yet, so the row of this code names no person.
  yield* Entrance.requestCode({ email: contactEmail, purpose: "sign_in" }).pipe(
    Effect.provideService(Actor, { _tag: "Guest", ip: "::1" }),
  );
  const { id } = yield* addCustomer();
  const contact = yield* Desk.addMember(id, { email: contactEmail, name: "Barnaby Quill" });

  yield* World.addField({ _tag: "Customers" }, "nickname", { onInvoice: true });
  yield* World.addField({ _tag: "Customers" }, "old_panel", { shape: { _tag: "Password", pattern: null } });
  yield* answer(id, { nickname: Redacted.make("Zenobia the Quill"), old_panel: Redacted.make("hunter2") });
  yield* World.addField({ _tag: "Department", departmentId: desk }, "seen_by");

  const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
  yield* World.addField({ _tag: "Product", productId: plan }, "project");
  const service = yield* World.running(id, plan, {
    products: [{ ...World.cartProduct(plan), answers: { project: Redacted.make("Loom of Zenobia") } }],
  });
  const { invoice: named } = yield* World.order(id, {
    domains: [World.cartDomain("quillworks.com", { authCode: "code" })],
  });
  yield* World.pay({ customerId: id, id: named.id }, "domain");
  yield* World.work;
  const { invoice: owed } = yield* World.order(id, { products: [World.cartProduct(plan)] });
  yield* World.addPayMethod(id, "card-of-zenobia");
  yield* World.onAccount(
    id,
    PaymentLinks.share({
      invoices: [owed.id],
      recipient: contactEmail,
      note: "Zenobia asks you to pay.",
      days: 14,
      language: "en",
      isEnclosed: false,
    }),
  );

  yield* World.onAccount(id, Ledger.grant(Amount.Amount.make(200), { _tag: "Adjusted", note: "" }));
  yield* World.onAccount(
    id,
    PayoutRequests.request("credit", {
      amount: Amount.Positive.make(200),
      account: PayoutAccount.make({ holder: "Zenobia Quill", number: "DE89370400440532013000", bank: "", bic: "" }),
    }),
  );
  const { waiting: asked } = yield* inquiry(ofAccount(id)(PayoutRequests.own("credit")));
  yield* Effect.forEach(asked, (request) =>
    World.onAccount(id, PayoutRequests.pay(request.id, { reference: "Transfer 1", paidOn: World.begin })),
  );

  const ticket = yield* World.onAccount(
    id,
    Support.open(
      {
        ...Desk.question,
        message: "Zenobia here.",
        departmentId: desk,
        serviceId: service.id,
        answers: { seen_by: Redacted.make("Barnaby") },
      },
      [],
    ),
  );
  yield* Attachments.withFiles(
    [Desk.upload("zenobia.pdf")],
    (files) =>
      World.onAccount(id, Support.asCustomer(Support.reply(ticket.number, { message: "See the file." }, files))),
    "attachments",
  );
  yield* Desk.openAsGuest(desk, { email, name: "Zenobia Quill" });
  yield* Attachments.withFiles(
    [Desk.upload("passport of zenobia.pdf")],
    (files) =>
      World.onAccount(
        id,
        CustomerFiles.add({ title: "Passport of Zenobia", standing: "internal", signBy: null, serviceId: null }, files),
      ),
    "accounts",
  );
  yield* World.onAccount(id, CustomerNotes.add({ text: "Zenobia calls often.", sticky: true })).pipe(
    Desk.asAdmin(admin),
  );
  yield* operation(
    Projects.create({ ...blank, title: "Website of Zenobia", customerId: id }, { id: admin, permissions: ["all"] }),
  ).pipe(Desk.asAdmin(admin));
  yield* Modules.log(
    { customerId: id, matters: [] },
    {
      module: "stripe",
      action: "charge",
      request: "Zenobia Quill",
      response: "",
      failed: false,
      took: 20,
    },
  );
  yield* logMail(id, email, { _tag: "Welcome" });
  yield* logMail(null, Email.make("ida@example.com"), { _tag: "OwnerChanged", customerId: id });
  yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      yield* Failures.record({ _tag: "TaxId", customerId: id, number: "XI123456789" }, "Zenobia Quill", {
        _tag: "Fault",
      });
      yield* writer.insert(tables.followers).values({ email, language: "en", since: yield* DateTime.now });
      yield* writer.insert(tables.incomingMails).values({
        sender: contactEmail,
        senderName: "Barnaby Quill",
        recipient: null,
        subject: "Hello from Barnaby",
        message: "Out of office.",
        outcome: "ignored",
        reason: "automatic",
      });
    }),
  );
  yield* World.work;
  return { admin, contact, desk, id, owed, plan, service, ticket };
});

const statusOf = (id: CustomerId) =>
  Database.use(({ read }) => read.query.customers.findFirst({ where: { id }, columns: { status: true } })).pipe(
    Effect.map((found) => found?.status),
  );

const activitiesOf = (id: CustomerId) =>
  Database.use(({ read }) => read.query.activities.findMany({ where: { customerId: id } })).pipe(
    Effect.map(
      Array.map(({ activity }) => (Schema.is(Schema.Struct({ _tag: Schema.String }))(activity) ? activity._tag : "")),
    ),
  );

layer(World.layer, { buildPerTest: true })("An account that is closed", (test) => {
  test.effect("owes nothing any more and has nothing, and no server or registrar is told", () =>
    Effect.gen(function* () {
      const { id, owed, service } = yield* lived;
      const running = yield* World.serviceNow(service.id);
      assert.strictEqual(running.status, "active");
      yield* World.onAccount(id, Erasure.close());
      assert.strictEqual(yield* statusOf(id), "closed");
      assert.strictEqual((yield* World.invoiceNow(owed.id)).status, "cancelled");
      assert.strictEqual((yield* World.serviceNow(service.id)).status, "cancelled");
      assert.strictEqual((yield* World.onlyDomain).status, "cancelled");
      const jobs = yield* waiting;
      assert.isFalse(Array.some(jobs, ({ _tag }) => _tag === "Provision" || _tag === "Registrar"));
      assert.strictEqual(yield* Desk.answerOf(World.onAccount(id, Erasure.close())), "account_closed");
    }),
  );
});

layer(World.layer, { buildPerTest: true })("An account that is erased", (test) => {
  test.effect("is known by nothing any more but by what the books keep, in no table and in no job", () =>
    Effect.gen(function* () {
      const { id } = yield* lived;
      const adminId = yield* Desk.addAdmin("Daily", [], { notices: { customers: "digest" } });
      yield* operation(
        Digests.keep({ adminId, mailId: someMail, subject: "Changed: Zenobia Quill", link: null, names: [id] }),
      );
      const before = yield* tablesWith(personal);
      for (const name of [
        "attachments",
        "contacts",
        "customer_files",
        "customer_notes",
        "customers",
        "digest_entries",
        "domains",
        "email_logs",
        "failures",
        "field_values",
        "followers",
        "hook_deliveries",
        "incoming_mails",
        "invoices",
        "module_logs",
        "payment_links",
        "payout_requests",
        "projects",
        "sign_ins",
        "ticket_replies",
        "tickets",
        "users",
      ]) {
        assert.include(before, name);
      }

      yield* World.onAccount(id, Erasure.erase(true));
      assert.strictEqual(yield* statusOf(id), "erased");
      assert.deepStrictEqual(yield* tablesWith(personal), inBooks);
      // A password is sealed, so that no text tells that it is still there.
      assert.strictEqual(yield* Database.use(({ read }) => read.$count(tables.fieldValues)), 0);
      assert.deepStrictEqual(yield* jobsNaming(id), []);
      assert.deepStrictEqual(yield* jobsNaming("quillworks"), []);
      assert.deepStrictEqual(yield* activitiesOf(id), ["CustomerErased"]);
      // The files go with the daily work, as nothing names them any more. It leaves what was just written, by the real clock.
      assert.lengthOf(yield* Desk.stored, 2);
      yield* World.setDay("2090-01-01");
      yield* Stores.sweep;
      assert.deepStrictEqual(yield* Desk.stored, []);
    }),
  );

  test.effect("leaves its invoices and payments as they were, and nothing owed", () =>
    Effect.gen(function* () {
      const { id, owed } = yield* lived;
      const { read } = yield* Database;
      const books = Effect.all({
        invoices: read.query.invoices.findMany({
          where: { customerId: id, status: { in: ["paid", "refunded"] } },
          orderBy: { id: "asc" },
          with: { items: { columns: { description: true, amount: true } } },
        }),
        transactions: read.query.transactions.findMany({ where: { customerId: id }, orderBy: { id: "asc" } }),
      });
      const before = yield* books;
      assert.isAbove(before.invoices.length, 1);
      yield* World.onAccount(id, Erasure.erase(false));
      assert.deepStrictEqual(yield* books, before);
      const cancelled = yield* World.invoiceNow(owed.id);
      assert.strictEqual(cancelled.status, "cancelled");
      assert.isNotNull(cancelled.number);
      assert.strictEqual(cancelled.buyer.name, "Zenobia Quill");
    }),
  );

  test.effect("is there for nobody any more, and nothing of it can be changed", () =>
    Effect.gen(function* () {
      const { id } = yield* lived;
      const readers = inquiry(
        Effect.all([
          Mails.count({ audience: { _tag: "Customer", id }, isMarketing: false }),
          Campaigns.reach({ conditions: anyCustomer, isMarketing: false }),
        ]),
      ).pipe(Effect.map(Array.map(Struct.get("customers"))));
      assert.deepStrictEqual(yield* readers, [1, 1]);
      yield* World.onAccount(id, Erasure.erase(false));
      assert.deepStrictEqual(yield* readers, [0, 0]);
      assert.strictEqual(yield* Desk.answerOf(World.onAccount(id, Erasure.close())), "NotFound");
      assert.strictEqual(yield* Desk.answerOf(World.onAccount(id, Erasure.erase(false))), "NotFound");
    }),
  );

  test.effect("leaves alone what somebody else has written whose address was entered in it", () =>
    Effect.gen(function* () {
      const desk = yield* Desk.addDepartment("Help");
      const { id } = yield* addCustomer({ isProven: false });
      yield* Desk.addContact(id, { email: contactEmail });
      yield* Desk.openAsGuest(desk, { email, name: "Zenobia Quill" });
      yield* Desk.openAsGuest(desk, { email: contactEmail, name: "Barnaby Quill" });
      yield* World.onAccount(id, Erasure.erase(true));
      assert.strictEqual(yield* Database.use(({ read }) => read.$count(tables.tickets)), 2);
    }),
  );

  test.effect("leaves people who are elsewhere too, and those who are nowhere else only if asked", () =>
    Effect.gen(function* () {
      const { id, contact } = yield* lived;
      const owner = yield* World.ownerOf(id);
      const { id: another } = yield* World.addCustomer("Other Works", { ownerId: owner.id, email });
      const people = Database.use(({ read }) => read.query.users.findMany({ columns: { id: true } })).pipe(
        Effect.map(Array.map(Struct.get("id"))),
      );
      yield* World.onAccount(id, Erasure.erase(true));
      assert.include(yield* people, owner.id);
      assert.notInclude(yield* people, contact.userId);
      yield* World.onAccount(another, Erasure.erase(false));
      assert.include(yield* people, owner.id);
    }),
  );

  test.effect("has its payment methods forgotten by the processor, which nothing here names by then", () =>
    Effect.gen(function* () {
      const { id } = yield* lived;
      yield* World.onAccount(id, Erasure.erase(true));
      assert.isEmpty(yield* Database.use(({ read }) => read.query.payMethods.findMany()));
      yield* World.work;
      const { calls } = yield* World.Outside;
      assert.include(yield* Ref.get(calls), "forget card-of-zenobia");
    }),
  );

  test.effect("stays while it holds credit, and nothing of it is changed then", () =>
    Effect.gen(function* () {
      const { id, owed } = yield* lived;
      yield* World.pay({ customerId: id, id: owed.id }, "part", 300);
      assert.strictEqual(yield* Desk.answerOf(World.onAccount(id, Erasure.erase(true))), "account_has_credit");
      assert.strictEqual(yield* statusOf(id), "active");
      assert.strictEqual((yield* World.invoiceNow(owed.id)).status, "unpaid");
    }),
  );

  test.effect("is told of too late by a mail or a call that was on its way", () =>
    Effect.gen(function* () {
      const { id } = yield* lived;
      yield* World.onAccount(id, Erasure.erase(true));
      yield* logMail(id, email, { _tag: "Welcome" });
      yield* Modules.log(
        { customerId: id, matters: [] },
        {
          module: "stripe",
          action: "charge",
          request: "Zenobia Quill",
          response: "",
          failed: false,
          took: 20,
        },
      );
      assert.deepStrictEqual(yield* tablesWith(personal), inBooks);
    }),
  );

  test.effect("keeps what an affiliate was paid, and not whom they brought", () =>
    Effect.gen(function* () {
      const { id, plan } = yield* lived;
      yield* World.onAccount(id, Affiliates.join());
      const { read } = yield* Database;
      const { code, id: affiliateId } = yield* Effect.flatMap(read.query.affiliates.findFirst(), Effect.fromNullishOr);
      const { id: buyer } = yield* World.addCustomer("Grace Hopper");
      const { invoice } = yield* World.order(buyer, { products: [World.cartProduct(plan)] }, code);
      yield* World.pay({ customerId: buyer, id: invoice.id }, "brought");
      yield* operation(
        Writer.use((writer) =>
          writer.insert(tables.payouts).values({ affiliateId, amount: Amount.Amount.make(50), reference: "Bank" }),
        ),
      );
      yield* World.onAccount(id, Erasure.erase(true));
      assert.lengthOf(yield* read.query.payouts.findMany(), 1);
      assert.lengthOf(yield* read.query.commissions.findMany(), 0);
      assert.notStrictEqual((yield* read.query.affiliates.findFirst())?.code, code);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("An account that nobody pays in", (test) => {
  /** Accounts by what was paid in them last, all of them inactive. */
  const accounts = Effect.gen(function* () {
    const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
    const { id: paying } = yield* World.addCustomer("Paid once");
    const { invoice } = yield* World.order(paying, { products: [World.cartProduct(plan)] });
    yield* World.pay({ customerId: paying, id: invoice.id }, "once");
    yield* World.onAccount(paying, Erasure.close());
    const { id: never } = yield* World.addCustomer("Never paid", { status: "inactive" });
    const { id: active } = yield* World.addCustomer("Active");
    const { id: running } = yield* World.addCustomer("Running", { status: "active" });
    yield* World.running(running, plan);
    yield* operation(
      Writer.use((writer) =>
        writer.update(tables.customers).set({ status: "inactive" }).where(eq(tables.customers.id, running)),
      ),
    );
    return { paying, never, active, running };
  });

  test.effect("is erased after the months that the operator has set, and at once if nothing was ever paid", () =>
    Effect.gen(function* () {
      const { active, never, paying, running } = yield* accounts;
      yield* World.liveThrough("2025-07-13");
      assert.strictEqual(yield* statusOf(never), "inactive");

      yield* World.setRules({ eraseAccountsAfter: 6 });
      yield* World.setDay("2025-07-14");
      assert.strictEqual(yield* World.dailyWork, 0);
      assert.strictEqual(yield* statusOf(never), "erased");
      assert.strictEqual(yield* statusOf(paying), "closed");
      assert.strictEqual(yield* statusOf(active), "active");
      assert.strictEqual(yield* statusOf(running), "inactive");

      yield* World.setDay("2025-07-15");
      assert.strictEqual(yield* World.dailyWork, 0);
      assert.strictEqual(yield* statusOf(paying), "erased");
      assert.strictEqual(yield* statusOf(running), "inactive");
    }),
  );

  test.effect("takes along who is in no other account only if the operator wants that", () =>
    Effect.gen(function* () {
      const people = Database.use(({ read }) => read.$count(tables.users));
      yield* World.setRules({ eraseAccountsAfter: 1 });
      yield* World.addCustomer("One", { status: "inactive" });
      yield* World.liveThrough("2025-01-16");
      assert.strictEqual(yield* people, 1);
      yield* World.setRules({ eraseAccountsAfter: 1, eraseLoneUsers: true });
      yield* World.addCustomer("Two", { status: "inactive" });
      yield* World.liveThrough("2025-01-17");
      assert.strictEqual(yield* people, 1);
    }),
  );
});

const mergeOf = (one: CustomerId, other: CustomerId) => Desk.answerOf(operation(Merging.merge(one, other)));

layer(World.layer, { buildPerTest: true })("Two accounts that become one", (test) => {
  test.effect("are the one that remains, with all that both had", () =>
    Effect.gen(function* () {
      const { contact, id, owed, service, ticket } = yield* lived;
      const former = yield* World.ownerOf(id);
      yield* World.onAccount(id, Affiliates.join());
      yield* World.onAccount(id, Billing.adjustCredit({ amount: Amount.Amount.make(250), note: "Sorry" }));
      const { id: remaining } = yield* World.addCustomer("Grace Hopper");
      yield* World.onAccount(remaining, Billing.adjustCredit({ amount: Amount.Amount.make(100), note: "Welcome" }));
      yield* World.addPayMethod(remaining, "card-of-zenobia");
      const { read } = yield* Database;
      const rowsOf = (customerId: CustomerId) =>
        Effect.forEach(
          Array.filter(all, (table) => "customerId" in table),
          (table) =>
            Effect.map(
              read
                .select({ rows: count() })
                .from(table)
                .where(sql`${table}.customer_id = ${customerId}`),
              (found) => found[0]?.rows ?? 0,
            ),
        );

      const adminId = yield* Desk.addAdmin("Daily", [], { notices: { customers: "digest" } });
      const link = `https://example.com/admin/customers/${id}`;
      yield* operation(
        Digests.keep({ adminId, mailId: someMail, subject: "Changed: Zenobia Quill", link, names: [id] }),
      );

      yield* operation(Merging.merge(id, remaining));
      assert.isUndefined(yield* statusOf(id));
      // Only what tells of the merger itself still knows which account that was.
      assert.deepStrictEqual(yield* tablesWith([id]), ["activities"]);
      assert.isTrue(Array.every(yield* rowsOf(id), (rows) => rows === 0));
      assert.strictEqual((yield* World.invoiceNow(owed.id)).customerId, remaining);
      assert.strictEqual((yield* World.invoiceNow(owed.id)).buyer.name, "Zenobia Quill");
      assert.strictEqual((yield* World.serviceNow(service.id)).customerId, remaining);
      // The credit of both pays what is open.
      assert.strictEqual(yield* World.creditOf(remaining), 0);
      assert.strictEqual((yield* World.invoiceNow(owed.id)).credit, 350);
      assert.lengthOf(yield* read.query.payMethods.findMany({ where: { customerId: remaining } }), 1);
      assert.lengthOf(yield* read.query.affiliates.findMany({ where: { customerId: remaining } }), 1);

      // Who was in the one gets into the other, and what they have asked is still theirs.
      const people = yield* read.query.contacts.findMany({ where: { customerId: remaining } });
      assert.sameMembers(Array.map(people, Struct.get("userId")), [former.id, contact.userId]);
      const asked = yield* read.query.tickets.findFirst({ where: { number: ticket.number } });
      assert.strictEqual(
        asked?.contactId,
        Option.getOrUndefined(Array.findFirst(people, ({ userId }) => userId === former.id))?.id,
      );
      assert.include(yield* activitiesOf(remaining), "CustomersMerged");

      // What was waiting for the one goes on for the other.
      assert.deepStrictEqual(yield* jobsNaming(id), []);
    }),
  );

  test.effect("keep a person once who was in both", () =>
    Effect.gen(function* () {
      const { contact, desk, id } = yield* lived;
      const { id: remaining } = yield* World.addCustomer("Barnaby Quill", {
        email: contactEmail,
        ownerId: contact.userId,
      });
      const theirs = yield* Desk.open(id, desk);
      const { read } = yield* Database;
      yield* operation(
        Writer.use((writer) =>
          writer.update(tables.tickets).set({ contactId: contact.id }).where(eq(tables.tickets.id, theirs.id)),
        ),
      );
      yield* operation(Merging.merge(id, remaining));
      const people = yield* read.query.contacts.findMany({ where: { customerId: remaining } });
      assert.deepStrictEqual(Array.map(people, Struct.get("name")), ["Zenobia Quill"]);
      assert.isNull((yield* read.query.tickets.findFirst({ where: { id: theirs.id } }))?.contactId);
    }),
  );

  test.effect("let in by a mail alone whoever has not shown that the address is theirs", () =>
    Effect.gen(function* () {
      const { id: remaining } = yield* World.addCustomer("Zenobia Quill", { email });
      yield* Desk.addContact(remaining, { email: contactEmail });
      const { id: stranger } = yield* World.addCustomer("Zenobia Quill", { email: contactEmail, isProven: false });
      const told = yield* Desk.telling(operation(Merging.merge(stranger, remaining)));
      assert.deepStrictEqual(told, ["AccountInvitation to Contact", "AccountsMerged to Person"]);
      const { read } = yield* Database;
      const people = yield* read.query.contacts.findMany({ where: { customerId: remaining } });
      assert.strictEqual(people.length, 1);
      World.isWith(people[0], { userId: null, rights: allRights });
    }),
  );

  test.effect("have what was filled in for either, and what was filled in for both as in the one that remains", () =>
    Effect.gen(function* () {
      const { admin, id, service, ticket } = yield* lived;
      yield* World.addField({ _tag: "Customers" }, "tax_office");
      yield* answer(id, { tax_office: Redacted.make("Mitte") });
      const { id: remaining } = yield* World.addCustomer("Grace Hopper");
      yield* answer(remaining, { nickname: Redacted.make("Amazing Grace") });
      yield* operation(Merging.merge(id, remaining));
      const { read } = yield* Database;
      const kept = yield* read
        .select({ key: tables.fields.key, value: tables.fieldValues.value })
        .from(tables.fieldValues)
        .innerJoin(tables.fields, eq(tables.fields.id, tables.fieldValues.fieldId))
        .orderBy(tables.fields.key);
      assert.deepStrictEqual(kept, [
        { key: FieldKey.make("nickname"), value: "Amazing Grace" },
        { key: FieldKey.make("old_panel"), value: null },
        { key: FieldKey.make("project"), value: "Loom of Zenobia" },
        { key: FieldKey.make("seen_by"), value: "Barnaby" },
        { key: FieldKey.make("tax_office"), value: "Mitte" },
      ]);
      const { password } = yield* World.onAccount(
        remaining,
        Accounts.answeredPassword(FieldKey.make("old_panel")),
      ).pipe(Desk.asAdmin(admin));
      assert.strictEqual(Redacted.value(password), "hunter2");
      const held = yield* read.query.fieldValues.findMany({
        where: { OR: [{ serviceId: service.id }, { ticketId: ticket.id }] },
      });
      assert.lengthOf(held, 2);
    }),
  );

  test.effect("must be two, have one currency, and be open", () =>
    Effect.gen(function* () {
      const { id } = yield* lived;
      yield* operation(
        Writer.use((writer) => writer.insert(tables.currencies).values({ code: euro, decimals: 2, rate: 1 })),
      );
      const { id: elsewhere } = yield* World.addCustomer("Grace Hopper", { currency: euro });
      const { id: closed } = yield* World.addCustomer("Gone", { status: "closed" });
      assert.strictEqual(yield* mergeOf(id, id), "accounts_same");
      assert.strictEqual(yield* mergeOf(id, elsewhere), "accounts_currency_differs");
      // Nothing is in the other account, and its currency still differs.
      assert.strictEqual(yield* mergeOf(elsewhere, id), "accounts_currency_differs");
      assert.strictEqual(yield* mergeOf(id, closed), "account_closed");
      assert.strictEqual(yield* statusOf(id), "active");
      yield* World.onAccount(closed, Erasure.erase(true));
      assert.strictEqual(yield* mergeOf(closed, id), "NotFound");
      assert.strictEqual(yield* mergeOf(id, closed), "NotFound");
    }),
  );

  test.effect("never have books that are in part of the one and in part of the other", () =>
    Effect.gen(function* () {
      const { id } = yield* lived;
      const { id: other } = yield* World.addCustomer("Grace Hopper");
      const moved = operation(
        Writer.use((writer) =>
          writer.update(tables.transactions).set({ customerId: other }).where(eq(tables.transactions.customerId, id)),
        ),
      );
      assert.isTrue(Exit.isFailure(yield* Effect.exit(moved)));
    }),
  );
});

const taking = (...holders: ReadonlyArray<Erasure.Holder>) => Effect.provideService(Erasure.Holders, holders);

layer(World.layer, { buildPerTest: true })("What else keeps something of customers", (test) => {
  test.effect("is erased and moved by itself, wherever it lies, if it refers to the account", () =>
    Effect.gen(function* () {
      const client = yield* SqlClient.SqlClient;
      yield* client`create schema loyalty`;
      yield* client`create table loyalty.points (member uuid not null references public.customers on delete cascade, points integer not null)`;
      const { id } = yield* World.addCustomer("Zenobia Quill");
      const { id: other } = yield* World.addCustomer("Grace Hopper");
      yield* client`insert into loyalty.points values (${id}, 3), (${other}, 4)`;
      const points = client`select member::text, points from loyalty.points order by points`;
      yield* operation(Merging.merge(id, other));
      assert.deepStrictEqual(yield* points, [
        { member: other, points: 3 },
        { member: other, points: 4 },
      ]);
      yield* World.onAccount(other, Erasure.erase(false));
      assert.deepStrictEqual(yield* points, []);
    }),
  );

  /** Keeps a note about each account in a table of its own, as a plugin does. */
  const Notes = snakeCase.table("plugin_notes", {
    customerId: uuid().$type<CustomerId>().notNull(),
    text: text().notNull(),
  });
  const holder: Erasure.Holder = {
    name: "notes",
    erase: (customerId) =>
      Writer.use((writer) => writer.delete(Notes).where(eq(Notes.customerId, customerId))).pipe(
        Effect.orDie,
        Effect.asVoid,
      ),
    merge: (merged, remaining) =>
      Writer.use((writer) =>
        writer.update(Notes).set({ customerId: remaining }).where(eq(Notes.customerId, merged)),
      ).pipe(Effect.orDie, Effect.asVoid),
  };
  const refusing: Erasure.Holder = {
    name: "refusing",
    erase: () => Ledger.refuse("in_use"),
    merge: () => Ledger.refuse("in_use"),
  };
  const kept = Database.use(({ read }) => read.select({ of: Notes.customerId }).from(Notes)).pipe(
    Effect.map(Array.map(Struct.get("of"))),
  );
  const furnish = Effect.gen(function* () {
    const client = yield* SqlClient.SqlClient;
    yield* client`create table plugin_notes (customer_id uuid not null, text text not null)`;
    const { id } = yield* World.addCustomer("Zenobia Quill");
    const { id: other } = yield* World.addCustomer("Grace Hopper");
    yield* operation(
      Writer.use((writer) =>
        writer.insert(Notes).values([
          { customerId: id, text: "Zenobia" },
          { customerId: other, text: "Grace" },
        ]),
      ),
    );
    return { id, other };
  });

  test.effect("forgets an account and joins two in the same transaction", () =>
    Effect.gen(function* () {
      const { id, other } = yield* furnish;
      yield* operation(Merging.merge(id, other)).pipe(taking(holder));
      assert.deepStrictEqual(yield* kept, [other, other]);
      yield* World.onAccount(other, Erasure.erase(true)).pipe(taking(holder));
      assert.deepStrictEqual(yield* kept, []);
    }),
  );

  test.effect("can refuse, and then nothing has happened", () =>
    Effect.gen(function* () {
      const { id, other } = yield* furnish;
      const erased = World.onAccount(id, Erasure.erase(true)).pipe(taking(holder, refusing));
      assert.strictEqual(yield* Desk.answerOf(erased), "in_use");
      const merged = operation(Merging.merge(id, other)).pipe(taking(holder, refusing));
      assert.strictEqual(yield* Desk.answerOf(merged), "in_use");
      assert.sameMembers(yield* kept, [id, other]);
      assert.strictEqual(yield* statusOf(id), "active");
    }),
  );
});
