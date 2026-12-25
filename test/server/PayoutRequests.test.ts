import { assert, layer } from "@effect/vitest";
import { Array, Effect, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { CustomerId, PayoutRequestId } from "#domain/Ids";
import { PayoutAccount, type PayoutSource, type PayoutWish } from "#domain/Payouts";
import type { Permission } from "#domain/Permission";
import * as Affiliates from "#server/Affiliates";
import { Database } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Erasure from "#server/Erasure";
import * as Ledger from "#server/Ledger";
import * as Merging from "#server/Merging";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import * as OwnAffiliate from "#server/OwnAffiliate";
import * as PayoutRequests from "#server/PayoutRequests";
import * as Staff from "#server/Staff";
import * as Workbench from "#server/Workbench";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const account = PayoutAccount.make({
  holder: "Ada Lovelace",
  number: "DE89370400440532013000",
  bank: "Commerzbank",
  bic: "COBADEFFXXX",
});
const ending = { holder: "Ada Lovelace", ending: "3000" };

const wish = (amount: number, to: PayoutWish["account"] = account): PayoutWish => ({
  amount: Amount.Positive.make(amount),
  account: to,
});

const request = (id: CustomerId, source: PayoutSource, what: PayoutWish) =>
  World.onAccount(id, PayoutRequests.request(source, what));

const ownOf = (id: CustomerId, source: PayoutSource) => inquiry(ofAccount(id)(PayoutRequests.own(source)));

const byStaff = <A, E, R>(id: PayoutRequestId, effect: Effect.Effect<A, E, R>) =>
  operation(PayoutRequests.withOwnerOf(id)(effect));

const payment = (paidOn: string) => ({ reference: "Transfer 1", paidOn: CalendarDate.make(paidOn) });

/** The requests of a customer that wait, the latest first. */
const waitingOf = (id: CustomerId, source: PayoutSource) => Effect.map(ownOf(id, source), Struct.get("waiting"));

/** Asks for some of the money of a source, and says which request that is. */
const waits = Effect.fnUntraced(function* (id: CustomerId, source: PayoutSource, amount: number) {
  yield* request(id, source, wish(amount));
  return (yield* known(Effect.map(waitingOf(id, source), (all) => all[0]))).id;
});

/** Somebody with credit where credit is sent to bank accounts. */
const withCredit = Effect.fnUntraced(function* (credit: number) {
  yield* World.setRules({ creditToBank: true });
  const { id } = yield* World.addCustomer();
  yield* World.onAccount(id, Ledger.grant(Amount.Amount.make(credit), { _tag: "Adjusted", note: "" }));
  return id;
});

/** An affiliate who can have so much sent to a bank account. */
const withCommission = Effect.fnUntraced(function* (commission: number) {
  yield* World.setRules({ affiliates: true, minimumPayout: 50, commissionToBank: true });
  const { id } = yield* World.addCustomer();
  yield* World.onAccount(id, Affiliates.join({ code: "ada" }));
  const buyer = yield* World.addCustomer("Charles Babbage");
  const plan = yield* World.addProduct({ prices: { monthly: commission * 10 } });
  const { invoice } = yield* World.order(buyer.id, { products: [World.cartProduct(plan)] }, "ada");
  yield* World.pay(invoice, "payment");
  yield* World.setDay("2025-02-20");
  return id;
});

const affiliateOf = (id: CustomerId) =>
  known(Effect.map(inquiry(ofAccount(id)(OwnAffiliate.view)), (own) => own ?? undefined));

/** What somebody finds of the payouts that wait who may see so much. */
const seenWith = Effect.fnUntraced(function* (permission: Permission) {
  const roleId = yield* operation(
    Staff.addRole({ name: `Sees ${permission}`, permissions: [permission], leavesOut: [] }),
  );
  const admin = yield* Desk.addAdmin(`${permission}-reader`, [], { roleId });
  const { entries } = yield* inquiry(Workbench.list({ kind: "Payout" })).pipe(Desk.asAdmin(admin));
  return Array.map(entries, Struct.get("what"));
});

layer(World.layer, { buildPerTest: true })("A payout to a bank account", (test) => {
  test.effect("takes the credit at once, which comes back if nothing is sent", () =>
    Effect.gen(function* () {
      const id = yield* withCredit(500);
      yield* request(id, "credit", wish(200));
      assert.strictEqual(yield* World.creditOf(id), 300);
      assert.strictEqual(yield* Desk.answerOf(request(id, "credit", wish(301))), "amount_exceeds_credit");

      const [first] = yield* waitingOf(id, "credit");
      World.isWith(first, { amount: World.dollars(200), account: ending });
      const withdrawn = yield* known(Effect.succeed(first));
      yield* World.onAccount(id, PayoutRequests.withdraw("credit", withdrawn.id));
      assert.strictEqual(yield* World.creditOf(id), 500);
      assert.strictEqual(
        yield* Desk.answerOf(World.onAccount(id, PayoutRequests.withdraw("credit", withdrawn.id))),
        "payout_not_waiting",
      );

      const declined = yield* waits(id, "credit", 500);
      assert.strictEqual(yield* World.creditOf(id), 0);
      yield* byStaff(declined, PayoutRequests.decline(declined, { reason: "The account belongs to somebody else" }));
      assert.strictEqual(yield* World.creditOf(id), 500);
      assert.deepStrictEqual(yield* waitingOf(id, "credit"), []);
      const { entries } = yield* inquiry(PayoutRequests.list({ customerId: id }));
      assert.deepStrictEqual(
        Array.map(entries, ({ closed }) => closed?.outcome),
        ["declined", "withdrawn"],
      );
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("PayoutRequested"), 2);
      assert.strictEqual(yield* World.mailsOf("PayoutDeclined"), 1);
    }),
  );

  test.effect("of credit is in the books when it was sent, and takes nothing twice", () =>
    Effect.gen(function* () {
      const id = yield* withCredit(500);
      const asked = yield* waits(id, "credit", 200);
      const pay = (paidOn: string) => byStaff(asked, PayoutRequests.pay(asked, payment(paidOn)));
      assert.strictEqual(yield* Desk.answerOf(pay("2025-01-16")), "payment_in_future");
      yield* pay("2025-01-15");
      assert.strictEqual(yield* World.creditOf(id), 300);
      assert.strictEqual(yield* Desk.answerOf(pay("2025-01-15")), "payout_not_waiting");
      const { read } = yield* Database;
      World.isWith(yield* read.query.transactions.findFirst(), {
        customerId: id,
        gateway: "banktransfer",
        reference: "Transfer 1",
        amount: -200,
      });
      World.isWith(yield* inquiry(PayoutRequests.view(asked)), { account, amount: World.dollars(200) });
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("PayoutSent"), 1);
    }),
  );

  test.effect("of commission leaves the rest to be paid out in another way", () =>
    Effect.gen(function* () {
      const id = yield* withCommission(300);
      assert.strictEqual(yield* Desk.answerOf(request(id, "commission", wish(49))), "payout_below_minimum");
      const asked = yield* waits(id, "commission", 200);
      World.isWith(yield* affiliateOf(id), { payable: World.dollars(100), paidOut: World.dollars(0) });
      assert.strictEqual(yield* Desk.answerOf(request(id, "commission", wish(101))), "payout_exceeds_commission");
      yield* World.onAccount(id, Affiliates.payOut());
      assert.strictEqual(yield* World.creditOf(id), 100);
      World.isWith(yield* affiliateOf(id), { payable: World.dollars(0), paidOut: World.dollars(100) });

      yield* byStaff(asked, PayoutRequests.pay(asked, payment("2025-02-20")));
      World.isWith(yield* affiliateOf(id), { payable: World.dollars(0), paidOut: World.dollars(300) });
      assert.strictEqual(yield* World.creditOf(id), 100);
      const { entries } = yield* inquiry(ofAccount(id)(Affiliates.payoutList({})));
      assert.deepStrictEqual(Array.map(entries, Struct.get("reference")), ["Transfer 1", null]);
    }),
  );

  test.effect("goes where the last one went if no other account is named, and there is none without the operator", () =>
    Effect.gen(function* () {
      const id = yield* withCredit(500);
      assert.strictEqual(yield* Desk.answerOf(request(id, "credit", wish(100, null))), "payout_without_account");
      yield* request(id, "credit", wish(100));
      yield* request(id, "credit", wish(100, null));
      const { offer, waiting } = yield* ownOf(id, "credit");
      assert.deepStrictEqual(Array.map(waiting, Struct.get("account")), [ending, ending]);
      assert.deepStrictEqual(offer, { account: ending, available: World.dollars(300), minimum: null });
      assert.strictEqual(yield* Desk.answerOf(request(id, "commission", wish(100))), "payout_to_bank_disabled");

      // What waits already can still be sent or had back.
      yield* World.setRules({});
      assert.isNull((yield* ownOf(id, "credit")).offer);
      assert.lengthOf(yield* waitingOf(id, "credit"), 2);
      assert.strictEqual(yield* Desk.answerOf(request(id, "credit", wish(100))), "payout_to_bank_disabled");
    }),
  );

  test.effect("is nothing that another customer finds, and is withdrawn where it was asked for", () =>
    Effect.gen(function* () {
      const id = yield* withCredit(500);
      const asked = yield* waits(id, "credit", 200);
      const other = yield* World.addCustomer("Charles Babbage");
      assert.strictEqual(
        yield* Desk.answerOf(World.onAccount(other.id, PayoutRequests.withdraw("credit", asked))),
        "NotFound",
      );
      assert.strictEqual(
        yield* Desk.answerOf(World.onAccount(id, PayoutRequests.withdraw("commission", asked))),
        "NotFound",
      );
      assert.lengthOf(yield* waitingOf(id, "credit"), 1);
    }),
  );

  test.effect("moves along when two accounts become one, and keeps an account from being erased", () =>
    Effect.gen(function* () {
      const id = yield* withCredit(500);
      yield* waits(id, "credit", 500);
      const remaining = yield* World.addCustomer("Ada King");
      yield* operation(Merging.merge(id, remaining.id));
      const [asked] = yield* waitingOf(remaining.id, "credit");
      const { id: moved } = yield* known(Effect.succeed(asked));
      const erase = World.onAccount(remaining.id, Erasure.erase(true));
      assert.strictEqual(yield* Desk.answerOf(erase), "account_has_payouts");
      yield* byStaff(moved, PayoutRequests.pay(moved, payment("2025-01-15")));
      yield* erase;
      const { read } = yield* Database;
      assert.strictEqual(yield* read.$count(tables.payoutRequests), 0);
    }),
  );

  test.effect("waits for staff who look after the money", () =>
    Effect.gen(function* () {
      // Somebody has to have every right before anyone has only some.
      yield* Desk.addAdmin("Root");
      const id = yield* withCredit(500);
      yield* waits(id, "credit", 200);
      const [seen] = yield* seenWith("billing");
      World.isWith(seen, { _tag: "Payout", source: "credit", amount: World.dollars(200) });
      assert.deepStrictEqual(yield* seenWith("support"), []);
    }),
  );
});
