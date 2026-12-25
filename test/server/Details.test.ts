import { assert, layer } from "@effect/vitest";
import { Array, Effect, Redacted, String, Struct } from "effect";

import type { CustomerEdit } from "#domain/Accounts";
import type { AdminId, CustomerId } from "#domain/Ids";
import type { TermsChange } from "#domain/Terms";
import * as Accounts from "#server/Accounts";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Logs from "#server/Logs";
import { inquiry, ofAccount, operation } from "#server/Operation";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const seen = (id: CustomerId) => inquiry(ofAccount(id)(Accounts.staffView));

const agree = (admin: AdminId, id: CustomerId, change: TermsChange) =>
  World.onAccount(id, Accounts.agree(change)).pipe(Desk.asAdmin(admin));
const edit = (admin: AdminId, id: CustomerId, change: CustomerEdit) =>
  World.onAccount(id, Accounts.edit(change)).pipe(Desk.asAdmin(admin));

/** What staff did with the account, the newest first. */
const logged = (id: CustomerId) =>
  Effect.map(inquiry(Logs.activities({ customerId: id })), ({ entries }) =>
    Array.map(entries, ({ activity, name }) =>
      activity._tag === "TermChanged" ? `${name}: ${activity.term} ${activity.on ? "on" : "off"}` : activity._tag,
    ),
  );

const usual = {
  taxExempt: false,
  chargeExempt: false,
  noticeExempt: false,
  lateFeeExempt: false,
  overdueExempt: false,
  separateInvoices: false,
  separateLines: false,
  staysActive: false,
};

layer(World.layer, { buildPerTest: true })("What staff write down about a customer", (test) => {
  test.effect("holds each term by itself, so that two of them can agree on something at the same time", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const alan = yield* Desk.addAdmin("Alan");
      const { id } = yield* World.addCustomer();
      yield* Effect.all([agree(ada, id, { taxExempt: true }), agree(alan, id, { chargeExempt: true })], {
        concurrency: "unbounded",
      });
      assert.deepStrictEqual((yield* seen(id)).terms, { ...usual, taxExempt: true, chargeExempt: true });
      assert.includeMembers(yield* logged(id), ["Ada: taxExempt on", "Alan: chargeExempt on"]);
    }),
  );

  test.effect("tells the log of a term only if it is another one than before", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const { id } = yield* World.addCustomer();
      yield* agree(ada, id, { lateFeeExempt: true, staysActive: false });
      yield* agree(ada, id, { lateFeeExempt: true });
      yield* agree(ada, id, {});
      yield* agree(ada, id, { lateFeeExempt: false });
      assert.deepStrictEqual((yield* seen(id)).terms, usual);
      assert.deepStrictEqual(Array.filter(yield* logged(id), String.startsWith("Ada: ")), [
        "Ada: lateFeeExempt off",
        "Ada: lateFeeExempt on",
      ]);
    }),
  );

  test.effect("changes in the part that they send, and in nothing else", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const alan = yield* Desk.addAdmin("Alan");
      const { id } = yield* World.addCustomer();
      const before = yield* seen(id);
      const address = { ...World.registrant.address, lines: ["1 New Street"] };
      yield* Effect.all([edit(ada, id, { address }), edit(alan, id, { language: "fr" })], {
        concurrency: "unbounded",
      });
      const after = yield* seen(id);
      assert.deepStrictEqual(after.address?.lines, ["1 New Street"]);
      assert.strictEqual(after.language, "fr");
      const others = ["name", "company", "phone", "taxId", "currency", "marketing", "receiving", "terms"] as const;
      assert.deepStrictEqual(Struct.pick(after, others), Struct.pick(before, others));
    }),
  );

  test.effect("can be the answers to custom fields alone", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      yield* World.addField({ _tag: "Customers" }, "tax_office");
      const { id } = yield* World.addCustomer();
      yield* edit(ada, id, { answers: { tax_office: Redacted.make("Mitte") } });
      assert.deepStrictEqual(
        Array.map((yield* seen(id)).fields, ({ value }) => value),
        ["Mitte"],
      );
    }),
  );
});

layer(World.layer, { buildPerTest: true })("What staff see of a customer first", (test) => {
  test.effect("is what they owe, and what of it is late", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice } = yield* World.order(id, { products: [World.cartProduct(product)] });
      const owed = Effect.map(seen(id), ({ money }): ReadonlyArray<number | undefined> => [
        money?.unpaid.amount,
        money?.overdue.amount,
      ]);
      yield* World.setDay(invoice.dueOn);
      assert.deepStrictEqual(yield* owed, [1000, 0]);
      yield* World.setDay("2025-03-01");
      assert.deepStrictEqual(yield* owed, [1000, 1000]);
    }),
  );

  test.effect("is whether its owner shows more than a password", () =>
    Effect.gen(function* () {
      const { id, ownerId } = yield* World.addCustomer();
      const isTwoStep = Effect.map(seen(id), ({ owner }) => owner.isTwoStep);
      assert.isFalse(yield* isTwoStep);
      yield* operation(
        Effect.flatMap(Writer, (writer) =>
          writer.insert(tables.passkeys).values({
            userId: ownerId,
            name: "Telephone",
            credential: new Uint8Array([1]),
            publicKey: new Uint8Array([2]),
            algorithm: -7,
            isVerified: true,
            counter: 0,
          }),
        ),
      );
      assert.isTrue(yield* isTwoStep);
    }),
  );
});
