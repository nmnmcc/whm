import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, DateTime, Effect, flow, Ref, String, Struct } from "effect";
import { TestClock } from "effect/testing";

import type { CustomerSession } from "#domain/Access";
import { type AdminId, type ContactId, type CustomerId, type EmailLogId, ErrandId, type UserId } from "#domain/Ids";
import type { MailFilter } from "#domain/Mail";
import { Email, HostName } from "#domain/Text";
import { ContactPermission } from "#domain/Vocabulary";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Mails from "#server/Mails";
import { inquiry, ofAccount, operation } from "#server/Operation";
import * as OwnMails from "#server/OwnMails";

import * as Desk from "../support/desk.ts";
import * as Post from "../support/mail.ts";
import * as World from "../support/world.ts";

const email = (text: string) => Email.make(text);
const kim = email("kim@example.com");
const books = email("books@example.com");

const all = ContactPermission.literals;
const ownerOf = ({ id, ownerId }: { readonly id: CustomerId; readonly ownerId: UserId }): CustomerSession => ({
  ...World.contactOf(id, all),
  as: { _tag: "Owner", id: ownerId, name: "Ada" },
});
const memberOf = (
  id: CustomerId,
  member: { readonly id: ContactId; readonly userId: UserId },
  permissions: ReadonlyArray<ContactPermission> = all,
): CustomerSession => ({
  ...World.contactOf(id, permissions),
  as: { _tag: "Contact", id: member.id, userId: member.userId, name: "Kim" },
});
/** The same account and person, when staff are there in their place. */
const visited = (session: CustomerSession, admin: AdminId): CustomerSession => ({
  ...session,
  errand: {
    id: ErrandId.make("0199a0b2-0000-7000-8000-000000000003"),
    staff: { id: admin, name: "Grace" },
    mayChange: true,
    endsAt: DateTime.makeUnsafe(0),
  },
});

const list = (session: CustomerSession, filter: MailFilter = {}) =>
  Effect.map(inquiry(ofAccount(session.id)(OwnMails.list(filter, session))), Struct.get("entries"));
const kindsOf = (session: CustomerSession, filter: MailFilter = {}) =>
  Effect.map(list(session, filter), Array.map(Struct.get("kind")));
const summary = (session: CustomerSession) => inquiry(ofAccount(session.id)(OwnMails.summary(session)));
const read = (session: CustomerSession, id: EmailLogId) => inquiry(ofAccount(session.id)(OwnMails.view(id, session)));
const repeat = (id: CustomerId, mail: EmailLogId) => World.onAccount(id, OwnMails.repeat(mail));

/** The database has a clock of its own, by which mails were written. */
const thisYear = TestClock.withLive(Effect.map(DateTime.now, flow(DateTime.formatIso, String.slice(0, 4))));

const newest = (session: CustomerSession, filter: MailFilter = {}) =>
  Effect.flatMap(list(session, filter), (entries) => Effect.fromOption(Array.head(entries)));

const bill = Effect.fnUntraced(function* (customerId: CustomerId) {
  const productId = yield* World.addProduct({ prices: { monthly: 1250 } });
  return yield* World.order(customerId, { products: [World.cartProduct(productId)] });
});

/** An account with somebody who gets the invoices in it, a member who does too, and two mails. */
const furnished = Effect.gen(function* () {
  const customer = yield* World.addCustomer("Ada");
  const { id } = customer;
  yield* Desk.addContact(id, { email: books, copies: ["invoice"], language: "de" });
  const member = yield* Desk.addMember(id, { email: kim, name: "Kim", copies: ["invoice"], language: "ja" });
  const { invoice } = yield* bill(id);
  yield* Post.deliver({ _tag: "Customer", id }, { _tag: "Welcome" }, Post.mailOf(1));
  yield* Post.deliver({ _tag: "Customer", id }, { _tag: "InvoiceCreated", invoiceId: invoice.id }, Post.mailOf(2));
  return { id, ada: customer.email, owner: ownerOf(customer), member, invoice };
});

