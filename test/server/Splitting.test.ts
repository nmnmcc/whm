/** Two accounts that have become one, in the days in which they can be split again, and what comes of either way. */
import { assert, layer } from "@effect/vitest";
import { eq, getTableName, is, sql } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import {
  Array,
  DateTime,
  Effect,
  HashMap,
  Number,
  Option,
  Order,
  Random,
  Record,
  Redacted,
  Ref,
  Schema,
  String,
  Struct,
} from "effect";
import { SqlClient, type SqlError } from "effect/sql";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import { anyCustomer } from "#domain/Conditions";
import type { Rights } from "#domain/ContactRights";
import { FieldKey } from "#domain/CustomFields";
import { type ContactId, type CustomerId, type InvoiceId, MailId, type ProductId } from "#domain/Ids";
import type { AccountMerger } from "#domain/Mergers";
import { Email } from "#domain/Text";
import * as Affiliates from "#server/Affiliates";
import * as Ahead from "#server/Ahead";
import * as Billing from "#server/Billing";
import * as Campaigns from "#server/Campaigns";
import * as Contacts from "#server/Contacts";
import * as CustomFields from "#server/CustomFields";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Digests from "#server/Digests";
import * as Endings from "#server/Endings";
import * as Erasure from "#server/Erasure";
import * as Handovers from "#server/Handovers";
import * as Holders from "#server/Holders";
import * as InvoiceList from "#server/InvoiceList";
import * as JobStore from "#server/JobStore";
import * as Ledger from "#server/Ledger";
import * as Merging from "#server/Merging";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import * as Payments from "#server/Payments";
import * as Rewriting from "#server/Rewriting";
import * as Sessions from "#server/Sessions";
import * as Users from "#server/Users";

import * as Desk from "../support/desk.ts";
import { invite } from "../support/joining.ts";
import * as World from "../support/world.ts";
import * as Zenobia from "../support/zenobia.ts";

const amount = (cents: number) => Amount.Amount.make(cents);

const mergerWith = (otherId: CustomerId, chosen: Partial<AccountMerger> = {}): AccountMerger => ({
  otherId,
  remains: "this",
  facts: {},
  answers: {},
  ...chosen,
});
const merge = (id: CustomerId, otherId: CustomerId, chosen: Partial<AccountMerger> = {}) =>
  operation(Merging.mergeAs(id, mergerWith(otherId, chosen)));
const split = (id: CustomerId) => World.onAccount(id, Merging.split());
const viewOf = (id: CustomerId) => inquiry(ofAccount(id)(Merging.view));

/** What tells that something has happened, and who is signed in. */
const passing = ["activities", "changes", "session_accounts", "sessions", "tokens"];
const all = Array.filter(
  Array.filter(Record.values(tables), (value) => is(value, PgTable)),
  (table) => !Array.contains(passing, getTableName(table)),
);

/** Every row of every table, but for what is passing. A job looks different whenever it is sealed, so it is opened. */
const everything = Effect.gen(function* () {
  const { read } = yield* Database;
  const rows = yield* Effect.forEach(all, (table) =>
    Effect.map(read.select({ row: sql<string>`(to_jsonb(${table}) - 'job')::text` }).from(table), (found) =>
      Array.map(found, ({ row }) => `${getTableName(table)}: ${row}`),
    ),
  );
  const failed = yield* read.query.failures.findMany({ columns: { id: true, job: true } });
  const jobs = yield* Effect.forEach(failed, ({ id, job }) =>
    Effect.map(
      Effect.flatMap(JobStore.open(job), JobStore.namesOf),
      (names) => `${id} names ${Array.join(names, " ")}`,
    ),
  );
  return Array.sort([...Array.flatten(rows), ...jobs], Order.String);
});

const accountOf = (id: InvoiceId) => Effect.map(World.invoiceNow(id), Struct.get("customerId"));

/** Two accounts with a service and an unpaid invoice each, of which the second has credit too. */
const twoOf = Effect.fnUntraced(function* (nth: number) {
  const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
  const { id } = yield* World.addCustomer("Lena Schmidt", { email: Email.make(`lena${nth}@example.org`) });
  const { id: otherId } = yield* World.addCustomer("Schmidt & Co.", { email: Email.make(`office${nth}@example.org`) });
  const service = yield* World.running(id, plan);
  const theirs = yield* World.running(otherId, plan);
  const { invoice } = yield* World.order(id, { products: [World.cartProduct(plan)] });
  const { invoice: their } = yield* World.order(otherId, { products: [World.cartProduct(plan)] });
  yield* World.onAccount(otherId, Ledger.grant(amount(1500), { _tag: "Adjusted", note: "Sorry" }));
  yield* World.work;
  return { id, invoice, otherId, plan, service, their, theirs };
});
const two = twoOf(0);

