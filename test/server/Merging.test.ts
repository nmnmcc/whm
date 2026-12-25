/** Two accounts that become one: whose words count, and what comes of it for the money and for who is told. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Redacted, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { type Answers, FieldKey } from "#domain/CustomFields";
import type { CustomerId } from "#domain/Ids";
import { type AccountMerger, answersApart, factsApart } from "#domain/Mergers";
import { Phone } from "#domain/Phone";
import { Email } from "#domain/Text";
import * as Accounts from "#server/Accounts";
import * as Billing from "#server/Billing";
import * as CustomFields from "#server/CustomFields";
import { Database } from "#server/database/Database";
import * as Erasure from "#server/Erasure";
import * as Ledger from "#server/Ledger";
import * as Merging from "#server/Merging";
import { inquiry, ofAccount, operation } from "#server/Operation";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const lena = Email.make("lena@example.org");
const office = Email.make("office@example.org");

const fill = (customerId: CustomerId, answers: Answers) =>
  World.onAccount(customerId, CustomFields.answer({ _tag: "Customer", customerId }, answers, "customer"));

const viewOf = (id: CustomerId) => inquiry(ofAccount(id)(Accounts.staffView));

const mergerWith = (otherId: CustomerId, chosen: Partial<AccountMerger> = {}): AccountMerger => ({
  otherId,
  remains: "this",
  facts: {},
  answers: {},
  ...chosen,
});

/** An account with an open invoice, and another one with credit. Nothing of the second is spent yet. */
const owing = Effect.gen(function* () {
  const productId = yield* World.addProduct({ prices: { monthly: 4000 } });
  const { id } = yield* World.addCustomer("Lena Schmidt");
  const { invoice } = yield* World.order(id, { products: [World.cartProduct(productId)] });
  const { id: otherId } = yield* World.addCustomer("Lena Schmidt");
  yield* World.onAccount(otherId, Billing.adjustCredit({ amount: Amount.Amount.make(1500), note: "Sorry" }));
  return { id, invoice, otherId };
});

layer(World.layer, { buildPerTest: true })("Two accounts of one customer", (test) => {
  test.effect("are compared by what they say differently", () =>
    Effect.gen(function* () {
      yield* World.addField({ _tag: "Customers" }, "tax_office");
      yield* World.addField({ _tag: "Customers" }, "door_code", { shape: { _tag: "Password", pattern: null } });
      const { id } = yield* World.addCustomer("Lena Schmidt", { email: lena, language: "de" });
      const { id: otherId } = yield* World.addCustomer("Lena Schmidt", { email: office, marketing: true });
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
      const { id: otherId } = yield* World.addCustomer("Schmidt & Co.", { email: office, marketing: true });
      yield* fill(otherId, { tax_office: Redacted.make("Nord"), hobby: Redacted.make("Chess") });

      const chosen = mergerWith(otherId, {
        remains: "other",
        facts: { email: "this", groupId: "this", marketing: "other", phone: "this" },
        answers: { [FieldKey.make("tax_office")]: "this", [FieldKey.make("hobby")]: "this" },
      });
      assert.strictEqual(yield* operation(Merging.mergeAs(id, chosen)), otherId);
      const after = yield* viewOf(otherId);
      World.isWith(after, { name: "Schmidt & Co.", email: lena, language: "en", marketing: true, phone, groupId });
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
        },
        { _tag: "Mails", count: 2 },
      ]);
      // Nothing of that has happened.
      assert.strictEqual(yield* World.creditOf(otherId), 1500);
      World.isWith(yield* World.invoiceNow(invoiceId), { credit: 0, customerId: id });

      yield* operation(Merging.mergeAs(id, mergerWith(otherId)));
      assert.strictEqual(yield* World.creditOf(id), 0);
      World.isWith(yield* World.invoiceNow(invoiceId), { credit: 1500, status: "unpaid" });
    }),
  );

  test.effect("keep the credit where new invoices do not take it by themselves", () =>
    Effect.gen(function* () {
      const { id, invoice, otherId } = yield* owing;
      yield* World.setRules({ applyCredit: false });
      yield* operation(Merging.mergeAs(id, mergerWith(otherId)));
      assert.strictEqual(yield* World.creditOf(id), 1500);
      World.isWith(yield* World.invoiceNow(invoice.id), { credit: 0 });
    }),
  );

  test.effect("are not asked for elsewhere as long as it is only foreseen", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Lena Schmidt");
      const { id: otherId } = yield* World.addCustomer("Lena Schmidt");
      const elsewhere: Erasure.Holder = {
        name: "elsewhere",
        erase: () => Ledger.refuse("in_use"),
        merge: () => Ledger.refuse("in_use"),
      };
      const withHolder = Effect.provideService(Erasure.Holders, [elsewhere]);
      const merger = mergerWith(otherId);
      assert.strictEqual(yield* Desk.answerOf(Merging.foresee(id, merger).pipe(withHolder)), "done");
      assert.strictEqual(yield* Desk.answerOf(operation(Merging.mergeAs(id, merger)).pipe(withHolder)), "in_use");
      assert.strictEqual(yield* Desk.answerOf(Merging.foresee(id, mergerWith(id))), "accounts_same");
    }),
  );
});