layer(Post.layer, { buildPerTest: true })("The mails of an account", (test) => {
  test.effect("are there once, whoever of it got them, and as whoever reads got them", () =>
    Effect.gen(function* () {
      const { ada, id, invoice, member, owner } = yield* furnished;
      const [sent, welcome, ...others] = yield* list(owner);
      assert.isEmpty(others);
      World.isWith(welcome, { recipients: [ada], kind: "general", about: null });
      World.isWith(sent, { recipients: [ada, books, kim], kind: "invoice" });
      assert.deepStrictEqual(yield* kindsOf(owner, { search: `${invoice.number}` }), ["invoice"]);
      assert.deepStrictEqual(yield* kindsOf(owner, { search: "BOOKS@" }), ["invoice"]);
      assert.deepStrictEqual(yield* kindsOf(owner, { search: "%" }), []);
      assert.deepStrictEqual(yield* kindsOf(owner, { kind: "invoice" }), ["invoice"]);
      assert.deepStrictEqual(yield* kindsOf(owner, { kind: "domain" }), []);
      assert.deepStrictEqual(yield* kindsOf(owner, { recipient: kim }), ["invoice"]);
      assert.deepStrictEqual(yield* kindsOf(owner, { year: yield* thisYear }), ["invoice", "general"]);
      assert.deepStrictEqual(yield* kindsOf(owner, { year: "2024" }), []);

      const { id: last } = yield* newest(owner);
      assert.deepStrictEqual(yield* kindsOf(owner, { before: last }), ["general"]);
      const theirs = memberOf(id, member);
      World.isWith(yield* read(owner, last), { language: "en", recipients: [ada, books, kim] });
      World.isWith(yield* read(theirs, last), { language: "ja", recipients: [kim, ada, books] });
      World.isWith(yield* newest(theirs), { id: last, subject: (yield* read(theirs, last)).subject });

      const other = yield* World.addCustomer("Bob");
      assert.isEmpty(yield* list(ownerOf(other)));
      assert.strictEqual(yield* Desk.answerOf(read(ownerOf(other), last)), "NotFound");
    }),
  );

  test.effect("are summed up", () =>
    Effect.gen(function* () {
      const { ada, owner } = yield* furnished;
      const { kinds, recipients, ...rest } = yield* summary(owner);
      assert.sameDeepMembers(
        [...kinds],
        [
          { kind: "general", mails: 1 },
          { kind: "invoice", mails: 1 },
        ],
      );
      assert.sameMembers([...recipients], [ada, books, kim]);
      assert.deepStrictEqual(rest, { years: [yield* thisYear], files: 0 });
    }),
  );

  test.effect("say how what they are about stands, to who may see that", () =>
    Effect.gen(function* () {
      const { id, invoice, member, owner } = yield* furnished;
      const { id: last } = yield* newest(owner);
      const { id: invoiceId, number } = invoice;
      World.isWith(yield* read(owner, last), {
        about: { _tag: "Invoice", id: invoiceId, number, status: "unpaid", total: World.dollars(1250) },
      });
      assert.isNull((yield* read(memberOf(id, member, ["mails"]), last)).about);
    }),
  );

  test.effect("about signing in are for whoever got them, and for nobody else", () =>
    Effect.gen(function* () {
      const { ada, id, member, owner } = yield* furnished;
      const admin = yield* Post.addAdmin({ email: email("grace@example.com") });
      yield* Post.deliver(
        { _tag: "Person", person: { _tag: "User", id: member.userId } },
        { _tag: "SignInChanged", change: "password" },
        Post.mailOf(3),
      );
      const theirs = memberOf(id, member);
      const { id: secret } = yield* newest(theirs, { kind: "signIn" });
      World.isWith(yield* read(theirs, secret), { recipients: [kim], isRepeatable: false });
      assert.strictEqual(yield* Desk.answerOf(repeat(id, secret)), "NotFound");
      for (const session of [owner, visited(owner, admin.id), visited(theirs, admin.id)]) {
        assert.deepStrictEqual(yield* kindsOf(session), ["invoice", "general"]);
        const { kinds, recipients } = yield* summary(session);
        assert.sameMembers(Array.map(kinds, Struct.get("kind")), ["invoice", "general"]);
        assert.sameMembers([...recipients], [ada, books, kim]);
        assert.strictEqual(yield* Desk.answerOf(read(session, secret)), "NotFound");
      }
    }),
  );

  test.effect("are sent again as long as they are true, to those who get such mails now", () =>
    Effect.gen(function* () {
      const { ada, id, invoice, owner } = yield* furnished;
      const { id: last, subject } = yield* newest(owner, { kind: "invoice" });
      const { body } = yield* read(owner, last);
      const letters = Effect.fnUntraced(function* (mail: EmailLogId) {
        yield* World.Outside.use((outside) => Ref.set(outside.letters, []));
        yield* World.Outside.use(({ waiting }) => Ref.set(waiting, []));
        yield* repeat(id, mail);
        yield* Post.send;
        return yield* Post.letters;
      });
      const sent = yield* letters(last);
      assert.sameMembers(Array.map(sent, Struct.get("recipient")), [ada, books, kim]);
      assert.include((yield* Post.letterTo(ada)).text, `${invoice.number}`);

      // It is one more mail of the account, about the same, and can be sent again as well.
      const [again, before] = yield* list(owner, { kind: "invoice" });
      World.isWith(before, { id: last });
      World.isWith(again, { subject, kind: "invoice", recipients: [ada, books, kim], about: before?.about });
      const { id: second } = yield* newest(owner, { kind: "invoice" });
      World.isWith(yield* read(owner, second), { body, isRepeatable: true });
      assert.lengthOf(yield* letters(second), 3);

      yield* World.pay(invoice, "ch_1");
      World.isWith(yield* read(owner, second), { body, isRepeatable: false });
      World.isWith(yield* Effect.flip(repeat(id, second)), { rule: "mail_not_repeatable" });
    }),
  );

  test.effect("are not sent again if they let somebody in, and only so often", () =>
    Effect.gen(function* () {
      const { id, owner } = yield* furnished;
      const { id: last } = yield* newest(owner);
      const other = yield* World.addCustomer("Bob");
      assert.strictEqual(yield* Desk.answerOf(repeat(other.id, last)), "NotFound");
      for (const _ of Array.range(1, 20)) yield* repeat(id, last);
      World.isWith(yield* Effect.flip(repeat(id, last)), { _tag: "TooMany" });
    }),
  );

  test.effect("are not sent again once what they are about belongs to somebody else", () =>
    Effect.gen(function* () {
      const customer = yield* World.addCustomer("Ada");
      const { id } = customer;
      const productId = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { id: serviceId } = yield* World.running(id, productId);
      const { email: address, id: otherId } = yield* World.addCustomer("Bob");
      const welcome = { _tag: "ServiceWelcome", serviceId } as const;
      yield* Post.deliver({ _tag: "Customer", id }, welcome);
      const { id: mail } = yield* newest(ownerOf(customer), { kind: "product" });
      World.isWith(yield* read(ownerOf(customer), mail), { isRepeatable: true });

      yield* World.handOver(otherId, { services: [serviceId], isRekeyed: true });
      yield* World.work;
      yield* World.Outside.use((outside) => Ref.set(outside.letters, []));
      World.isWith(yield* read(ownerOf(customer), mail), { isRepeatable: false });
      World.isWith(yield* Effect.flip(repeat(id, mail)), { rule: "mail_not_repeatable" });
      const byStaff = inquiry(Mails.previewAgain(id, mail, { to: { _tag: "Owner" }, language: "en" }));
      World.isWith(yield* Effect.flip(byStaff), { rule: "mail_without_reader" });
      // Neither does it go out if it was ordered before.
      yield* Post.deliver({ _tag: "Customer", id }, welcome, Post.mailOf(5));
      yield* Post.send;
      assert.isEmpty(yield* Post.letters);
      yield* Post.deliver({ _tag: "Customer", id: otherId }, welcome, Post.mailOf(6));
      assert.strictEqual((yield* Post.onlyLetter).recipient, address);
    }),
  );

  test.effect("say what was given away as it was then, also when they are sent again", () =>
    Effect.gen(function* () {
      const customer = yield* World.addCustomer("Ada");
      const { id } = customer;
      const productId = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { id: serviceId } = yield* World.running(id, productId);
      const { id: otherId } = yield* World.addCustomer("Bob");
      yield* World.handOver(otherId, { services: [serviceId], isMailed: true });
      yield* World.work;
      yield* Post.send;
      const { id: mail } = yield* newest(ownerOf(customer), { kind: "product" });
      // What Bob makes of it is nothing to Ada any more.
      yield* operation(
        Writer.use((writer) =>
          writer
            .update(tables.services)
            .set({ domain: HostName.make("bobs-secret.example") })
            .where(eq(tables.services.id, serviceId)),
        ),
      );
      const { body, subject } = yield* inquiry(Mails.previewAgain(id, mail, { to: { _tag: "Owner" }, language: "en" }));
      assert.notInclude(`${subject} ${body}`, "bobs-secret.example");
    }),
  );
});