layer(World.layer, { buildPerTest: true })("Two accounts that are split again", (test) => {
  test.effect("are what they were, to the last column", () =>
    Effect.gen(function* () {
      const { admin, contact, desk, id: otherId, plan, ticket } = yield* Zenobia.lived;
      const { id } = yield* World.addCustomer("Grace Hopper", { email: Email.make("grace@example.org") });
      // Both have what there is room for only once in an account.
      yield* Effect.forEach([id, otherId], (each) => World.onAccount(each, Affiliates.join()), { discard: true });
      yield* World.addPayMethod(id, "card-of-zenobia");
      yield* World.addPayMethod(id, "another card");
      yield* World.onAccount(
        id,
        CustomFields.answer(
          { _tag: "Customer", customerId: id },
          { nickname: Redacted.make("Amazing Grace") },
          "customer",
        ),
      );
      // Somebody is in both, and has written in one of them.
      const { email, userId } = contact;
      const rights = World.rightsTo("support");
      yield* Desk.addContact(id, { userId, email, name: "B. Quill", rights, joinedAt: yield* DateTime.now });
      yield* operation(
        Effect.gen(function* () {
          const writer = yield* Writer;
          const project = yield* known(writer.query.projects.findFirst({ where: { customerId: otherId } }));
          yield* writer.insert(tables.projectMessages).values({
            projectId: project.id,
            contactId: contact.id,
            isStaff: false,
            toCustomer: true,
            message: "Is it ready?",
          });
          yield* writer.update(tables.tickets).set({ contactId: contact.id }).where(eq(tables.tickets.id, ticket.id));
        }),
      );
      yield* World.running(id, plan);
      yield* Desk.open(id, desk);
      yield* Desk.open(otherId, desk);
      yield* World.work;
      // One campaign leaves out both, and another one only the one that goes.
      yield* Effect.forEach([[id, otherId], [otherId]], (leftOut) =>
        Effect.gen(function* () {
          const campaign = yield* operation(
            Campaigns.add({
              name: "Spring",
              conditions: anyCustomer,
              draft: { en: { subject: "News", body: "Something is new." } },
              isMarketing: false,
              portion: 2,
              minutes: 5,
              failureLimit: null,
            }),
          );
          yield* Effect.forEach(leftOut, (each) => operation(Campaigns.exclude(campaign, each, true)));
        }),
      );
      // What staff read once a day names an account, and leads there.
      yield* Effect.forEach([id, otherId], (each, nth) =>
        operation(
          Digests.keep({
            adminId: admin,
            mailId: MailId.make(`6f0c1d2e-3b4a-7c5d-8e6f-7a8b9c0d1e2${nth}`),
            subject: "Changed",
            link: `https://example.com/admin/customers/${each}`,
            names: [each],
          }),
        ),
      );

      const before = yield* everything;
      yield* merge(id, otherId, {
        facts: { name: "other", email: "other", phone: "other", address: "other" },
        answers: { [FieldKey.make("nickname")]: "other" },
      });
      assert.notDeepEqual(yield* everything, before);
      assert.deepStrictEqual(yield* viewOf(id), {
        former: { name: "Zenobia Quill", email: Zenobia.email },
        until: CalendarDate.make("2025-01-22"),
        hindrance: null,
      });
      assert.strictEqual(yield* split(id), otherId);
      const after = yield* everything;
      assert.deepStrictEqual(
        { gone: Array.difference(before, after), added: Array.difference(after, before) },
        { gone: [], added: [] },
      );
      assert.isNull(yield* viewOf(id));
      assert.strictEqual(yield* Desk.answerOf(split(id)), "NotFound");
    }),
  );

  test.effect("take along what has been done since with what is theirs", () =>
    Effect.gen(function* () {
      const { id, invoice, otherId, plan, service, their, theirs } = yield* two;
      const desk = yield* Desk.addDepartment("Help");
      yield* merge(id, otherId);
      yield* World.pay({ customerId: id, id: their.id }, "theirs");
      yield* Zenobia.logMail(id, Zenobia.email, { _tag: "InvoicePaid", invoiceId: their.id });
      yield* Zenobia.logMail(id, Zenobia.email, { _tag: "InvoicePaid", invoiceId: invoice.id });
      const ticket = yield* Desk.open(id, desk, theirs.id);
      const general = yield* Desk.open(id, desk);
      const { invoice: fresh } = yield* World.order(id, { products: [World.cartProduct(plan)] });
      yield* World.work;

      const told = yield* Desk.telling(split(id));
      assert.deepStrictEqual(told, ["AccountsSplit to Person", "AccountsSplit to Person"]);
      const { read } = yield* Database;
      assert.deepStrictEqual(yield* Effect.forEach([invoice.id, fresh.id, their.id], accountOf), [id, id, otherId]);
      World.isWith(yield* World.invoiceNow(their.id), { status: "paid", paid: 1000 });
      const payments = yield* read.query.transactions.findMany({ where: { customerId: otherId, reference: "theirs" } });
      assert.lengthOf(payments, 1);
      assert.strictEqual((yield* World.serviceNow(service.id)).customerId, id);
      assert.strictEqual((yield* World.serviceNow(theirs.id)).customerId, otherId);
      const tickets = yield* read.query.tickets.findMany({ columns: { id: true, customerId: true } });
      assert.sameDeepMembers(tickets, [
        { id: ticket.id, customerId: otherId },
        { id: general.id, customerId: id },
      ]);
      // The mails and the log about it went along.
      const mails = yield* read.query.emailLogs.findMany({ where: { message: "InvoicePaid", customerId: otherId } });
      assert.lengthOf(mails, 1);
      assert.strictEqual(yield* World.creditOf(otherId), 1500);
      assert.strictEqual(yield* World.creditOf(id), 0);
    }),
  );

  test.effect("tell the errand of staff who changed something of both, and each what was changed of theirs", () =>
    Effect.gen(function* () {
      const { id, otherId, service, theirs } = yield* two;
      const adminId = yield* Desk.addAdmin("Ida");
      yield* merge(id, otherId);
      const token = yield* Desk.actFor(id, adminId, { mayChange: true, reason: "A call" });
      const session = Option.getOrThrow(yield* Sessions.customerOf(token, Desk.ip));
      yield* Effect.forEach([service, theirs], (each) =>
        Desk.doingIn(session, Endings.request(each.id, { kind: "end_of_period", reason: "", stopDomain: false })),
      );
      yield* split(id);
      // What they saw is another account now.
      assert.isTrue(Option.isNone(yield* Sessions.customerOf(token, Desk.ip)));
      const { read } = yield* Database;
      const errands = yield* read.query.errands.findMany({ with: { activities: { columns: { customerId: true } } } });
      World.isWith(errands[0], { customerId: id });
      const named = yield* read.query.activities.findMany({
        columns: { customerId: true, errandId: true },
        where: { errandId: { isNotNull: true } },
      });
      assert.sameMembers(Array.map(named, Struct.get("customerId")), [id, otherId]);
      assert.deepStrictEqual(
        Array.map(errands, ({ activities }) => activities.length),
        [1],
      );
    }),
  );

  test.effect("leave whoever came in with the other one without a way into this one", () =>
    Effect.gen(function* () {
      const { id, otherId } = yield* two;
      const [mine, former] = [yield* World.ownerOf(id), yield* World.ownerOf(otherId)];
      const { read } = yield* Database;
      const people = read.query.contacts.findMany({ columns: { customerId: true, userId: true } });
      yield* merge(id, otherId);
      assert.deepStrictEqual(yield* people, [{ customerId: id, userId: former.id }]);
      yield* split(id);
      assert.deepStrictEqual(yield* people, []);
      assert.strictEqual((yield* World.ownerOf(id)).id, mine.id);
      assert.strictEqual((yield* World.ownerOf(otherId)).id, former.id);
    }),
  );

  test.effect("give back to each the people who were invited, and offer neither to anybody", () =>
    Effect.gen(function* () {
      const { id, otherId } = yield* two;
      const { read } = yield* Database;
      // Whoever has the one was invited to the other, and somebody to theirs.
      const mine = yield* invite(id, { email: Email.make("office0@example.org") });
      const guest = yield* invite(otherId);
      const invitations = Effect.map(
        read.query.invitations.findMany({ orderBy: { contactId: "asc" } }),
        Array.map(Struct.omit(["sentAt", "expiresAt"])),
      );
      const before = yield* invitations;
      assert.lengthOf(before, 2);
      yield* merge(id, otherId);
      assert.deepStrictEqual(Array.map(yield* invitations, Struct.get("contactId")), [guest.id]);

      const member = yield* Desk.addMember(id, { email: Email.make("mia@example.org") });
      const until = CalendarDate.make("2025-01-20");
      yield* World.onAccount(id, Handovers.offer({ contactId: member.id, role: "everything", until }));
      yield* split(id);
      assert.deepStrictEqual(yield* invitations, before);
      assert.deepStrictEqual(yield* read.query.handovers.findMany(), []);
      const places = yield* read.query.contacts.findMany({ columns: { id: true, customerId: true, userId: true } });
      assert.sameDeepMembers(places, [
        { id: mine.id, customerId: id, userId: null },
        { id: guest.id, customerId: otherId, userId: null },
        { id: member.id, customerId: id, userId: member.userId },
      ]);
    }),
  );

  test.effect("let nobody back in who was shown out of the one that both were", () =>
    Effect.gen(function* () {
      const { id, otherId } = yield* two;
      const { read } = yield* Database;
      const { email, id: place, userId } = yield* Desk.addMember(id, { email: Email.make("mia@example.org") });
      const rights = World.rightsTo("support");
      yield* Desk.addContact(otherId, { userId, email, name: "Mia", rights, joinedAt: yield* DateTime.now });
      yield* merge(id, otherId);
      yield* World.onAccount(id, Contacts.remove(place));
      yield* split(id);
      assert.deepStrictEqual(yield* read.query.contacts.findMany({ where: { userId } }), []);
    }),
  );

  test.effect("give nobody back what was taken from them in the one that both were", () =>
    Effect.gen(function* () {
      const { id, otherId } = yield* two;
      const { read } = yield* Database;
      const joinedAt = yield* DateTime.now;
      /** Has a place in both, with rights of its own in each. */
      const inBoth = Effect.fnUntraced(function* (email: Email, there: Rights) {
        const here = yield* Desk.addMember(id, { email, rights: World.rightsTo("billing", "support") });
        const theirs = yield* Desk.addContact(otherId, {
          userId: here.userId,
          email,
          name: "Mia",
          rights: there,
          joinedAt,
        });
        return { here: here.id, there: theirs.id };
      });
      const wide = World.rightsTo("services", "billing", "support");
      const mia = yield* inBoth(Email.make("mia@example.org"), wide);
      const cas = yield* inBoth(Email.make("cas@example.org"), World.rightsTo("billing"));
      const ben = yield* inBoth(Email.make("ben@example.org"), wide);
      yield* merge(id, otherId);
      for (const { here } of [mia, cas])
        yield* World.onAccount(id, Contacts.editRights(here, World.rightsTo("support")));
      yield* split(id);
      const rightsOf = (contactId: ContactId) =>
        Effect.map(read.query.contacts.findFirst({ where: { id: contactId } }), (contact) => contact?.rights);
      assert.deepStrictEqual(yield* rightsOf(mia.there), World.rightsTo("support"));
      // Nothing of what Cas had there is left to them.
      assert.isUndefined(yield* rightsOf(cas.there));
      assert.deepStrictEqual(yield* rightsOf(ben.there), wide);
    }),
  );

  test.effect("are offered to nobody any more, also not to somebody who came from the other one", () =>
    Effect.gen(function* () {
      const { id, otherId } = yield* two;
      const { read } = yield* Database;
      const theirs = yield* Desk.addMember(otherId, { email: Email.make("mia@example.org") });
      yield* merge(id, otherId);
      const until = CalendarDate.make("2025-01-20");
      yield* World.onAccount(id, Handovers.offer({ contactId: theirs.id, role: "everything", until }));
      yield* split(id);
      assert.deepStrictEqual(yield* read.query.handovers.findMany(), []);
      World.isWith(yield* read.query.contacts.findFirst({ where: { id: theirs.id } }), { customerId: otherId });
    }),
  );

  test.effect("have bills of their own and credit of their own as long as they can be split", () =>
    Effect.gen(function* () {
      const { id, otherId, service, theirs } = yield* two;
      yield* World.liveThrough("2025-01-28");
      yield* merge(id, otherId);
      yield* World.liveThrough("2025-02-01");
      const { read } = yield* Database;
      const renewals = yield* read.query.invoiceItems.findMany({
        where: { periodStart: CalendarDate.make("2025-02-15") },
        with: { invoice: true },
      });
      assert.sameDeepMembers(
        Array.map(renewals, ({ invoice, serviceId }) => [serviceId, invoice.status, invoice.credit]),
        [
          [service.id, "unpaid", Amount.zero],
          [theirs.id, "paid", amount(1000)],
        ],
      );
      assert.lengthOf(Array.dedupe(Array.map(renewals, Struct.get("invoiceId"))), 2);
      assert.strictEqual(yield* Desk.answerOf(split(id)), "done");
      assert.strictEqual(yield* World.creditOf(otherId), 500);
    }),
  );
});

