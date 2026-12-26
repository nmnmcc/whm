import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, DateTime, Effect, Exit, Option, Redacted, Ref, String, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import { type AdminId, type CustomerId, FailureId, InvoiceId, MailId, UserId } from "#domain/Ids";
import type { Recipient } from "#domain/Job";
import type { TimelineFilter } from "#domain/Logs";
import type { Audience } from "#domain/Mailings";
import type { Message } from "#domain/Message";
import type { QuoteInput } from "#domain/Quotes";
import * as Rate from "#domain/Rate";
import { TicketNumber } from "#domain/Support";
import { CountryCode, CurrencyCode, Email, HostName } from "#domain/Text";
import type { CancelKind, StaffNotice } from "#domain/Vocabulary";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Endings from "#server/Endings";
import * as Filing from "#server/Filing";
import * as JobStore from "#server/JobStore";
import * as Logs from "#server/Logs";
import * as MailAccounts from "#server/MailAccounts";
import * as Mails from "#server/Mails";
import { ModuleError } from "#server/modules/ModuleError";
import { first, inquiry, known, operation } from "#server/Operation";
import * as Quotes from "#server/Quotes";
import { Vault } from "#server/security/Vault";
import * as Services from "#server/Services";
import * as Templates from "#server/Templates";

import * as Desk from "../support/desk.ts";
import * as Post from "../support/mail.ts";
import { wholeCountry } from "../support/places.ts";
import * as World from "../support/world.ts";

const email = (text: string) => Email.make(text);

const custom = (id: CustomerId, subject: string, body: string, isMarketing = false): Message => ({
  _tag: "Custom",
  draft: { en: { subject, body } },
  about: { _tag: "Customer", id },
  templateId: null,
  isMarketing,
});

const pune = {
  country: CountryCode.make("IN"),
  area: "",
  locality: "Pune",
  district: "",
  postcode: "411001",
  sortingCode: "",
  lines: ["1 Main Road"],
};

const filtersFor = (recipient: string): ReadonlyArray<TimelineFilter> => [
  { only: "failed" },
  { search: recipient },
  { search: "nobody@" },
];

/** How many mails of the log a filter leaves. */
const foundBy = (filter: TimelineFilter) => Effect.map(inquiry(Mails.log(filter)), ({ entries }) => entries.length);

const toCustomer = (id: CustomerId): Recipient => ({ _tag: "Customer", id });

const toStaff = (notice: StaffNotice): Recipient => ({ _tag: "Staff", notice });
const noOpen = () => Effect.die("A staff mail opened a sealed job.");

const entries = Database.use(({ read }) => read.query.emailLogs.findMany({ orderBy: { id: "asc" } }));
const onlyEntry = Effect.map(entries, (all) => {
  assert.lengthOf(all, 1);
  return Option.getOrThrow(Array.head(all));
});

const update = (id: CustomerId, values: Partial<typeof tables.customers.$inferInsert>) =>
  operation(Writer.use((writer) => writer.update(tables.customers).set(values).where(eq(tables.customers.id, id))));

/** An invoice for a plan that costs twelve dollars and a half a month. */
const bill = Effect.fnUntraced(function* (customerId: CustomerId) {
  const productId = yield* World.addProduct({ prices: { monthly: 1250 } });
  return yield* World.order(customerId, { products: [World.cartProduct(productId)] });
});

/** Opens a ticket in which one thing was said. */
const converse = Effect.fnUntraced(function* (
  values: Partial<typeof tables.tickets.$inferInsert>,
  said: Omit<typeof tables.ticketReplies.$inferInsert, "ticketId">,
) {
  const departmentId = yield* Desk.addDepartment("Support", { email: email("help@example.com") });
  const lastReplyAt = yield* DateTime.now;
  const accessKey = yield* Vault.use((vault) => vault.seal("ticket", Redacted.make("the key")));
  return yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const { id: ticketId } = yield* known(
        first(
          writer
            .insert(tables.tickets)
            .values({
              number: TicketNumber.make("ABCD2345"),
              source: "web",
              departmentId,
              subject: "Website",
              language: "en",
              copies: [],
              lastReplyAt,
              accessKey: values.guestEmail === undefined ? null : accessKey,
              ...values,
            })
            .returning(),
        ),
      );
      const { id: replyId } = yield* known(
        first(
          writer
            .insert(tables.ticketReplies)
            .values({ ...said, ticketId })
            .returning(),
        ),
      );
      return { ticketId, replyId };
    }),
  );
});

const guest = { guestName: "Bo", guestEmail: email("bo@example.net") };

