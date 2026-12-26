/** Two accounts that become one: whose words count, and what comes of it for the money and for who is told. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, HashSet, Option, Redacted, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import { anyCustomer } from "#domain/Conditions";
import { type Answers, FieldKey } from "#domain/CustomFields";
import type { CustomerId } from "#domain/Ids";
import { type AccountMerger, answersApart, factsApart } from "#domain/Mergers";
import { Phone } from "#domain/Phone";
import { Email } from "#domain/Text";
import * as Accounts from "#server/Accounts";
import * as Campaigns from "#server/Campaigns";
import * as CustomFields from "#server/CustomFields";
import { Database } from "#server/database/Database";
import * as Finality from "#server/Finality";
import * as Holders from "#server/Holders";
import * as Ledger from "#server/Ledger";
import * as Subscribers from "#server/mail/Subscribers";
import * as Mails from "#server/Mails";
import * as Merging from "#server/Merging";
import * as News from "#server/News";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import * as Sessions from "#server/Sessions";

import * as Desk from "../support/desk.ts";
import { charles, follow, invite } from "../support/joining.ts";
import * as World from "../support/world.ts";
import * as Zenobia from "../support/zenobia.ts";

const lena = Email.make("lena@example.org");
const office = Email.make("office@example.org");

const fill = (customerId: CustomerId, answers: Answers) =>
  World.onAccount(customerId, CustomFields.answer({ _tag: "Customer", customerId }, answers, "customer"));

const viewOf = (id: CustomerId) => inquiry(ofAccount(id)(Accounts.staffView));

const choiceOf = (id: CustomerId) => Effect.map(viewOf(id), Struct.get("marketing"));

const mergerWith = (otherId: CustomerId, chosen: Partial<AccountMerger> = {}): AccountMerger => ({
  otherId,
  remains: "this",
  facts: {},
  answers: {},
  ...chosen,
});

/** Whether a mail with news that is ordered now goes to an account. */
const getsNews = (customerId: CustomerId) =>
  Effect.map(operation(News.admit([customerId], true)), HashSet.has(customerId));

/** An account with an open invoice, and another one with credit. Nothing of the second is spent yet. */
const owing = Effect.gen(function* () {
  const productId = yield* World.addProduct({ prices: { monthly: 4000 } });
  const { id } = yield* World.addCustomer("Lena Schmidt");
  const { invoice } = yield* World.order(id, { products: [World.cartProduct(productId)] });
  const { id: otherId } = yield* World.addCustomer("Lena Schmidt");
  yield* World.onAccount(otherId, Ledger.grant(Amount.Amount.make(1500), { _tag: "Adjusted", note: "Sorry" }));
  return { id, invoice, otherId };
});

