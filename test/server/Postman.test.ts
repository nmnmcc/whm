import { assert, layer } from "@effect/vitest";
import { Array, Effect, Redacted, Ref, String, Struct } from "effect";

import type { TemplateId } from "#domain/Ids";
import type { Audience } from "#domain/Mailings";
import { type DeliveryInput, type TemplateKey, usualDelivery } from "#domain/Templates";
import { Email, HostName, Line } from "#domain/Text";
import * as Attachments from "#server/Attachments";
import * as Connections from "#server/Connections";
import { Database } from "#server/database/Database";
import * as MailAccounts from "#server/MailAccounts";
import * as Mails from "#server/Mails";
import { inquiry, operation } from "#server/Operation";
import { Postman } from "#server/Postman";
import * as Stores from "#server/stores/Stores";
import * as Templates from "#server/Templates";
import * as Timeline from "#server/Timeline";

import { addContact, addDepartment, stored, upload } from "../support/desk.ts";
import * as Post from "../support/mail.ts";
import * as World from "../support/world.ts";

const email = (text: string) => Email.make(text);

/** Changes how the mails of a template are delivered. */
const deliver = (
  template: TemplateKey,
  delivery: Partial<DeliveryInput>,
  files: ReadonlyArray<Attachments.Upload> = [],
) =>
  Attachments.withFiles(
    files,
    (added) => operation(Templates.deliver(template, { ...usualDelivery, files: [], ...delivery }, added)),
    "mails",
  );

const addTemplate = (topic: "Customer" | "Domain" | "Invoice" | "Service", subject: string, body: string) =>
  operation(Templates.add({ name: Line.make(subject), topic, drafts: { en: { subject: Line.make(subject), body } } }));

/** Writes to customers by hand, and answers what the first of them reads. */
const write = (audience: Audience, body: string, templateId: TemplateId | null = null) =>
  Effect.gen(function* () {
    const { waiting } = yield* World.Outside;
    yield* Post.clear;
    yield* Ref.set(waiting, []);
    const draft = { en: { subject: "About it", body } };
    yield* operation(Mails.send({ audience, draft, templateId, isMarketing: false }));
    const postman = yield* Postman;
    for (const { job } of yield* Ref.get(waiting)) if (job._tag === "Mail") yield* postman.deliver(job);
    return (yield* Post.letters)[0]?.text ?? "";
  });