layer(Post.layer, { buildPerTest: true })("Mails", (test) => {
  test.effect("are written in the language and by the conventions of each reader", () =>
    Effect.gen(function* () {
      const { email: owner, id } = yield* World.addCustomer("Asha Rao", { address: pune });
      yield* Desk.addContact(id, {
        email: email("buchhaltung@example.com"),
        name: "Kim",
        language: "de",
        copies: ["invoice"],
      });
      yield* Desk.addContact(id, { email: email("technik@example.com"), copies: ["product"] });
      const { invoice } = yield* bill(id);
      yield* Post.deliver(toCustomer(id), { _tag: "InvoiceCreated", invoiceId: invoice.id });

      assert.sameMembers([...(yield* Post.addressesWritten)], [owner, "buchhaltung@example.com"]);
      const own = yield* Post.letterTo(owner);
      assert.strictEqual(own.language, "en");
      assert.include(own.text, "Due date: 15 Jan 2025");
      assert.include(own.text, "$12.50");
      assert.include(own.text, `https://my.example/invoices/${invoice.id}`);
      const copy = yield* Post.letterTo("buchhaltung@example.com");
      assert.strictEqual(copy.language, "de");
      assert.match(copy.subject, new RegExp(`^Rechnung ${invoice.number}, 12,50\\s\\$, `, "u"));
      assert.include(copy.html, '<html lang="de">');

      const logged = yield* entries;
      assert.sameMembers(
        Array.map(logged, ({ language, recipient }) => `${recipient} ${language}`),
        [`${owner} en`, "buchhaltung@example.com de"],
      );
      for (const entry of logged) World.isWith(entry, { customerId: id, isOwn: true, error: null });
    }),
  );

  test.effect("go where the customer wants them, and to the account if nobody else gets them", () =>
    Effect.gen(function* () {
      const { email: owner, id } = yield* World.addCustomer("Asha Rao", { mailKinds: ["general"] });
      const { invoice } = yield* bill(id);
      yield* World.order(id, { domains: [World.cartDomain("example.com")] });
      const { id: domainId } = yield* World.onlyDomain;
      const readersOf = Effect.fnUntraced(function* (message: Message) {
        yield* Post.clear;
        yield* Post.deliver(toCustomer(id), message);
        return [...(yield* Post.addressesWritten)];
      });
      const aboutInvoice = readersOf({ _tag: "InvoiceCreated", invoiceId: invoice.id });
      const aboutDomain = readersOf({ _tag: "DomainRenewed", domainId });
      assert.deepStrictEqual(yield* aboutInvoice, [owner], "as long as the operator decides");

      yield* World.setRules({ chooseMails: true });
      assert.deepStrictEqual(yield* aboutInvoice, [owner]);
      assert.deepStrictEqual(yield* aboutDomain, [owner]);

      yield* Desk.addContact(id, { email: email("books@example.com"), copies: ["invoice"] });
      assert.deepStrictEqual(yield* aboutInvoice, ["books@example.com"]);
      assert.deepStrictEqual(yield* aboutDomain, [owner]);
      assert.deepStrictEqual(yield* readersOf(custom(id, "Your website", "Please call us.")), [owner]);
    }),
  );

  test.effect("with a link that lets someone in go to one person alone, and the log does not have the link", () =>
    Effect.gen(function* () {
      const customer = yield* World.addCustomer("Ada", { language: "fr" });
      const customerId = customer.id;
      const kim = yield* Desk.addMember(customerId, {
        email: email("kim@example.com"),
        name: "Kim",
        language: "ja",
        copies: ["general"],
      });
      const link = "https://my.example/password/secret-token";
      const person = { _tag: "User", id: kim.userId } as const;
      yield* Post.deliver(
        { _tag: "PersonAt", person, address: email("kim@example.com") },
        { _tag: "ResetPassword", link: Redacted.make(link), until: World.soon, from: null },
      );
      const letter = yield* Post.onlyLetter;
      assert.strictEqual(letter.to.address, "kim@example.com");
      assert.strictEqual(letter.language, "ja");
      assert.include(letter.text, link);
      assert.include(letter.html, `href="${link}"`);
      const entry = yield* onlyEntry;
      assert.notInclude(`${entry.subject}${entry.body}`, "secret-token");
      assert.include(entry.body, "••••••••");

      const owner = { _tag: "User", id: customer.ownerId } as const;
      const another = MailId.make("7f0c1d2e-3b4a-7c5d-8e6f-7a8b9c0d1e2f");
      yield* Post.deliver(
        { _tag: "PersonAt", person: owner, address: customer.email },
        { _tag: "VerifyEmail", link: Redacted.make(link), until: World.soon },
        another,
      );
      assert.deepStrictEqual([...(yield* Post.addressesWritten)], ["kim@example.com", customer.email]);
    }),
  );

  test.effect("with such a link never go to anyone else", () =>
    Effect.gen(function* () {
      const { email: address, id, ownerId } = yield* World.addCustomer();
      const message = {
        _tag: "Invitation",
        link: Redacted.make("https://my.example/password/token"),
        until: World.soon,
      } as const;
      const recipients: ReadonlyArray<Recipient> = [
        toCustomer(id),
        { _tag: "Addresses", customerId: id, to: [address] },
        { _tag: "Staff", notice: "tickets" },
        // They may sign in with another address by the time that it is sent.
        { _tag: "Person", person: { _tag: "User", id: ownerId } },
      ];
      yield* Effect.forEach(recipients, (recipient) =>
        Effect.map(Effect.exit(Post.deliver(recipient, message)), (exit) => assert.isTrue(Exit.hasDies(exit))),
      );
      assert.isEmpty(yield* Post.letters);
    }),
  );

  test.effect("do not let in who may not sign in any more", () =>
    Effect.gen(function* () {
      const message = {
        _tag: "ResetPassword",
        link: Redacted.make("https://my.example/password/token"),
        until: World.soon,
        from: null,
      } as const;
      const gone = UserId.make("01948a3e-0000-7000-8000-000000000000");
      const other = yield* Post.addAdmin({ email: email("joan@example.com"), name: "Joan", language: "zh-Hans" });
      const admin = yield* Post.addAdmin({ email: email("grace@example.com"), disabled: true });
      yield* Effect.forEach(
        [
          { _tag: "User", id: gone },
          { _tag: "Admin", id: admin.id },
        ] as const,
        (person) => Post.deliver({ _tag: "PersonAt", person, address: email("grace@example.com") }, message),
      );
      assert.isEmpty(yield* Post.letters);

      const person = { _tag: "Admin", id: other.id } as const;
      yield* Post.deliver({ _tag: "PersonAt", person, address: email("joan@example.com") }, message);
      const letter = yield* Post.onlyLetter;
      assert.strictEqual(letter.language, "zh-Hans");
      assert.include(letter.text, "joan@example.com");
      World.isWith(yield* onlyEntry, { customerId: null, isOwn: false });
    }),
  );

  test.effect("are not sent twice because the mail server did not take another one", () =>
    Effect.gen(function* () {
      const { email: owner, id } = yield* World.addCustomer();
      const colleague = "kim@example.com";
      yield* Desk.addContact(id, { email: email(colleague), copies: ["general"] });
      const send = Effect.exit(Post.deliver(toCustomer(id), { _tag: "Welcome" }));

      yield* Post.answer(colleague, "Unreachable");
      World.isWith(Option.getOrUndefined(Exit.findErrorOption(yield* send)), {
        reason: "Unreachable",
        detail: `${colleague}: Not now.`,
      });
      assert.deepStrictEqual([...(yield* Post.addressesWritten)], [owner]);
      const missing = Effect.map(entries, (all) => Array.findFirst(all, ({ recipient }) => recipient === colleague));
      World.isWith(Option.getOrUndefined(yield* missing), { sentAt: null, error: "Not now." });

      yield* Post.answer(colleague);
      assert.isTrue(Exit.isSuccess(yield* send));
      assert.deepStrictEqual([...(yield* Post.addressesWritten)], [owner, colleague]);
      assert.isNull(Option.getOrThrow(yield* missing).error);
      assert.lengthOf(yield* entries, 2);

      yield* send;
      assert.lengthOf(yield* Post.letters, 2);
    }),
  );

  test.effect("are given up if the mail server refuses them for good, and keep their ID if it does not", () =>
    Effect.gen(function* () {
      const { email: owner, id } = yield* World.addCustomer();
      yield* Post.answer(owner, "Refused");
      const error = yield* Effect.flip(Post.deliver(toCustomer(id), { _tag: "Welcome" }));
      World.isWith(error, { _tag: "ModuleError", reason: "Refused" });
      yield* Post.answer(owner);
      yield* Post.deliver(toCustomer(id), { _tag: "Welcome" });
      const { id: one } = yield* Post.onlyLetter;
      yield* operation(Writer.use((writer) => writer.delete(tables.emailLogs)));
      yield* Post.deliver(toCustomer(id), { _tag: "Welcome" });
      assert.deepStrictEqual(Array.map(yield* Post.letters, Struct.get("id")), [one, one]);
    }),
  );

  test.effect("go the way of the account that sends, and wait as long as that one is closed", () =>
    Effect.gen(function* () {
      const { email: owner, id } = yield* World.addCustomer();
      const send = Effect.exit(Post.deliver(toCustomer(id), { _tag: "Welcome" }));
      const account = {
        address: email("billing@example.com"),
        service: { _tag: "Google", clientId: "wsctl" },
        departmentId: null,
        sends: true,
        secretEndsOn: null,
        secret: Redacted.make("secret"),
      } as const;
      const accountId = yield* MailAccounts.add(account);
      World.isWith(Option.getOrUndefined(Exit.findErrorOption(yield* send)), {
        reason: "Unreachable",
        detail: `${owner}: Nobody has given the consent yet.`,
      });
      assert.isEmpty(yield* Post.letters);

      yield* MailAccounts.edit(accountId, { ...account, service: { _tag: "SendGrid" } });
      assert.isTrue(Exit.isSuccess(yield* send));
      assert.lengthOf(yield* Post.letters, 1);
      const routes = yield* World.Outside.use((outside) => Ref.get(outside.routes));
      assert.deepStrictEqual(
        Array.map(routes, (route) => [route?.from, route?.login.hostname]),
        [["billing@example.com", "smtp.sendgrid.net"]],
      );
    }),
  );

  test.effect("are only written down while the operator lets none go out, and are not sent later", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* World.setRules({ sendMails: false });
      const send = Post.deliver(toCustomer(id), { _tag: "Welcome" });
      yield* send;
      World.isWith(yield* onlyEntry, { sentAt: null, error: null });
      yield* World.setRules({ sendMails: true });
      yield* send;
      assert.isEmpty(yield* Post.letters);
    }),
  );

  test.effect("say nothing that is not so any more", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const { invoice } = yield* bill(id);
      yield* World.pay(invoice, "one");
      yield* World.work;
      yield* Post.clear;
      yield* Effect.forEach(["InvoiceCreated", "InvoiceReminder"] as const, (_tag) =>
        Post.deliver(toCustomer(id), { _tag, invoiceId: invoice.id }),
      );
      yield* Post.deliver(toCustomer(id), { _tag: "InvoiceOverdue", invoiceId: invoice.id, notice: 1 });
      yield* Effect.forEach(["PaymentPending", "PaymentFailed"] as const, (_tag) =>
        Post.deliver(toCustomer(id), { _tag, payableId: invoice.id }),
      );
      const gone = InvoiceId.make("01948a3e-0000-7000-8000-000000000000");
      yield* Post.deliver(toCustomer(id), { _tag: "InvoicePaid", invoiceId: gone });
      const { replyId } = yield* converse(
        { customerId: id },
        { author: "staff", message: "A difficult customer.", internal: true },
      );
      yield* Post.deliver(toCustomer(id), { _tag: "TicketReplied", replyId });
      const service = yield* Database.use(({ read }) => known(read.query.services.findFirst()));
      yield* Post.deliver(toCustomer(id), { _tag: "ServiceSuspended", serviceId: service.id });
      assert.isEmpty(yield* Post.letters);
      yield* Post.deliver(toCustomer(id), { _tag: "InvoicePaid", invoiceId: invoice.id });
      assert.include((yield* Post.onlyLetter).text, "$12.50");
    }),
  );

  test.effect("about a payment say how it was made, or why it failed and what happens next", () =>
    Effect.gen(function* () {
      yield* World.setRules({ suspendAfter: 4 });
      const { trouble } = yield* World.Outside;
      const { id } = yield* World.addCustomer();
      yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
      yield* World.addPayMethod(id);
      yield* World.liveThrough("2025-02-01");
      const declined = new ModuleError({ reason: "Refused", detail: "Code 51 from the bank.", cause: "funds" });
      yield* Ref.set(trouble, declined);
      yield* World.liveThrough("2025-02-15");
      yield* World.work;
      const failed = yield* Effect.map(
        Post.letters,
        Array.filter(({ subject }) => String.endsWith("payment failed")(subject)),
      );
      assert.lengthOf(failed, 1);
      const { subject, text } = yield* Effect.orDie(Effect.fromNullishOr(failed[0]));
      assert.match(subject, /^INV-\d+, US\$10\.00, payment failed$/u);
      assert.include(text, "Payment method: 4242\nReason: Not enough money or no credit left\n");
      assert.include(text, "Suspension on: 19 Feb 2025");
      // What the bank says is for staff.
      assert.notInclude(text, "Code 51");

      const { invoice } = yield* bill(id);
      yield* World.pay(invoice, "one");
      yield* Post.clear;
      yield* Post.deliver(toCustomer(id), { _tag: "InvoicePaid", invoiceId: invoice.id });
      const paid = yield* Post.onlyLetter;
      assert.strictEqual(paid.subject, `Invoice ${invoice.number}, US$12.50, paid`);
      assert.include(paid.text, "Paid on: 15 Feb 2025\n");
    }),
  );

  test.effect("show an answer as its page does, and what was written in a mail as it stands", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const message = "Use **port 465**.\n\n[Help](https://a.example/help) <b>";
      const { replyId } = yield* converse({ customerId: id }, { author: "staff", message });
      const shown = Effect.gen(function* () {
        yield* Post.clear;
        yield* Post.deliver(toCustomer(id), { _tag: "TicketReplied", replyId });
        return yield* Post.onlyLetter;
      });
      const { html, text } = yield* shown;
      assert.include(html, "Use <strong>port 465</strong>.");
      // What marks a part for the scripts of a page is of no use in a mail.
      assert.notMatch(html, /<!--[[\]]/u);
      // Links have the colour of the operator as well.
      assert.match(html, /<a href="https:\/\/a\.example\/help"[^>]*>Help<\/a> &lt;b&gt;/u);
      assert.include(text, message);
      yield* operation(Writer.use((writer) => writer.update(tables.ticketReplies).set({ notation: "plain" })));
      const plain = yield* shown;
      assert.include(plain.html, "<p>Use **port 465**.</p>\n<p>[Help](https://a.example/help) &lt;b&gt;</p>");
    }),
  );

  test.effect("do not make markup, links or header lines of what people write", () =>
    Effect.gen(function* () {
      yield* World.setRules({ companyName: "Ben & Co", companyEmail: "office@example.com" });
      const name = `<img src="x" onerror="alert(1)"> https://evil.example/ {{company}}`;
      const { id } = yield* World.addCustomer(name);
      const { replyId } = yield* converse(
        { customerId: id, subject: "Help\r\nBcc: everyone@example.com" },
        { author: "customer", message: "<script>alert(1)</script>\n\n{{signature}}" },
      );
      yield* Post.deliver(toStaff("tickets"), { _tag: "StaffTicket", replyId });
      const letter = yield* Post.onlyLetter;
      assert.strictEqual(letter.subject, "[#ABCD2345] Help Bcc: everyone@example.com");
      assert.notMatch(letter.html, /<img|<script/);
      assert.include(letter.html, "&lt;script&gt;alert(1)&lt;/script&gt;");
      assert.notInclude(letter.html, 'href="https://evil');
      assert.include(letter.text, name);
      assert.include(letter.text, "{{signature}}");
      yield* Post.deliver(toCustomer(id), { _tag: "Welcome" }, MailId.make("7f0c1d2e-3b4a-7c5d-8e6f-7a8b9c0d1e2f"));
      const welcome = Option.getOrThrow(Array.last(yield* Post.letters));
      assert.include(welcome.text, name);
      assert.include(welcome.html, "Ben &amp; Co");
      assert.notInclude(welcome.html, 'href="https://evil');
    }),
  );

  test.effect("about tickets let a guest in with the key, and nobody else", () =>
    Effect.gen(function* () {
      const copied = email("cleo@example.net");
      const { ticketId, replyId } = yield* converse(
        { ...guest, language: "fr", copies: [{ email: copied, source: "staff" }] },
        { author: "staff", message: "It works again." },
      );
      yield* Post.deliver(
        { _tag: "Addresses", customerId: null, to: [guest.guestEmail, copied, copied] },
        { _tag: "TicketReplied", replyId },
      );
      assert.deepStrictEqual([...(yield* Post.addressesWritten)], [guest.guestEmail, copied]);
      const own = yield* Post.letterTo(guest.guestEmail);
      World.isWith(own, {
        subject: "[#ABCD2345] Website",
        language: "fr",
        replyTo: "help@example.com",
        references: [`ticket.${ticketId}`],
      });
      assert.match(own.text, /^----- Veuillez écrire votre réponse au-dessus de cette ligne -----\n\n\S/u);
      assert.include(own.html, "au-dessus de cette ligne");
      assert.include(own.text, "https://my.example/tickets/ABCD2345?key=the+key");
      const copy = yield* Post.letterTo(copied);
      assert.include(copy.text, "It works again.");
      assert.notInclude(copy.text, "https://my.example/tickets");
      for (const { body } of yield* entries) assert.notInclude(body, "the+key");
    }),
  );

  test.effect("with a quote say what it offers, as not everyone can open its page", () =>
    Effect.gen(function* () {
      yield* World.setRules({ taxes: true });
      yield* operation(
        Writer.use((writer) =>
          writer.insert(tables.taxRules).values({
            level: 1,
            country: wholeCountry("DE"),
            name: { en: "VAT", de: "USt." },
            rate: Rate.Rate.make(19_000),
          }),
        ),
      );
      const line = { discount: Rate.zero, quantity: 1, taxable: true, unitPrice: Amount.Amount.make(1000) };
      const offer = {
        subject: "A new shop",
        validUntil: CalendarDate.make("2025-02-14"),
        introduction: "",
        deposit: null,
        steps: [],
        notes: "",
        staffNotes: "",
        lines: [
          { ...line, description: "Design", details: "", quantity: 3 },
          { ...line, description: "Launch", details: "", taxable: false },
        ],
      };
      const prospect = {
        name: "Grace Hopper",
        company: "",
        email: email("grace@example.org"),
        address: { ...pune, country: CountryCode.make("DE") },
        taxId: "",
        language: "de",
      } as const;
      const quoteFor = (recipient: QuoteInput["recipient"]) =>
        operation(Effect.tap(Quotes.create({ ...offer, recipient }), Quotes.send));

      yield* quoteFor({ _tag: "Prospect", prospect, currency: CurrencyCode.make("USD") });
      yield* World.work;
      const { language, text } = yield* Post.letterTo("grace@example.org");
      assert.strictEqual(language, "de");
      assert.include(text, "3 × Design: 30,00\u00A0$\nLaunch: 10,00\u00A0$\nUSt.: 5,70\u00A0$\n");
      assert.include(text, "Gesamtbetrag: 45,70\u00A0$\n\nGültig bis: 14.02.2025\n");
      assert.notInclude(text, "https://my.example/quotes");

      const customer = yield* World.addCustomer();
      const id = yield* quoteFor({ _tag: "Customer", id: customer.id });
      yield* World.work;
      const own = yield* Post.letterTo(customer.email);
      assert.include(own.text, `https://my.example/quotes/${id}`);
      yield* Post.clear;
      yield* World.onAccount(customer.id, Quotes.accept(id, { version: 1, purchaseOrder: "" }, Effect.void));
      yield* Post.deliver(toCustomer(customer.id), { _tag: "QuoteDelivered", quoteId: id });
      assert.isEmpty(yield* Post.letters);
    }),
  );

  test.effect("to given addresses speak the language of whoever signs in with them", () =>
    Effect.gen(function* () {
      const customer = yield* World.addCustomer("Ada", { language: "de" });
      yield* Desk.addContact(customer.id, { email: email("kim@example.com"), name: "Kim", language: "ja" });
      yield* Post.deliver(
        { _tag: "Addresses", customerId: customer.id, to: [email("kim@example.com"), email("old@example.com")] },
        { _tag: "EmailChanged", email: "new@example.com" },
      );
      assert.strictEqual((yield* Post.letterTo("kim@example.com")).language, "ja");
      const old = yield* Post.letterTo("old@example.com");
      assert.strictEqual(old.language, "de");
      assert.include(old.text, "new@example.com");
      // Staff find both in the account.
      assert.lengthOf((yield* inquiry(Mails.log({}, customer.id))).entries, 2);
    }),
  );

  test.effect("to the staff go to the office if nobody else wants them, and if it has an address", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ada");
      const { order } = yield* bill(id);
      const tell = Post.deliver(toStaff("orders"), { _tag: "StaffNewOrder", orderId: order.id });
      yield* tell;
      assert.isEmpty(yield* Post.letters);
      yield* World.setRules({
        companyEmail: "office@example.com",
        companyAddress: {
          country: "US",
          area: "",
          locality: "",
          district: "",
          postcode: "",
          sortingCode: "",
          lines: ["1 Main Street"],
        },
        language: "pt-BR",
      });
      yield* tell;
      const letter = yield* Post.onlyLetter;
      World.isWith(letter, { to: { ...letter.to, address: "office@example.com" }, language: "pt-BR" });
      assert.include(letter.text, "Ada");
      assert.include(letter.text, `/admin/orders/${order.id}`);
      assert.notInclude(letter.text, "1 Main Street");
    }),
  );

  test.effect("to the staff go to whoever wants them and may see what they are about", () =>
    Effect.gen(function* () {
      yield* World.setRules({ companyEmail: "office@example.com" });
      const { id } = yield* World.addCustomer("Ada");
      const { order } = yield* bill(id);
      yield* Post.addAdmin({ email: email("grace@example.com"), language: "ja", notices: { orders: "now" } });
      yield* Post.addAdmin({ email: email("mary@example.com"), notices: { tickets: "now", failures: "now" } });
      yield* Post.addAdmin({ email: email("gone@example.com"), notices: { orders: "now" }, disabled: true });
      const { roleId } = yield* Post.addAdmin({ email: email("desk@example.com"), notices: { orders: "now" } });
      yield* operation(
        Writer.use((writer) =>
          writer
            .update(tables.roles)
            .set({ permissions: ["support"] })
            .where(eq(tables.roles.id, roleId)),
        ),
      );
      yield* Post.deliver(toStaff("orders"), { _tag: "StaffNewOrder", orderId: order.id });
      const letter = yield* Post.onlyLetter;
      World.isWith(letter, { to: { ...letter.to, address: "grace@example.com" }, language: "ja" });
    }),
  );

  test.effect("about a ticket go to its department, and once somebody has it to them", () =>
    Effect.gen(function* () {
      yield* World.setRules({ companyEmail: "office@example.com" });
      const { id: customerId } = yield* World.addCustomer("Ada");
      const said = { author: "customer", message: "It does not work." } as const;
      const { ticketId, replyId } = yield* converse({ customerId }, said);
      const { departmentId } = yield* Database.use(({ read }) =>
        known(read.query.tickets.findFirst({ where: { id: ticketId } })),
      );
      const sales = yield* Desk.addDepartment("Sales");
      const notices = { notices: { tickets: "now" } } as const;
      yield* Desk.addAdmin("Everywhere", [], notices);
      const own = yield* Desk.addAdmin("Support", [sales, departmentId], notices);
      const seller = yield* Desk.addAdmin("Sales", [sales], notices);
      yield* Desk.addAdmin("Silent", [departmentId]);
      const written = Effect.gen(function* () {
        yield* Post.clear;
        yield* Post.deliver(toStaff("tickets"), { _tag: "StaffTicket", replyId });
        return yield* Post.addressesWritten;
      });
      assert.deepStrictEqual(
        [...(yield* written)],
        ["everywhere@staff.example", "support@staff.example", "help@example.com"],
      );

      // From there wsctl would take it in again.
      yield* MailAccounts.add({
        address: email("help@example.com"),
        service: {
          _tag: "Password",
          username: "",
          imap: { hostname: HostName.make("imap.example.com"), port: null, encryption: "implicit" },
          smtp: null,
        },
        departmentId,
        sends: false,
        secretEndsOn: null,
        secret: Redacted.make("password"),
      });
      assert.deepStrictEqual([...(yield* written)], ["everywhere@staff.example", "support@staff.example"]);
      yield* operation(Writer.use((writer) => writer.delete(tables.mailAccounts)));

      const filing = {
        subject: "Help",
        serviceId: null,
        departmentId,
        priority: "medium",
        status: "open",
        pinned: false,
        tags: [],
        closedBy: null,
        copies: [],
      } as const;
      const give = (assigneeId: AdminId, by: AdminId) =>
        Desk.telling(operation(Filing.edit(ticketId, { ...filing, assigneeId })).pipe(Desk.asAdmin(by)));
      assert.deepStrictEqual(yield* give(seller, own), ["StaffAssignment to Colleague"]);
      assert.deepStrictEqual([...(yield* written)], ["sales@staff.example", "help@example.com"]);
      // Whoever has the ticket can look at it, although it is of another department.
      assert.deepStrictEqual(yield* give(own, seller), ["StaffAssignment to Colleague"]);
      // Nobody has to be told what they did themselves.
      assert.isEmpty(yield* give(own, own));

      yield* Post.clear;
      yield* Post.deliver(
        { _tag: "Person", person: { _tag: "Admin", id: own } },
        { _tag: "StaffAssignment", ticketId },
      );
      const { text } = yield* Post.onlyLetter;
      assert.include(text, "ABCD2345");
      assert.include(text, "Ada");
      assert.include(text, said.message);
      assert.include(text, `/admin/tickets/${ticketId}`);
    }),
  );

  test.effect("tell the staff why a task has failed", () =>
    Effect.gen(function* () {
      yield* World.setRules({ companyEmail: "office@example.com" });
      const { id } = yield* World.addCustomer();
      const { invoice } = yield* bill(id);
      const stored = yield* JobStore.seal({ _tag: "Charge", invoiceId: invoice.id, declined: [] });
      const { id: failureId } = yield* operation(
        Writer.use((writer) =>
          known(
            first(
              writer
                .insert(tables.failures)
                .values({
                  ...stored,
                  task: "charge",
                  matter: { _tag: "Invoice", id: invoice.id },
                  subject: "INV-1",
                  trouble: { _tag: "Fault" },
                })
                .returning(),
            ),
          ),
        ),
      );
      const vault = yield* Vault;
      yield* Post.deliver(toStaff("failures"), { _tag: "StaffFailure", failureId }).pipe(
        Effect.provideService(Vault, Vault.of({ ...vault, open: noOpen, tryOpen: noOpen })),
      );
      const { text } = yield* Post.onlyLetter;
      assert.include(text, "INV-1");
      assert.include(text, "Reason: Error in wsctl");
      // Someone has seen to it.
      const gone = FailureId.make("01948a3e-0000-7000-8000-000000000000");
      yield* Post.deliver(toStaff("failures"), { _tag: "StaffFailure", failureId: gone });
      assert.lengthOf(yield* Post.letters, 1);
    }),
  );

  test.effect("about money that went back or did not say how it stands and lead there", () =>
    Effect.gen(function* () {
      yield* Desk.addAdmin("Books", [], { notices: { failures: "now", disputes: "now" } });
      const { id: customerId } = yield* World.addCustomer();
      const { invoice } = yield* bill(customerId);
      const amount = World.dollars(1000);
      yield* World.tell(
        { _tag: "Paid", payableId: invoice.id, reference: "pi_1", amount, fee: null, kept: null },
        { _tag: "Refunded", payment: "pi_1", reference: "re_1", amount: World.dollars(400) },
        { _tag: "RefundFailed", payment: "pi_1", reference: "re_1", reason: "The account is closed." },
        {
          _tag: "Disputed",
          payment: "pi_1",
          reference: "du_1",
          amount: World.dollars(600),
          reason: "fraudulent",
          state: "lost",
          dueBy: null,
          fee: null,
          takesBack: true,
        },
      );
      yield* World.work;
      const texts = Array.map(yield* Post.letters, ({ text }) => text);
      const refund = Array.filter(texts, String.includes("The account is closed."));
      assert.lengthOf(refund, 1);
      assert.match(refund[0] ?? "", /\/admin\/transactions\//);
      const dispute = Array.filter(texts, String.includes("The dispute is lost. The payment has left the books"));
      assert.lengthOf(dispute, 1);
      assert.match(dispute[0] ?? "", /\/admin\/disputes\//);
    }),
  );

  test.effect("about a new service say how one gets in, and leave its password to another one", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const { id: serviceId } = yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
      yield* Post.clear;
      const password = yield* World.onAccount(id, Services.password(serviceId));
      yield* Post.deliver(toCustomer(id), { _tag: "ServiceWelcome", serviceId });
      const letter = yield* Post.onlyLetter;
      assert.strictEqual(letter.subject, "Plan 1, example.com, ready");
      assert.include(letter.text, "Server: one.example.net");
      assert.include(letter.text, "Next renewal: 15 Feb 2025 · US$10.00");
      assert.include(letter.text, "Password: in a mail of its own");
      assert.notInclude(letter.text + letter.html, Redacted.value(password));
      assert.notInclude(letter.text, "Name servers");
    }),
  );

  /** What an operator has written who wants to have the password in the mail itself. */
  const withPassword = operation(
    Templates.save("ServiceWelcome", "en", { subject: "Welcome", body: "Server: {{server}}\nPassword: {{password}}" }),
  );

  test.effect("about a new service have its password if the operator says it there, and the log does not", () =>
    Effect.gen(function* () {
      yield* withPassword;
      const { id } = yield* World.addCustomer();
      const productId = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { id: serviceId } = yield* World.running(id, productId);
      yield* Post.clear;
      const { accounts } = yield* World.Outside;
      const [account] = Array.fromIterable(yield* Ref.get(accounts));
      const password = account?.[1].password ?? "";
      assert.isAbove(password.length, 10);
      yield* Post.deliver(toCustomer(id), { _tag: "ServiceWelcome", serviceId });
      const letter = yield* Post.onlyLetter;
      assert.strictEqual(letter.subject, "Welcome");
      assert.include(letter.text, `Server: one.example.net\nPassword: ${password}`);
      assert.notInclude((yield* onlyEntry).body, password);
    }),
  );

  test.effect("about a new service have its password only for those contacts who get into it", () =>
    Effect.gen(function* () {
      yield* withPassword;
      const { id } = yield* World.addCustomer();
      const { id: serviceId } = yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
      const [books, desk] = [email("books@example.com"), email("desk@example.com")];
      yield* Desk.addContact(id, { email: books, copies: ["product"], rights: World.rightsTo("services") });
      yield* Desk.addContact(id, { email: desk, copies: ["product"], rights: World.rightsTo("services.access") });
      yield* Post.clear;
      yield* Post.deliver(toCustomer(id), { _tag: "ServiceWelcome", serviceId });
      const { accounts } = yield* World.Outside;
      const [account] = Array.fromIterable(yield* Ref.get(accounts));
      const password = account?.[1].password ?? "";
      assert.include((yield* Post.letterTo(desk)).text, password);
      const letter = yield* Post.letterTo(books);
      assert.include(letter.text, "Password: ••••••••");
      assert.notInclude(letter.text, password);
    }),
  );

  test.effect("about a changed service say what it is now, and what it costs its customer", () =>
    Effect.gen(function* () {
      const { id: groupId } = yield* World.addGroup("Resellers", { discount: Rate.Rate.make(10_000) });
      const { id } = yield* World.addCustomer("Ada", { groupId });
      const { id: serviceId } = yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
      yield* Post.clear;
      yield* Post.deliver(toCustomer(id), { _tag: "ServiceChanged", serviceId });
      const { text } = yield* Post.onlyLetter;
      assert.include(text, "Service: Plan 1 · example.com\nPrice: US$9.00 · Monthly\n");
    }),
  );

  test.effect("about a cancellation say when the service ends, also when it is over by then", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ada");
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const told = (kind: CancelKind) =>
        Effect.gen(function* () {
          const { id: serviceId } = yield* World.running(id, product);
          yield* World.onAccount(id, Endings.request(serviceId, { kind, reason: "", stopDomain: false }));
          yield* World.work;
          const request = yield* Database.use(({ read }) =>
            known(read.query.cancelRequests.findFirst({ where: { serviceId } })),
          );
          yield* Post.clear;
          yield* Post.deliver(toCustomer(id), { _tag: "CancellationReceived", requestId: request.id });
          return (yield* Post.onlyLetter).text;
        });
      assert.include(yield* told("end_of_period"), "End: 15 Feb 2025");
      const now = yield* told("immediate");
      assert.include(now, "is deleted with all its data");
      assert.notInclude(now, "End:");
    }),
  );

  test.effect("about a cancellation are not sent once the customer has taken it back", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ada");
      const { id: serviceId } = yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
      yield* World.onAccount(id, Endings.request(serviceId, { kind: "end_of_period", reason: "", stopDomain: false }));
      const { id: requestId } = yield* Database.use(({ read }) =>
        known(read.query.cancelRequests.findFirst({ where: { serviceId } })),
      );
      yield* World.onAccount(id, Endings.dismiss(serviceId));
      yield* Post.clear;
      yield* Post.deliver(toCustomer(id), { _tag: "CancellationReceived", requestId });
      assert.deepStrictEqual(yield* Post.letters, []);
    }),
  );

  test.effect("have the number of an invoice of another customer nowhere", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const other = yield* World.addCustomer("Bob");
      yield* Post.deliver(toCustomer(id), { _tag: "Welcome" });
      const entry = yield* onlyEntry;
      World.isWith(yield* Effect.flip(inquiry(Mails.mail(entry.id, other.id))), { _tag: "NotFound" });
      assert.lengthOf((yield* inquiry(Mails.log({}))).entries, 1);
      assert.isEmpty((yield* inquiry(Mails.log({ before: entry.id }))).entries);
      assert.deepStrictEqual(yield* Effect.forEach(filtersFor(entry.recipient), foundBy), [0, 1, 0]);
    }),
  );

  test.effect("from the staff go to those who are meant, once each", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer("Ada", { marketing: "all" });
      const bob = yield* World.addCustomer("Bob");
      const cleo = yield* World.addCustomer("Cleo", { marketing: "all", status: "closed" });
      const productId = yield* World.addProduct({ prices: { monthly: 1000 } });
      yield* World.running(ada.id, productId);
      yield* World.running(bob.id, productId);
      yield* World.running(bob.id, productId);
      const { waiting } = yield* World.Outside;
      const send = (audience: Audience, isMarketing: boolean) =>
        Effect.gen(function* () {
          yield* Ref.set(waiting, []);
          const draft = { en: { subject: "News", body: "{{greeting}}" } };
          const mailing = { audience, draft, templateId: null, isMarketing };
          const counted = yield* inquiry(Mails.count(mailing));
          assert.isEmpty(yield* Ref.get(waiting));
          const { customers } = yield* operation(Mails.send(mailing));
          assert.strictEqual(customers, counted.customers);
          const jobs = yield* Ref.get(waiting);
          assert.lengthOf(jobs, customers);
          return Array.flatMap(jobs, ({ job }) =>
            job._tag === "Mail" && job.recipient._tag === "Customer" ? [job.recipient.id] : [],
          );
        });
      const all: Audience = { _tag: "Customers", ids: [ada.id, bob.id, cleo.id] };
      assert.deepStrictEqual(yield* send(all, false), [ada.id, bob.id]);
      assert.deepStrictEqual(yield* send(all, true), [ada.id]);
      const placed = yield* Database.use(({ read }) => read.query.orders.findMany({ columns: { id: true } }));
      const ids = Array.map(placed, ({ id }) => id);
      assert.lengthOf(ids, 3);
      assert.deepStrictEqual(yield* send({ _tag: "Orders", ids }, false), [ada.id, bob.id]);
      assert.deepStrictEqual(yield* send({ _tag: "Customer", id: bob.id }, false), [bob.id]);
      assert.deepStrictEqual(yield* send({ _tag: "Customer", id: bob.id }, true), []);
      const refused = yield* Effect.flip(
        operation(
          Mails.send({
            audience: all,
            draft: { de: { subject: "News", body: "{{invoice}}" } },
            templateId: null,
            isMarketing: false,
          }),
        ),
      );
      World.isWith(refused, { rule: "template_variable_unknown", detail: "invoice" });
      const told = yield* Database.use(({ read }) => read.query.activities.findMany({ orderBy: { id: "desc" } }));
      const sent = Array.filter(told, ({ activity }) => activity._tag === "MessageSent");
      assert.deepStrictEqual(Array.map(sent, Struct.get("customerId")), [bob.id, null, null, null]);
    }),
  );

  test.effect("with news go only to who wants them, and one click ends them", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ada", { marketing: "all" });
      yield* Desk.addContact(id, { email: email("kim@example.com"), copies: ["general"] });
      const news = custom(id, "News", "{{greeting}} See https://example.org/new.", true);
      yield* Post.deliver(toCustomer(id), news);
      const letter = yield* Post.onlyLetter;
      assert.include(letter.html, ">https://example.org/new</a>.");
      const call = letter.unsubscribe?.href ?? "";
      assert.match(call, /^https:\/\/my\.example\/api\/unsubscribe\//);
      const token = String.replace(/^.*\//, "")(call);
      assert.include(letter.text, `https://my.example/unsubscribe/${token}`);
      assert.notInclude((yield* onlyEntry).body, token);

      World.isWith(yield* Effect.flip(Mails.unsubscribe(World.forged(token))), { rule: "link_expired" });
      World.isWith(yield* Effect.flip(Mails.unsubscribe("made up")), { rule: "link_expired" });
      yield* Mails.unsubscribe(token);
      yield* Mails.unsubscribe(token);
      yield* Post.deliver(toCustomer(id), news, MailId.make("7f0c1d2e-3b4a-7c5d-8e6f-7a8b9c0d1e2f"));
      assert.lengthOf(yield* Post.letters, 1);
      const { marketing } = yield* Database.use(({ read }) => known(read.query.customers.findFirst({ where: { id } })));
      assert.strictEqual(marketing, "none");

      // What is not news goes on, also to contacts, and has no such link.
      yield* update(id, { language: "ja" });
      yield* Post.deliver(
        toCustomer(id),
        custom(id, "Maintenance", "{{greeting}}"),
        MailId.make("8f0c1d2e-3b4a-7c5d-8e6f-7a8b9c0d1e2f"),
      );
      const [, notice, copy, ...more] = yield* Post.letters;
      assert.isEmpty(more);
      assert.strictEqual(copy?.to.address, "kim@example.com");
      assert.isNull(notice?.unsubscribe);
      // It is there in English only, and so is everything else in it.
      assert.strictEqual(notice?.language, "en");
      assert.include(notice?.text, "Hello Ada,");
    }),
  );

  test.effect("lead to the choice of how many there shall be, which the log keeps", () =>
    Effect.gen(function* () {
      const { email: old, id } = yield* World.addCustomer("Ada", { marketing: "all" });
      yield* World.setRules({ consentText: { en: "Send me your news" } });
      yield* Post.deliver(toCustomer(id), custom(id, "News", "{{greeting}}", true));
      const token = String.replace(/^.*\//, "")((yield* Post.onlyLetter).unsubscribe?.href ?? "");
      const seen = inquiry(Mails.subscription(token));
      assert.deepStrictEqual(yield* seen, { _tag: "News", email: old, choice: "all" });
      yield* Mails.chooseNews(token, "quarterly");
      assert.deepStrictEqual(yield* seen, { _tag: "News", email: old, choice: "quarterly" });
      yield* Mails.chooseNews(token, "quarterly");
      const [last, ...before] = yield* inquiry(Logs.consents(id));
      assert.deepStrictEqual(last?.activity, { _tag: "ConsentGiven", choice: "quarterly", words: "Send me your news" });
      assert.isEmpty(before);
      World.isWith(yield* Effect.flip(Mails.chooseNews(World.forged(token), "all")), { rule: "link_expired" });
      assert.isNull(yield* inquiry(Mails.subscription(World.forged(token))));

      // Whoever reads the address that the account had before learns nothing of the new one, and can only end the news.
      yield* update(id, { email: email("lovelace@example.com") });
      assert.deepStrictEqual(yield* seen, { _tag: "News", email: old, choice: "quarterly" });
      World.isWith(yield* Effect.flip(Mails.chooseNews(token, "all")), { rule: "link_expired" });
      yield* Mails.chooseNews(token, "none");
      assert.deepStrictEqual(yield* seen, { _tag: "News", email: old, choice: "none" });
    }),
  );

  test.effect("do not take what was sealed for something else as a way to unsubscribe", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ada", { marketing: "all" });
      const vault = yield* Vault;
      const sealed = yield* vault.seal("service", Redacted.make(id));
      const token = Buffer.from(sealed).toString("base64url");
      World.isWith(yield* Effect.flip(Mails.unsubscribe(token)), { rule: "link_expired" });
    }),
  );
});
