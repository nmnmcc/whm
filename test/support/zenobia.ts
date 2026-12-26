/** Zenobia Quill, a customer in whose account much has happened. */
import { DateTime, Effect, Redacted } from "effect";
import { SecureRandom } from "effect/crypto";

import * as Amount from "#domain/Amount";
import { type Answers } from "#domain/CustomFields";
import { Destination, unconditional } from "#domain/Hooks";
import { type CustomerId, MailId } from "#domain/Ids";
import type { Message } from "#domain/Message";
import { PayoutAccount } from "#domain/Payouts";
import { Phone } from "#domain/Phone";
import { Email } from "#domain/Text";
import { Actor } from "#server/Actor";
import * as Attachments from "#server/Attachments";
import * as CustomerFiles from "#server/CustomerFiles";
import * as CustomerNotes from "#server/CustomerNotes";
import * as CustomFields from "#server/CustomFields";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Entrance from "#server/Entrance";
import * as Failures from "#server/Failures";
import * as Hooks from "#server/hooks/Hooks";
import * as JobStore from "#server/JobStore";
import * as Ledger from "#server/Ledger";
import * as Modules from "#server/Modules";
import { inquiry, ofAccount, operation } from "#server/Operation";
import * as PaymentLinks from "#server/PaymentLinks";
import * as PayoutRequests from "#server/PayoutRequests";
import * as Projects from "#server/Projects";
import * as Support from "#server/Support";

import { payByBank } from "./bank.ts";
import * as Desk from "./desk.ts";
import { blank } from "./projects.ts";
import * as World from "./world.ts";

export const email = Email.make("zenobia@quillworks.example");
export const contactEmail = Email.make("clerk@quillworks.example");

/** Writes down a mail as sent, as the postman does. */
export const logMail = (customerId: CustomerId | null, address: Email, message: Message) =>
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
        content: customerId === null ? null : message,
      });
    }),
  );

export const addCustomer = (values: Parameters<typeof World.addCustomer>[1] = {}) =>
  World.addCustomer("Zenobia Quill", {
    email,
    company: "Quillworks",
    phone: Phone.make("+15555550142"),
    address: { ...World.registrant.address, lines: ["7 Feather Lane"] },
    ...values,
  });

export const answer = (customerId: CustomerId, answers: Answers) =>
  World.onAccount(customerId, CustomFields.answer({ _tag: "Customer", customerId }, answers, "customer"));

/** An account in which much has happened, with something personal in every place that has room for it. */
export const lived = Effect.gen(function* () {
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
  yield* payByBank(
    { customerId: id, id: named.id },
    { name: "Zenobia Quill", account: "GB33BUKB20201555555555", text: "Domain of Zenobia" },
  );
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
  yield* Attachments.withFiles(
    [Desk.upload("letter of zenobia.pdf")],
    (files) => World.onAccount(id, CustomerFiles.send({ answersId: null, serviceId: service.id }, files)),
    "accounts",
  );
  yield* Desk.actFor(id, admin, { mayChange: true, reason: "Zenobia asked for it" });
  yield* Desk.actFor(id, admin, { as: contact.id });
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
      const since = yield* DateTime.now;
      yield* writer.insert(tables.followers).values({ email, language: "en", since });
      yield* writer
        .insert(tables.stockWaits)
        .values({ productId: plan, email, language: "en", quantity: 1, choices: [], since });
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