layer(Post.layer, { buildPerTest: true })("Postman", (test) => {
  test.effect("says what a mail by hand is about: a service, a domain, an invoice, or all of them", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ada");
      const productId = yield* World.addProduct({ prices: { monthly: 1000 } });
      const service = yield* World.running(id, productId, { domains: [World.cartDomain("ada.com")] });
      const domain = yield* World.onlyDomain;
      const { invoice } = yield* World.order(id, { products: [World.cartProduct(productId)] });

      const access = yield* write({ _tag: "Service", id: service.id }, "{{product}} for {{domain}}: {{username}}");
      assert.include(access, `Plan 1 for ${service.domain}: ${service.username}`);
      const renewal = yield* write({ _tag: "Service", id: service.id }, "{{renewsOn}}, {{price}}");
      assert.include(renewal, "15 Feb 2025, US$10.00");
      assert.include(yield* write({ _tag: "Domain", id: domain.id }, "{{domain}} {{link}}"), "ada.com https://");
      const bill = "{{#lines}}\n* {{description}}: {{amount}}\n{{/lines}}\n{{total}}";
      assert.match(yield* write({ _tag: "Invoice", id: invoice.id }, bill), /^\* Plan 1.*: US\$10\.00\nUS\$10\.00/);
      const settled = write({ _tag: "Invoice", id: invoice.id }, "Paid on: {{paidOn}}\nIssued on: {{issuedOn}}");
      assert.include(yield* settled, "Issued on: 15 Jan 2025\n");

      const all =
        "{{unpaid}}\n{{#invoices}}\n{{invoice}}: {{balance}}\n{{/invoices}}\n" +
        "{{#services}}\n{{product}}\n{{/services}}\n{{#domains}}\n{{domain}}\n{{/domains}}";
      const everything = yield* write({ _tag: "Customer", id }, all);
      assert.include(everything, `US$10.00\n${invoice.number}: US$10.00\nPlan 1\nada.com\n`);
      const letter = yield* Post.onlyLetter;
      assert.notInclude(letter.html, "{{");
    }),
  );

  test.effect("sends the mail about a record only to its customer, and none about a draft", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ada");
      yield* World.addCustomer("Bob");
      const productId = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice } = yield* World.order(id, { products: [World.cartProduct(productId)] });
      assert.deepStrictEqual(
        yield* inquiry(Mails.count({ audience: { _tag: "Invoice", id: invoice.id }, isMarketing: false })),
        {
          customers: 1,
          names: ["Ada"],
        },
      );
      World.isWith(yield* Effect.flip(write({ _tag: "Customers", ids: [id] }, "{{#lines}}{{amount}}{{/lines}}")), {
        rule: "template_variable_unknown",
        detail: "lines",
      });
      const templateId = yield* addTemplate("Domain", "Domain", "{{domain}}");
      World.isWith(yield* Effect.flip(write({ _tag: "Customers", ids: [id] }, "Hello", templateId)), {
        _tag: "NotFound",
      });
    }),
  );

  test.effect("sends copies once, and without what only the reader may know", () =>
    Effect.gen(function* () {
      const { id, email: address } = yield* World.addCustomer("Ada");
      const productId = yield* World.addProduct({ prices: { monthly: 1000 } });
      const service = yield* World.running(id, productId);
      yield* World.setRules({ copyOfAll: "all@example.org" });
      const words = { subject: "Welcome", body: "Password: {{password}}" };
      yield* operation(Templates.save("ServiceWelcome", "en", words));
      yield* deliver("ServiceWelcome", {
        senderName: Line.make("Provisioning"),
        senderAddress: email("setup@example.org"),
        copies: [email("books@example.org"), address],
        blindCopies: [email("boss@example.org"), email("books@example.org")],
      });
      yield* Post.clear;
      const welcome = Post.deliver({ _tag: "Customer", id }, { _tag: "ServiceWelcome", serviceId: service.id });
      yield* Post.answer("boss@example.org", "Unreachable");
      World.isWith(yield* Effect.flip(welcome), { reason: "Unreachable", detail: "boss@example.org: Not now." });
      yield* Post.answer("boss@example.org");
      yield* welcome;
      assert.sameMembers(
        [...(yield* Post.addressesWritten)],
        [address, "all@example.org", "books@example.org", "boss@example.org"],
      );
      const password = /Password: (.+)/;
      const original = yield* Post.letterTo(address);
      assert.notInclude(password.exec(original.text)?.[1], "•");
      World.isWith(original, {
        from: { name: "Provisioning", address: "setup@example.org" },
        replyTo: "setup@example.org",
      });
      const copy = yield* Post.letterTo("boss@example.org");
      assert.strictEqual(password.exec(copy.text)?.[1], "••••••••");
      assert.notInclude(copy.html, password.exec(original.text)?.[1] ?? "");
      assert.strictEqual(copy.to.address, address);
      assert.deepStrictEqual([...copy.copies], ["books@example.org"]);
      assert.notStrictEqual(copy.id, original.id);
      const entries = yield* Database.use(({ read }) => read.query.emailLogs.findMany());
      const own = Array.filter(entries, Struct.get("isOwn"));
      assert.deepStrictEqual(Array.map(own, Struct.get("recipient")), [address]);
      for (const { body } of entries) assert.include(body, "••••••••");
    }),
  );

  test.effect("says at an account what left through it, and what has not, and nothing that left before", () =>
    Effect.gen(function* () {
      const { id: customerId, email: address } = yield* World.addCustomer("Ada");
      const person = yield* World.ownerOf(customerId);
      const link = Redacted.make("https://my.example/reset/token");
      const send = (number: number) =>
        Post.deliver(
          { _tag: "PersonAt", person, address },
          { _tag: "ResetPassword", link, until: World.soon, from: null },
          Post.mailOf(number),
        );
      yield* send(1);
      const id = yield* MailAccounts.add({
        address: email("hello@example.org"),
        service: { _tag: "SendGrid" },
        departmentId: null,
        sends: true,
        secretEndsOn: null,
        secret: Redacted.make("key"),
      });
      yield* send(2);
      yield* Post.answer(address, "Refused");
      yield* Effect.exit(send(3));

      const { today } = yield* inquiry(Connections.mail(id));
      assert.deepStrictEqual(today, { received: 0, unread: 0, sent: 1 });
      const failed = yield* inquiry(Timeline.list({ mailAccountId: id, only: "failed" }));
      assert.lengthOf(failed.entries, 1);
      assert.lengthOf((yield* inquiry(Timeline.list({ mailAccountId: id }))).entries, 2);

      yield* operation(MailAccounts.remove(id));
      assert.lengthOf((yield* inquiry(Timeline.list({ kind: "Mail" }))).entries, 3, "the log keeps them");
    }),
  );

  test.effect("sends no copy of a link that lets someone in, nor one to a mailbox that it reads", () =>
    Effect.gen(function* () {
      const { id, email: address } = yield* World.addCustomer("Ada");
      const departmentId = yield* addDepartment("Support");
      yield* MailAccounts.add({
        address: email("desk@example.org"),
        service: {
          _tag: "Password",
          username: Line.make("desk"),
          imap: { hostname: HostName.make("imap.example.org"), port: null, encryption: "implicit" },
          smtp: null,
        },
        secretEndsOn: null,
        secret: Redacted.make("secret"),
        departmentId,
        sends: false,
      });
      yield* World.setRules({ copyOfAll: "all@example.org" });
      yield* deliver("ResetPassword", { blindCopies: [email("desk@example.org")] });
      const link = "https://my.example/reset/secret-token";
      yield* Post.deliver(
        { _tag: "PersonAt", person: yield* World.ownerOf(id), address },
        {
          _tag: "ResetPassword",
          link: Redacted.make(link),
          until: World.soon,
          from: null,
        },
      );
      assert.deepStrictEqual([...(yield* Post.addressesWritten)], [address, "all@example.org"]);
      assert.include((yield* Post.letterTo(address)).html, `href="${link}"`);
      const copy = yield* Post.letterTo("all@example.org");
      assert.notInclude(copy.text + copy.html, "secret-token");
    }),
  );

  test.effect("has the files of a template go along, and keeps them until they are taken off", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ada");
      const templateId = yield* addTemplate("Customer", "Terms", "{{greeting}}");
      yield* deliver(templateId, {}, [upload("terms.pdf", "%PDF"), upload("notes.txt", "Hello")]);
      const filesNow = Effect.map(inquiry(Templates.own()), ([only]) => only?.files ?? []);
      const [terms] = yield* filesNow;
      yield* write({ _tag: "Customer", id }, "Hello", templateId);
      const { enclosures } = yield* Post.onlyLetter;
      assert.deepStrictEqual(
        Array.map(enclosures, ({ content, name, type }) => [name, type, new TextDecoder().decode(content)]),
        [
          ["terms.pdf", "application/pdf", "%PDF"],
          ["notes.txt", "text/plain", "Hello"],
        ],
      );
      yield* deliver(templateId, { files: Array.map(Array.fromNullishOr(terms), Struct.get("id")) });
      assert.deepStrictEqual(Array.map(yield* filesNow, Struct.get("name")), ["terms.pdf"]);

      const ten = Array.makeBy(10, (index) => upload(`${index}.txt`));
      const kept = { files: Array.map(yield* filesNow, Struct.get("id")) };
      World.isWith(yield* Effect.flip(deliver(templateId, kept, ten)), { rule: "attachments_too_many" });
      yield* World.setDay("2090-01-01");
      yield* Stores.sweep;
      assert.lengthOf(yield* stored, 1);
      yield* operation(Templates.remove(templateId));
      yield* Stores.sweep;
      assert.isEmpty(yield* stored);
    }),
  );

  test.effect("puts pages below a mail that its reader can open", () =>
    Effect.gen(function* () {
      const contact = email("kim@example.com");
      const { email: owner, id } = yield* World.addCustomer("Ada");
      yield* addContact(id, { email: contact, copies: ["general"] });
      const mails = "Mail settings: https://my.example/account/contacts";
      const network = "Network status: https://my.example/status";
      const below = (address: Email) =>
        Effect.map(Post.letterTo(address), ({ text }) =>
          Array.filter([mails, network], (page) => String.includes(page)(text)),
        );
      const again = write({ _tag: "Customer", id }, "Hello");
      yield* again;
      assert.deepStrictEqual(yield* below(owner), [network]);

      yield* World.setRules({ chooseMails: true });
      yield* again;
      assert.deepStrictEqual(yield* below(owner), [mails, network]);
      assert.deepStrictEqual(yield* below(contact), [network]);

      yield* World.setRules({ chooseMails: true, networkReaders: "nobody" });
      yield* again;
      assert.deepStrictEqual(yield* below(owner), [mails]);
      assert.deepStrictEqual(yield* below(contact), []);
    }),
  );

  test.effect("puts the words of the operator around mails to customers, but not around those to staff", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ada", { language: "de" });
      yield* World.setRules({
        companyName: "Hosting <One>",
        staffSender: "wsctl of Hosting One",
        mailHeader: { en: "Hosting One · https://one.example/status" },
        mailSignature: { de: "Ihr Team", en: "Your team" },
        mailFooter: { en: "Court of Pune, 12345" },
      });
      yield* write({ _tag: "Customer", id }, "Hello\n\n{{signature}}");
      const letter = yield* Post.onlyLetter;
      assert.strictEqual(
        letter.text,
        "Hosting One · https://one.example/status\n\nHello\n\nYour team\n\n-- \nHosting <One>\n\nCourt of Pune, 12345\n\nNetwork status: https://my.example/status\n",
      );
      assert.include(letter.html, '<a href="https://one.example/status"');
      assert.notInclude(letter.html, "<One>");
      assert.strictEqual(letter.from.name, "Hosting <One>");

      yield* Post.clear;
      yield* Post.addAdmin({ email: email("grace@example.com"), notices: { orders: "now" } });
      const productId = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { order } = yield* World.order(id, { products: [World.cartProduct(productId)] });
      yield* Post.deliver({ _tag: "Staff", notice: "orders" }, { _tag: "StaffNewOrder", orderId: order.id });
      const notice = yield* Post.letterTo("grace@example.com");
      assert.strictEqual(notice.from.name, "wsctl of Hosting One");
      assert.notInclude(notice.text, "Pune");
    }),
  );
});