layer(World.layer, { buildPerTest: true })("Two accounts of one customer", (test) => {
  test.effect("are compared by what they say differently", () =>
    Effect.gen(function* () {
      yield* World.addField({ _tag: "Customers" }, "tax_office");
      yield* World.addField({ _tag: "Customers" }, "door_code", { shape: { _tag: "Password", pattern: null } });
      const { id } = yield* World.addCustomer("Lena Schmidt", { email: lena, language: "de" });
      const { id: otherId } = yield* World.addCustomer("Lena Schmidt", { email: office, marketing: "all" });
      yield* fill(id, { tax_office: Redacted.make("Mitte"), door_code: Redacted.make("1234") });
      const both = yield* inquiry(Merging.compare(id, otherId));
      assert.deepStrictEqual(factsApart(both), ["email", "language", "marketing"]);
      assert.deepStrictEqual(
        Array.map(answersApart(both), ({ other, this: one }) => [one.key, one.value, other.value]),
        [[FieldKey.make("tax_office"), "Mitte", ""]],
      );
      World.isWith(both.other, { mails: 0, products: [] });
    }),
  );

  test.effect("say from then on what was chosen of either, whichever remains", () =>
    Effect.gen(function* () {
      yield* World.addField({ _tag: "Customers" }, "tax_office");
      yield* World.addField({ _tag: "Customers" }, "nickname");
      yield* World.addField({ _tag: "Customers" }, "hobby");
      const { id: groupId } = yield* World.addGroup("Agencies", {});
      const phone = Phone.make("+4930901820");
      const { id } = yield* World.addCustomer("Lena Schmidt", { email: lena, language: "de", phone, groupId });
      yield* fill(id, { tax_office: Redacted.make("Mitte"), nickname: Redacted.make("Leni") });
      const { id: otherId } = yield* World.addCustomer("Schmidt & Co.", { email: office, marketing: "all" });
      yield* fill(otherId, { tax_office: Redacted.make("Nord"), hobby: Redacted.make("Chess") });

      const chosen = mergerWith(otherId, {
        remains: "other",
        facts: { email: "this", groupId: "this", marketing: "other", phone: "this" },
        answers: { [FieldKey.make("tax_office")]: "this", [FieldKey.make("hobby")]: "this" },
      });
      assert.strictEqual(yield* operation(Merging.mergeAs(id, chosen)), otherId);
      const after = yield* viewOf(otherId);
      World.isWith(after, { name: "Schmidt & Co.", email: lena, language: "en", marketing: "all", phone, groupId });
      assert.deepStrictEqual(
        Array.map(after.fields, ({ key, value }) => [key, value]),
        [
          ["tax_office", "Mitte"],
          ["nickname", "Leni"],
          // Nothing was filled in for the account that counts here.
          ["hobby", ""],
        ],
      );
    }),
  );

  test.effect("tell both owners, and whoever read the mails at an address that is given up", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Lena Schmidt", { email: lena });
      const { id: otherId } = yield* World.addCustomer("Schmidt & Co.", { email: office });
      const chosen = mergerWith(otherId, { facts: { email: "other" } });
      const told = yield* Desk.telling(operation(Merging.mergeAs(id, chosen)));
      assert.sameMembers(told, [
        "AddressChanged to lena@example.org",
        "AccountsMerged to Person",
        "AccountsMerged to Person",
      ]);

      // Whoever owns both reads of it once.
      const { ownerId } = yield* World.addCustomer("Hanako Sato", { email: Email.make("hanako@example.jp") });
      const { read } = yield* Database;
      const own = yield* read.query.customers.findMany({ where: { ownerId }, columns: { id: true } });
      const [first] = Array.map(own, Struct.get("id"));
      assert(first !== undefined);
      const { id: second } = yield* World.addCustomer("Hanako Sato", { ownerId });
      const toldOnce = yield* Desk.telling(operation(Merging.mergeAs(first, mergerWith(second))));
      assert.deepStrictEqual(toldOnce, ["AccountsMerged to Person"]);
    }),
  );

  test.effect("let in whoever was invited to the one that is gone", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Lena Schmidt", { email: lena });
      const { id: otherId } = yield* World.addCustomer("Schmidt & Co.", { email: office });
      const invited = yield* invite(otherId);
      yield* operation(Merging.mergeAs(id, mergerWith(otherId)));
      yield* follow(invited.link);
      const { read } = yield* Database;
      const place = yield* read.query.contacts.findFirst({ where: { id: invited.id } });
      World.isWith(place, { customerId: id, email: charles });
      assert.isNotNull(place?.userId);
    }),
  );

  test.effect("have one way in, also for whoever was in both at once", () =>
    Effect.gen(function* () {
      const { id, ownerId } = yield* World.addCustomer("Lena Schmidt", { email: lena });
      const { id: otherId } = yield* World.addCustomer("Schmidt & Co.", { ownerId });
      const session = yield* operation(Sessions.begin({ _tag: "User", id: ownerId }, ["password"]));
      const choose = (customerId: CustomerId) => operation(Sessions.choose(ownerId, session, customerId));
      const isIn = (customerId: CustomerId) =>
        Effect.map(
          Sessions.customerOf(session, "").pipe(Effect.provideService(Sessions.Named, customerId)),
          Option.isSome,
        );
      yield* choose(otherId);
      yield* choose(id);
      assert.deepStrictEqual([yield* isIn(id), yield* isIn(otherId)], [true, true]);
      yield* operation(Merging.mergeAs(id, mergerWith(otherId)));
      assert.deepStrictEqual([yield* isIn(id), yield* isIn(otherId)], [true, false]);
    }),
  );

  test.effect("can still send the mails again that either of them got", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Lena Schmidt", { email: lena });
      const { id: otherId } = yield* World.addCustomer("Schmidt & Co.", { email: office });
      const span = { from: CalendarDate.make("2024-12-01"), until: World.begin };
      yield* Zenobia.logMail(otherId, office, { _tag: "Statement", customerId: otherId, span });
      const { read } = yield* Database;
      const recipients = (customerId: CustomerId) =>
        Effect.flatMap(read.query.emailLogs.findMany({ where: { message: "Statement" } }), (mails) =>
          Effect.forEach(mails, (mail) =>
            Effect.map(
              inquiry(Mails.previewAgain(customerId, mail.id, { to: { _tag: "Owner" }, language: "en" })),
              Struct.get("recipient"),
            ),
          ),
        );
      assert.deepStrictEqual(yield* recipients(otherId), [office]);
      yield* operation(Merging.mergeAs(id, mergerWith(otherId)));
      assert.deepStrictEqual(yield* recipients(id), [lena]);
      yield* World.onAccount(id, Merging.split());
      assert.deepStrictEqual(yield* recipients(otherId), [office]);
    }),
  );

  test.effect("are what they were once they are split, also if one of them had closed", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Lena Schmidt", { email: lena });
      const { id: otherId } = yield* World.addCustomer("Schmidt & Co.", { email: office, status: "closed" });
      yield* operation(Merging.mergeAs(id, mergerWith(otherId)));
      yield* World.onAccount(id, Merging.split());
      const { read } = yield* Database;
      const other = yield* known(read.query.customers.findFirst({ where: { id: otherId } }));
      World.isWith(other, { status: "closed", closing: World.closed });
    }),
  );

  test.effect("get one mail with news in a quarter if either of them has had it", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Lena Schmidt", { email: lena, marketing: "quarterly" });
      const { id: otherId } = yield* World.addCustomer("Schmidt & Co.", { email: office, marketing: "all" });
      assert.isTrue(yield* getsNews(otherId));
      yield* operation(Merging.mergeAs(id, mergerWith(otherId)));
      assert.isFalse(yield* getsNews(id));
      yield* World.onAccount(id, Merging.split());
      assert.isTrue(yield* getsNews(id));
    }),
  );

  test.effect("get no more news once somebody ends them with the link of any mail that went to either", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Lena Schmidt", { email: lena, marketing: "all" });
      const { id: otherId } = yield* World.addCustomer("Schmidt & Co.", { email: office, marketing: "all" });
      const { id: third } = yield* World.addCustomer("Schmidt Holding", {
        email: Email.make("holding@example.org"),
        marketing: "all",
      });
      const link = yield* Subscribers.tokenOf({ _tag: "Customer", id: otherId, email: office });
      const chosen = inquiry(Mails.subscription(link));

      yield* operation(Merging.mergeAs(id, mergerWith(otherId, { facts: { email: "other" } })));
      yield* Mails.unsubscribe(link);
      assert.strictEqual(yield* choiceOf(id), "none");
      assert.deepStrictEqual(yield* chosen, { _tag: "News", email: office, choice: "none" });
      // The address is theirs still, so they can have them again too.
      yield* Mails.chooseNews(link, "quarterly");
      assert.strictEqual(yield* choiceOf(id), "quarterly");

      // The other account wanted all, but nobody gets news again who has ended them in the meantime.
      yield* World.onAccount(id, Merging.split());
      assert.deepStrictEqual([yield* choiceOf(id), yield* choiceOf(otherId)], ["quarterly", "none"]);
      yield* Mails.chooseNews(link, "all");
      yield* Mails.unsubscribe(link);
      assert.deepStrictEqual([yield* choiceOf(id), yield* choiceOf(otherId)], ["quarterly", "none"]);

      // Also once it is final, and the account has become part of a third one.
      yield* operation(Merging.mergeAs(id, mergerWith(otherId)));
      yield* operation(Merging.mergeAs(third, mergerWith(id)));
      yield* World.onAccount(third, Finality.finish());
      assert.deepStrictEqual(yield* chosen, { _tag: "News", email: office, choice: "all" });
      // It says nothing of the address of now, and only ends them.
      World.isWith(yield* Effect.flip(Mails.chooseNews(link, "quarterly")), { rule: "link_expired" });
      yield* Mails.unsubscribe(link);
      assert.strictEqual(yield* choiceOf(third), "none");
    }),
  );

  test.effect("pay what is open with the credit of both, as is said before it is done", () =>
    Effect.gen(function* () {
      const { id, invoice, otherId } = yield* owing;
      const found = yield* Merging.foresee(id, mergerWith(otherId));
      const { id: invoiceId, number, status } = invoice;
      assert.deepStrictEqual(found, [
        {
          _tag: "Settled",
          invoice: { id: invoiceId, number, status },
          from: World.dollars(4000),
          to: World.dollars(2500),
          on: CalendarDate.make("2025-01-23"),
        },
        { _tag: "Mails", count: 2 },
        { _tag: "Splittable", until: CalendarDate.make("2025-01-22") },
      ]);
      // Nothing of that has happened.
      assert.strictEqual(yield* World.creditOf(otherId), 1500);
      World.isWith(yield* World.invoiceNow(invoiceId), { credit: 0, customerId: id });

      yield* operation(Merging.mergeAs(id, mergerWith(otherId)));
      World.isWith(yield* World.invoiceNow(invoiceId), { credit: 0 });
      yield* World.onAccount(id, Finality.finish());
      assert.strictEqual(yield* World.creditOf(id), 0);
      World.isWith(yield* World.invoiceNow(invoiceId), { credit: 1500, status: "unpaid" });
    }),
  );

  test.effect("keep the credit where new invoices do not take it by themselves", () =>
    Effect.gen(function* () {
      const { id, invoice, otherId } = yield* owing;
      yield* World.setRules({ applyCredit: false });
      yield* operation(Merging.mergeAs(id, mergerWith(otherId)));
      yield* World.onAccount(id, Finality.finish());
      assert.strictEqual(yield* World.creditOf(id), 1500);
      World.isWith(yield* World.invoiceNow(invoice.id), { credit: 0 });
    }),
  );

  test.effect("are left out of every campaign that either of them was left out of", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Lena Schmidt");
      const { id: otherId } = yield* World.addCustomer("Lena Schmidt");
      const campaign = operation(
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
      const [both, theirs] = yield* Effect.all([campaign, campaign]);
      yield* operation(Campaigns.exclude(both, id, true));
      yield* operation(Campaigns.exclude(both, otherId, true));
      yield* operation(Campaigns.exclude(theirs, otherId, true));
      yield* operation(Merging.mergeAs(id, mergerWith(otherId)));
      for (const each of [both, theirs])
        World.isWith(yield* inquiry(Campaigns.readership(each)), { customers: 0, excluded: 1 });
    }),
  );

  test.effect("are not asked for elsewhere as long as it is only foreseen", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Lena Schmidt");
      const { id: otherId } = yield* World.addCustomer("Lena Schmidt");
      const elsewhere: Holders.Holder = {
        name: "elsewhere",
        erase: () => Ledger.refuse("in_use"),
        merge: () => Ledger.refuse("in_use"),
      };
      const withHolder = Effect.provideService(Holders.Holders, [elsewhere]);
      const merger = mergerWith(otherId);
      assert.strictEqual(yield* Desk.answerOf(Merging.foresee(id, merger).pipe(withHolder)), "done");
      assert.strictEqual(yield* Desk.answerOf(Merging.foresee(id, mergerWith(id))), "accounts_same");
      yield* operation(Merging.mergeAs(id, merger)).pipe(withHolder);
      const finished = World.onAccount(id, Finality.finish()).pipe(withHolder);
      assert.strictEqual(yield* Desk.answerOf(finished), "in_use");
    }),
  );
});