/** Leaves a payment method with an account, which is named like its token. */
const keepCard = (customerId: CustomerId, name: string) =>
  World.tell({ _tag: "Kept", customerId, kept: { token: Redacted.make(name), label: name, expires: "2030-01" } });

const cardsOf = (id: CustomerId) =>
  Effect.map(inquiry(ofAccount(id)(Payments.methods)), Array.map(Struct.get("label")));

/** With what each of some invoices was paid. */
const paidWith = (invoices: ReadonlyArray<InvoiceId>) =>
  Database.use(({ read }) =>
    Effect.forEach(invoices, (invoiceId) =>
      Effect.map(
        read.query.allocations.findMany({ where: { invoiceId }, with: { transaction: true } }),
        Array.map(({ transaction }) => transaction.method),
      ),
    ),
  );

layer(World.layer, { buildPerTest: true })("The payment methods of two accounts that can be split", (test) => {
  /** The invoice that is due next of each account, some days before it is charged. */
  const dueOf = Effect.fnUntraced(function* (accounts: ReadonlyArray<CustomerId>) {
    const { read } = yield* Database;
    yield* World.liveThrough("2025-02-01");
    const due = yield* Effect.forEach(accounts, (customerId) =>
      known(read.query.invoices.findFirst({ where: { customerId, dueOn: CalendarDate.make("2025-02-15") } })),
    );
    yield* World.liveThrough("2025-02-12");
    return Array.map(due, Struct.get("id"));
  });

  /** Two accounts of which each pays for a service by itself. */
  const both = Effect.gen(function* () {
    const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
    const { id } = yield* World.addCustomer("Lena Schmidt", { email: Email.make("lena@example.org") });
    const { id: otherId } = yield* World.addCustomer("Schmidt & Co.", { email: Email.make("office@example.org") });
    yield* World.running(id, plan);
    yield* World.running(otherId, plan);
    return { id, otherId };
  });

  test.effect("are charged by themselves each for what is theirs", () =>
    Effect.gen(function* () {
      const { id, otherId } = yield* both;
      yield* keepCard(id, "Card of Lena");
      yield* keepCard(otherId, "Card of the office");
      const due = yield* dueOf([id, otherId]);
      yield* merge(id, otherId);
      yield* World.liveThrough("2025-02-15");
      assert.deepStrictEqual(yield* paidWith(due), [["Card of Lena"], ["Card of the office"]]);
    }),
  );

  test.effect("pay for nothing of the other one, also if that has none", () =>
    Effect.gen(function* () {
      const { id, otherId } = yield* both;
      yield* keepCard(id, "Card of Lena");
      const due = yield* dueOf([id, otherId]);
      yield* merge(id, otherId);
      yield* World.liveThrough("2025-02-15");
      assert.deepStrictEqual(yield* paidWith(due), [["Card of Lena"], []]);
    }),
  );

  test.effect("are named to staff as they are charged", () =>
    Effect.gen(function* () {
      const { id, otherId } = yield* both;
      // Only the other one has left a card, so only its invoice is charged by itself.
      yield* keepCard(otherId, "Card of the office");
      const due = yield* dueOf([id, otherId]);
      yield* merge(id, otherId);
      const { entries } = yield* inquiry(InvoiceList.list({ customerId: id }));
      const wayOf = (invoiceId: InvoiceId) => Array.findFirst(entries, (entry) => entry.id === invoiceId);
      const named = Array.map(due, (invoiceId) => Option.getOrUndefined(wayOf(invoiceId))?.way?.method?.label);
      assert.deepStrictEqual(named, [undefined, "Card of the office"]);
      const nextOf = Effect.fnUntraced(function* (invoiceId: InvoiceId) {
        const ahead = yield* inquiry(Ahead.of([invoiceId]));
        return Option.getOrUndefined(HashMap.get(ahead, invoiceId))?.next?.step;
      });
      const [mine, theirs] = yield* Effect.forEach(due, nextOf);
      assert.notStrictEqual(mine, "charge");
      assert.strictEqual(theirs, "charge");
    }),
  );

  test.effect("are in neither of them if one was removed that both had", () =>
    Effect.gen(function* () {
      const { id, otherId } = yield* both;
      yield* Effect.forEach([id, otherId], (each) => keepCard(each, "The same card"), { discard: true });
      yield* merge(id, otherId);
      const [method] = yield* inquiry(ofAccount(id)(Payments.methods));
      yield* Payments.forget(id, (yield* known(Effect.succeed(method))).id);
      yield* split(id);
      assert.deepStrictEqual([yield* cardsOf(id), yield* cardsOf(otherId)], [[], []]);
    }),
  );

  test.effect("pay for both if they were left with the one that both have become", () =>
    Effect.gen(function* () {
      const { id, otherId } = yield* both;
      yield* keepCard(id, "Card of Lena");
      const due = yield* dueOf([id, otherId]);
      yield* merge(id, otherId);
      yield* keepCard(id, "Another card");
      yield* World.liveThrough("2025-02-15");
      assert.deepStrictEqual(yield* paidWith(due), [["Card of Lena"], ["Another card"]]);
    }),
  );

  test.effect("go to the account of whoever has left them since, and are forgotten if that is open", () =>
    Effect.gen(function* () {
      const { id, otherId } = yield* both;
      const [mine, former] = [yield* World.ownerOf(id), yield* World.ownerOf(otherId)];
      const member = yield* Desk.addMember(otherId, { email: Email.make("mia@example.org") });
      const inBoth = yield* Desk.addMember(id, { email: Email.make("tom@example.org") });
      yield* Desk.addContact(otherId, {
        userId: inBoth.userId,
        email: inBoth.email,
        name: "Tom",
        rights: World.rightsTo("billing"),
        joinedAt: yield* DateTime.now,
      });
      yield* merge(id, otherId);
      const { read } = yield* Database;
      const people = { mine: mine.id, former: former.id, member: member.userId, both: inBoth.userId };
      yield* Effect.forEach(Record.toEntries(people), ([name, userId]) =>
        Effect.gen(function* () {
          yield* keepCard(id, name);
          yield* operation(
            Writer.use((writer) =>
              writer.update(tables.payMethods).set({ userId }).where(eq(tables.payMethods.label, name)),
            ),
          );
        }),
      );
      yield* keepCard(id, "nobody");
      yield* split(id);
      assert.deepStrictEqual([yield* cardsOf(id), yield* cardsOf(otherId)], [["mine"], ["former", "member"]]);
      assert.lengthOf(yield* read.query.payMethods.findMany(), 3);
      yield* World.work;
      const { calls } = yield* World.Outside;
      const forgotten = Array.filter(yield* Ref.get(calls), String.startsWith("forget"));
      assert.sameMembers(forgotten, ["forget both", "forget nobody"]);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("Two accounts that have grown together", (test) => {
  test.effect("stay one, and tell because of what", () =>
    Effect.gen(function* () {
      const { id, invoice, otherId, their } = yield* two;
      const admin = yield* Desk.addAdmin("Ida");
      yield* merge(id, otherId);
      yield* World.onAccount(id, Rewriting.merge({ invoices: [invoice.id, their.id] }));
      const { read } = yield* Database;
      const joined = yield* read.query.invoices.findFirst({ where: { status: "unpaid" }, orderBy: { id: "desc" } });
      const view = yield* viewOf(id).pipe(Desk.asAdmin(admin));
      const record = view?.hindrance?.record;
      assert(record?._tag === "Invoice");
      assert.strictEqual(record.invoice.id, joined?.id);
      assert.strictEqual(yield* Desk.answerOf(split(id)), "accounts_grown_together");
    }),
  );

  test.effect("are so too once the credit of the one has paid for the other", () =>
    Effect.gen(function* () {
      const { id, invoice, otherId } = yield* two;
      const admin = yield* Desk.addAdmin("Ida");
      yield* merge(id, otherId);
      yield* World.onAccount(id, Billing.payFromCredit(invoice.id));
      const view = yield* viewOf(id).pipe(Desk.asAdmin(admin));
      const record = view?.hindrance?.record;
      assert(record?._tag === "Invoice");
      assert.strictEqual(record.invoice.id, invoice.id);
      assert.strictEqual(yield* Desk.answerOf(split(id)), "accounts_grown_together");
    }),
  );
});

layer(World.layer, { buildPerTest: true })("Two accounts that are one for good", (test) => {
  test.effect("are so after seven days, and only then pay with the credit of both what is open", () =>
    Effect.gen(function* () {
      const { id, invoice, otherId } = yield* two;
      yield* merge(id, otherId);
      yield* World.liveThrough("2025-01-22");
      assert.isNotNull(yield* viewOf(id));
      World.isWith(yield* World.invoiceNow(invoice.id), { credit: 0 });
      yield* World.liveThrough("2025-01-23");
      assert.isNull(yield* viewOf(id));
      World.isWith(yield* World.invoiceNow(invoice.id), { credit: 1000, status: "paid" });
      assert.strictEqual(yield* Desk.answerOf(split(id)), "NotFound");
    }),
  );

  test.effect("are so at once if the account goes on into another one, or is erased", () =>
    Effect.gen(function* () {
      const { read } = yield* Database;
      const mergers = read.query.mergers.findMany({ columns: { customerId: true, formerId: true } });
      const one = yield* two;
      yield* merge(one.id, one.otherId);
      const { id: third } = yield* World.addCustomer("Grace Hopper");
      yield* merge(third, one.id);
      assert.deepStrictEqual(yield* mergers, [{ customerId: third, formerId: one.id }]);
      yield* split(third);
      assert.strictEqual((yield* World.serviceNow(one.theirs.id)).customerId, one.id);

      const { id: gone } = yield* World.addCustomer("Hanako Sato");
      yield* merge(third, gone);
      yield* World.onAccount(third, Erasure.erase(true));
      assert.deepStrictEqual(yield* mergers, []);
    }),
  );

  test.effect("are so once the person is deleted who had the other one", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Lena Schmidt");
      const { id: otherId } = yield* World.addCustomer("Schmidt & Co.", { isProven: false });
      const { id: owner } = yield* World.ownerOf(otherId);
      yield* merge(id, otherId);
      yield* operation(Users.remove(owner));
      assert.isNull(yield* viewOf(id));
    }),
  );

  test.effect("are so for a plugin too, which finds both of them until then", () =>
    Effect.gen(function* () {
      const client = yield* SqlClient.SqlClient;
      yield* client`create schema loyalty`;
      yield* client`create table loyalty.points (member uuid primary key references public.customers, points integer not null)`;
      const { id } = yield* World.addCustomer("Lena Schmidt");
      const { id: otherId } = yield* World.addCustomer("Schmidt & Co.");
      yield* client`insert into loyalty.points values (${id}, 3), (${otherId}, 4)`;
      const points = client`select member::text, points from loyalty.points order by points`;
      const both = yield* points;
      yield* merge(id, otherId);
      assert.deepStrictEqual(yield* points, [{ member: id, points: 3 }]);
      yield* split(id);
      assert.deepStrictEqual(yield* points, both);

      const loyalty: Holders.Holder = {
        name: "loyalty",
        erase: () => Effect.void,
        merge: (merged, remaining) =>
          Effect.andThen(
            client`update loyalty.points set points = points + (select points from loyalty.points where member = ${merged}) where member = ${remaining}`,
            client`delete from loyalty.points where member = ${merged}`,
          ),
      };
      yield* merge(id, otherId);
      yield* World.liveThrough("2025-01-23").pipe(Effect.provideService(Holders.Holders, [loyalty]));
      assert.deepStrictEqual(yield* points, [{ member: id, points: 7 }]);
    }),
  );
});

const Violation = Schema.Struct({ constraint: Schema.String });

/** The rule of the database that some statements break when they are to stay. */
const brokenBy = Effect.fnUntraced(function* <A>(work: Effect.Effect<A, SqlError.SqlError>) {
  const client = yield* SqlClient.SqlClient;
  const held = client`set constraints all immediate`;
  const error = yield* Effect.flip(client.withTransaction(Effect.andThen(work, held)));
  return (yield* Schema.decodeUnknownEffect(Violation)(error.reason.cause)).constraint;
});

layer(World.layer, { buildPerTest: true })("The database lets nobody", (test) => {
  test.effect("be an account that is part of another one", () =>
    Effect.gen(function* () {
      const client = yield* SqlClient.SqlClient;
      const { id, otherId } = yield* two;
      yield* merge(id, otherId);
      const back = client`insert into customers select back.* from mergers, jsonb_populate_record(null::customers, former || '{"credit": 0}') as back`;
      assert.strictEqual(yield* brokenBy(back), "mergers_former_gone");
      const { id: third } = yield* World.addCustomer("Grace Hopper");
      const both = client`insert into mergers (id, customer_id, former_id, owner_id, former, until)
        select gen_random_uuid(), ${third}, id, owner_id, to_jsonb(customers), '2025-01-22' from customers where id = ${id}`;
      assert.strictEqual(yield* brokenBy(both), "mergers_former_gone");
    }),
  );

  test.effect("have anything belong to such an account", () =>
    Effect.gen(function* () {
      const client = yield* SqlClient.SqlClient;
      const { id, invoice, otherId } = yield* two;
      yield* merge(id, otherId);
      yield* World.pay(invoice, "first");
      const give = (table: string) => brokenBy(client`update ${client(table)} set customer_id = ${otherId}`);
      for (const table of ["invoices", "transactions", "credit_entries", "services", "orders"]) {
        assert.strictEqual(yield* give(table), "accounts_currency_differs");
      }
      assert.strictEqual(yield* give("contacts"), "contacts_customer_id_customers_id_fkey");
    }),
  );

  test.effect("move books but from the one to the other", () =>
    Effect.gen(function* () {
      const client = yield* SqlClient.SqlClient;
      const { id, invoice, otherId } = yield* two;
      const { id: third } = yield* World.addCustomer("Grace Hopper");
      yield* World.pay(invoice, "first");
      yield* merge(id, otherId);
      for (const table of ["invoices", "transactions", "credit_entries"]) {
        const given = client`update ${client(table)} set customer_id = ${third}`;
        assert.strictEqual(yield* brokenBy(given), "books_move_whole");
      }
    }),
  );

  test.effect("split two accounts and leave a record of the one with the other", () =>
    Effect.gen(function* () {
      const client = yield* SqlClient.SqlClient;
      const { id, otherId, their } = yield* two;
      yield* World.pay(their, "theirs");
      yield* merge(id, otherId);
      const torn = Effect.gen(function* () {
        yield* client`select bring_back(id) from mergers`;
        // Its payment and the order that it is for stay behind.
        yield* client`update invoices set customer_id = ${otherId} where id = ${their.id}`;
        yield* client`delete from mergers`;
      });
      assert.strictEqual(yield* brokenBy(torn), "mergers_apart");
    }),
  );

  test.effect("split two accounts of which one has paid with the credit of the other", () =>
    Effect.gen(function* () {
      const client = yield* SqlClient.SqlClient;
      const { id, invoice, otherId } = yield* two;
      yield* merge(id, otherId);
      yield* World.onAccount(id, Billing.payFromCredit(invoice.id));
      assert.strictEqual(yield* brokenBy(client`select split_account(id) from mergers`), "customers_credit_covers");
    }),
  );

  test.effect("have a record in two mergers", () =>
    Effect.gen(function* () {
      const client = yield* SqlClient.SqlClient;
      const { id, otherId } = yield* two;
      yield* merge(id, otherId);
      const again = client`insert into mergers (id, customer_id, former_id, owner_id, former, until)
        select gen_random_uuid(), customer_id, gen_random_uuid(), owner_id, former, until from mergers`;
      assert.strictEqual(yield* brokenBy(again), "mergers_customer_once");
      const { id: third } = yield* World.addCustomer("Grace Hopper");
      const elsewhere = client`insert into mergers (id, customer_id, former_id, owner_id, former, until)
        select gen_random_uuid(), ${third}, former_id, owner_id, former, until from mergers`;
      assert.strictEqual(yield* brokenBy(elsewhere), "mergers_former_once");
    }),
  );
});

const sum = <A>(rows: ReadonlyArray<A>, of: (row: A) => number) => Number.sumAll(Array.map(rows, of));

/** What the books of an account come to. */
const booksOf = Effect.fnUntraced(function* (customerId: CustomerId) {
  const { read } = yield* Database;
  const [customer, invoices, entries, transactions] = yield* Effect.all([
    read.query.customers.findFirst({ where: { id: customerId } }),
    read.query.invoices.findMany({ where: { customerId } }),
    read.query.creditEntries.findMany({ where: { customerId } }),
    read.query.transactions.findMany({ where: { customerId } }),
  ]);
  const credit = sum(entries, Struct.get("amount"));
  // What the account says it has is what its entries come to.
  assert.strictEqual(customer?.credit ?? 0, credit);
  return {
    credit,
    billed: sum(invoices, Struct.get("total")),
    paid: sum(invoices, Struct.get("paid")),
    fromCredit: sum(invoices, Struct.get("credit")),
    received: sum(transactions, Struct.get("amount")),
    count: invoices.length,
  };
});
type Books = Effect.Success<ReturnType<typeof booksOf>>;

const combined = (one: Books, other: Books, by: (one: number, other: number) => number): Books => ({
  credit: by(one.credit, other.credit),
  billed: by(one.billed, other.billed),
  paid: by(one.paid, other.paid),
  fromCredit: by(one.fromCredit, other.fromCredit),
  received: by(one.received, other.received),
  count: by(one.count, other.count),
});

const some = <A>(from: ReadonlyArray<A>) =>
  Array.isReadonlyArrayNonEmpty(from) ? Effect.asSome(Random.choice(from)) : Effect.succeedNone;

/** What somebody does with one of two accounts that are one, and whether that has to do with the first or with the other. */
interface Deed {
  readonly isTheirs: boolean;
  /** It has to do with both of them. */
  readonly isMixed?: true;
}

layer(World.layer, { buildPerTest: true })("Whatever is done in the seven days", (test) => {
  /** Does one thing that may be done, by chance, or nothing if there is nothing to do it with. */
  const something = Effect.fnUntraced(function* (
    id: CustomerId,
    plan: ProductId,
    isTheirs: (invoiceId: InvoiceId) => boolean,
    name: string,
  ) {
    const open = yield* World.unpaid(id);
    const invoice = yield* some(open);
    const nothing: Deed = { isTheirs: false };
    const withInvoice = <E, R>(does: (invoiceId: InvoiceId) => Effect.Effect<unknown, E, R>) =>
      Option.match(invoice, {
        onNone: () => Effect.succeed(nothing),
        onSome: ({ id: invoiceId }) => Effect.as(does(invoiceId), { isTheirs: isTheirs(invoiceId) }),
      });
    const kind = yield* Random.choice(["pay", "part", "cancel", "order", "credit", "write", "take", "join"]);
    switch (kind) {
      case "pay":
        return yield* withInvoice((invoiceId) => World.pay({ customerId: id, id: invoiceId }, name));
      case "part":
        return yield* withInvoice((invoiceId) => World.pay({ customerId: id, id: invoiceId }, name, 100));
      case "cancel":
        return yield* withInvoice((invoiceId) =>
          World.onAccount(id, Billing.cancel(invoiceId, { reason: "", time: "waived" })),
        );
      case "order":
        yield* World.order(id, { products: [World.cartProduct(plan)] });
        return nothing;
      case "credit":
        yield* World.onAccount(id, Ledger.grant(amount(300), { _tag: "Adjusted", note: name }));
        return nothing;
      case "write":
        yield* World.onAccount(
          id,
          Billing.write({
            due: World.begin,
            notes: "",
            lines: [{ description: name, amount: amount(700), taxable: true }],
          }),
        );
        return nothing;
      case "take": {
        // Credit of the one can pay for the other then, which is seen from the entries alone.
        const credit = yield* World.creditOf(id);
        return credit === 0
          ? nothing
          : yield* withInvoice((invoiceId) => World.onAccount(id, Billing.payFromCredit(invoiceId)));
      }
      case "join": {
        if (open.length < 2) return nothing;
        const chosen = Array.take(yield* Random.shuffle(open), 2);
        const sides = Array.dedupe(Array.map(chosen, ({ id: invoiceId }) => isTheirs(invoiceId)));
        yield* World.onAccount(id, Rewriting.merge({ invoices: Array.map(chosen, Struct.get("id")) }));
        const isBoth = sides.length > 1;
        return isBoth ? { isTheirs: false, isMixed: true as const } : { isTheirs: sides[0] ?? false };
      }
    }
    return nothing;
  });

  // Each seed takes some seconds, so no test tries all 24 of them.
  test.effect.each([1, 7, 13, 19])("leaves two accounts whose books balance, or one, from seed %i on", (first) =>
    Effect.forEach(Array.range(first, first + 5), (seed) =>
      Effect.gen(function* () {
        const { id, otherId, plan } = yield* twoOf(seed);
        const { read } = yield* Database;
        let mine = yield* booksOf(id);
        let theirs = yield* booksOf(otherId);
        const moved = new Set(
          Array.map(
            yield* read.query.invoices.findMany({ where: { customerId: otherId }, columns: { id: true } }),
            Struct.get("id"),
          ),
        );
        yield* merge(id, otherId);
        assert.deepStrictEqual(yield* booksOf(id), combined(mine, theirs, Number.sum));
        let isMixed = false;
        for (const step of Array.range(1, yield* Random.nextIntBetween(1, 9))) {
          const before = yield* booksOf(id);
          const ids = read.query.invoices.findMany({ where: { customerId: id }, columns: { id: true } });
          const had = new Set(Array.map(yield* ids, Struct.get("id")));
          const deed: Deed = yield* something(id, plan, (each) => moved.has(each), `${seed} ${step}`);
          const by = combined(yield* booksOf(id), before, Number.subtract);
          if (deed.isTheirs) {
            theirs = combined(theirs, by, Number.sum);
            for (const { id: each } of yield* ids) if (!had.has(each)) moved.add(each);
          } else mine = combined(mine, by, Number.sum);
          isMixed ||= deed.isMixed === true;
        }
        const isShort = mine.credit < 0 || theirs.credit < 0;
        const told = yield* Desk.answerOf(split(id));
        const isSplit = !isMixed && !isShort;
        if (!isSplit) {
          assert.strictEqual(told, "accounts_grown_together");
          assert.deepStrictEqual(yield* booksOf(id), combined(mine, theirs, Number.sum));
        } else {
          assert.strictEqual(told, "done");
          assert.deepStrictEqual(yield* booksOf(id), mine);
          assert.deepStrictEqual(yield* booksOf(otherId), theirs);
        }
        return isSplit;
      }).pipe(Random.withSeed(`split ${seed}`)),
    ).pipe(
      // Both happen, so neither is left untried.
      Effect.map((outcomes) => assert.sameMembers(Array.dedupe(outcomes), [true, false])),
    ),
  );
});
