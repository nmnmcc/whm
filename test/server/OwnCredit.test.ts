/** The credit of an account as its customer sees it, uses it and adds to it. */
import { NodeHttpServer } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Layer, Schema, Stream, String, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { type CreditChange, type CreditReason, type CreditSelection, PurchasedCredit } from "#domain/Credit";
import type { CustomerId, InvoiceId } from "#domain/Ids";
import type { ContactPermission } from "#domain/Vocabulary";
import * as Billing from "#server/Billing";
import * as Charging from "#server/Charging";
import * as Credits from "#server/Credits";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { Backend } from "#server/http/Backend";
import * as Invoices from "#server/Invoices";
import * as Ledger from "#server/Ledger";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import * as OwnCredit from "#server/OwnCredit";
import * as Sessions from "#server/Sessions";

import { cookieOf, send } from "../support/calls.ts";
import { addMember } from "../support/desk.ts";
import * as World from "../support/world.ts";

const services = Backend.layer.pipe(Layer.provide(NodeHttpServer.layerHttpServices), Layer.provideMerge(World.layer));

const summaryOf = (id: CustomerId) => inquiry(ofAccount(id)(OwnCredit.summary));
const chargingOf = (id: CustomerId) => inquiry(ofAccount(id)(Charging.view));
const listOf = (id: CustomerId, selection: CreditSelection = {}) =>
  Effect.map(inquiry(ofAccount(id)(OwnCredit.list(selection))), Struct.get("entries"));
const amountsOf = (id: CustomerId, selection?: CreditSelection) =>
  Effect.map(listOf(id, selection), (entries) => Array.map(entries, ({ amount }) => amount.amount));

const grant = (id: CustomerId, amount: number, note = "For the trouble") =>
  World.onAccount(id, Ledger.grant(Amount.Amount.make(amount), { _tag: "Adjusted", note }));

/** An invoice for some work, which has just been issued. */
const billed = Effect.fnUntraced(function* (id: CustomerId, amount: number) {
  const invoice = yield* World.onAccount(
    id,
    Billing.write({
      due: World.begin,
      notes: "",
      lines: [{ description: "Website work", amount: Amount.Amount.make(amount), taxable: false }],
    }),
  );
  yield* World.onAccount(id, Invoices.publish(invoice, false));
  return invoice;
});

const statusOf = (id: InvoiceId) => Effect.map(World.invoiceNow(id), Struct.get("status"));

const methodOf = (id: CustomerId) =>
  Effect.map(
    known(Database.use(({ read }) => read.query.payMethods.findFirst({ where: { customerId: id } }))),
    Struct.get("id"),
  );

const signedIn = (id: CustomerId) =>
  Effect.map(
    operation(Effect.flatMap(Effect.orDie(World.ownerOf(id)), (person) => Sessions.begin(person, ["password"]))),
    (token) => cookieOf("customer", token),
  );

layer(World.layer, { buildPerTest: true })("The credit of an account", (test) => {
  test.effect("is told change by change, with what there was after each, however it is narrowed down", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* grant(id, 3000);
      const invoice = yield* billed(id, 1000);
      yield* grant(id, 50, "Welcome back");
      const { id: other } = yield* World.addCustomer("Grace Hopper");
      yield* grant(other, 700);

      const [last, used, first] = yield* listOf(id);
      World.isWith(last, { amount: World.dollars(50), balance: World.dollars(2050), invoice: null, paidBy: null });
      World.isWith(used, { amount: World.dollars(-1000), balance: World.dollars(2000) });
      World.isWith(used?.invoice ?? undefined, { id: invoice });
      World.isWith(first, { amount: World.dollars(3000), balance: World.dollars(3000) });

      assert.deepStrictEqual(yield* amountsOf(id, { kind: "used" }), [-1000]);
      assert.deepStrictEqual(yield* amountsOf(id, { kind: "adjusted" }), [50, 3000]);
      assert.deepStrictEqual(yield* amountsOf(id, { kind: "bought" }), []);
      assert.deepStrictEqual(yield* amountsOf(id, { search: "website" }), [-1000]);
      assert.deepStrictEqual(yield* amountsOf(id, { search: "welcome" }), [50]);
      // The balance is that of the account, not that of the rows that are left.
      World.isWith((yield* listOf(id, { search: "welcome" }))[0], { balance: World.dollars(2050) });
      assert.deepStrictEqual(yield* amountsOf(other), [700]);
    }),
  );

  test.effect("is summed up for this year, as the clocks of the operator have it", () =>
    Effect.gen(function* () {
      yield* World.setRules({ timeZone: "Asia/Tokyo" });
      const { id } = yield* World.addCustomer();
      const entered = (moment: string, amount: number, reason: CreditReason) =>
        operation(
          Writer.use((writer) =>
            writer.insert(tables.creditEntries).values({
              customerId: id,
              amount: Amount.Amount.make(amount),
              reason,
              createdAt: DateTime.makeUnsafe(moment),
            }),
          ),
        );
      yield* entered("2024-12-31T14:30:00Z", 900, { _tag: "Commission" });
      // In Tokyo the new year has begun.
      yield* entered("2024-12-31T15:30:00Z", 500, { _tag: "Commission" });
      yield* entered("2025-01-10T12:00:00Z", 2000, { _tag: "FundsAdded", invoice: "INV-7" });
      yield* entered("2025-01-11T12:00:00Z", -700, { _tag: "Applied", invoice: "INV-8" });

      World.isWith(yield* summaryOf(id), {
        balance: World.dollars(2700),
        bought: World.dollars(2000),
        used: World.dollars(700),
        commission: World.dollars(500),
        years: ["2025", "2024"],
      });
      assert.deepStrictEqual(yield* amountsOf(id, { year: "2025" }), [-700, 2000, 500]);
      assert.deepStrictEqual(yield* amountsOf(id, { year: "2024" }), [900]);
    }),
  );

  test.effect("is a file with the same rows", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* grant(id, 3000);
      yield* billed(id, 1000);
      const { content } = yield* inquiry(
        ofAccount(id)(OwnCredit.file(World.contactOf(id, ["billing"]), { kind: "used" })),
      );
      const [head, row, none] = String.split("\r\n")(yield* Stream.mkString(Stream.decodeText(content)));
      assert.strictEqual(head, "Date,Kind,Contents,Invoice,Amount,Credit");
      assert.match(row ?? "", /^[\d-]{10},Used,Website work,[^,]+,-10\.00,20\.00$/u);
      assert.strictEqual(none, "");
    }),
  );

  test.effect("pays new invoices by itself as the customer wants it, and until then as the operator does", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* grant(id, 5000);
      const isAutomatic = Effect.map(chargingOf(id), Struct.get("usesCredit"));
      const use = (usesCredit: boolean) =>
        Effect.flatMap(chargingOf(id), (charging) =>
          World.onAccount(id, Charging.choose({ ...Struct.omit(charging, ["currency"]), usesCredit })),
        );
      assert.isTrue(yield* isAutomatic);
      assert.strictEqual(yield* statusOf(yield* billed(id, 1000)), "paid");

      yield* World.setRules({ applyCredit: false });
      assert.isFalse(yield* isAutomatic);
      assert.strictEqual(yield* statusOf(yield* billed(id, 1000)), "unpaid");

      yield* use(true);
      assert.isTrue(yield* isAutomatic);
      assert.strictEqual(yield* statusOf(yield* billed(id, 1000)), "paid");

      yield* World.setRules({ applyCredit: true });
      yield* use(false);
      yield* use(false);
      assert.strictEqual(yield* statusOf(yield* billed(id, 1000)), "unpaid");
      assert.strictEqual(yield* World.creditOf(id), 3000);
      // What changes nothing is not noted.
      const chosen = yield* Database.use(({ read }) =>
        read.query.activities.findMany({ where: { customerId: id }, orderBy: { id: "asc" } }),
      );
      assert.deepStrictEqual(
        Array.flatMap(chosen, ({ activity }) => (activity._tag === "CreditUseChosen" ? [activity.isAutomatic] : [])),
        [true, false],
      );
      assert.isFalse(Array.some(chosen, ({ activity }) => activity._tag === "ChargingChosen"));
    }),
  );

  test.effect("is offered in the steps that the limits leave", () =>
    Effect.gen(function* () {
      const steps = [500, 2000, 5000, 10_000];
      yield* World.setRules({ creditSteps: steps, creditMinimum: 1000, creditLimit: 6000 });
      const { id } = yield* World.addCustomer();
      const offered = Effect.map(summaryOf(id), ({ offer }) => offer.steps);
      assert.deepStrictEqual(yield* offered, [2000, 5000]);
      yield* grant(id, 3000);
      assert.deepStrictEqual(yield* offered, [2000]);
      yield* World.setRules({ creditSteps: steps });
      assert.deepStrictEqual(yield* offered, steps);
    }),
  );
});

layer(services, { buildPerTest: true })("Whoever adds credit", (test) => {
  /** Buys credit over HTTP, as the page does. */
  const buy = Effect.fnUntraced(function* (cookie: string, body: Schema.Json) {
    const answer = yield* send("/api/credit", { method: "POST", headers: { cookie }, body });
    assert.strictEqual(answer.status, 200);
    return yield* Effect.flatMap(
      Effect.promise(() => answer.json()),
      Schema.decodeUnknownEffect(Schema.toCodecJson(PurchasedCredit)),
    );
  });
  test.effect("pays for it at once with what is kept", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* World.addPayMethod(id);
      const way = { payMethodId: yield* methodOf(id) };
      const { invoiceId, payment } = yield* buy(yield* signedIn(id), { amount: 2000, way });
      assert.strictEqual(payment._tag, "Booked");
      assert.strictEqual(yield* statusOf(invoiceId), "paid");
      const [bought] = yield* listOf(id);
      World.isWith(bought, {
        amount: World.dollars(2000),
        balance: World.dollars(2000),
        paidBy: { gateway: "stripe", method: "4242" },
      });
    }),
  );

  test.effect("hears at once that it did not go through, and can pay the invoice in another way", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* World.addPayMethod(id, "empty");
      const cookie = yield* signedIn(id);
      const failed = yield* buy(cookie, { amount: 2000, way: { payMethodId: yield* methodOf(id) } });
      assert.strictEqual(failed.payment._tag, "Failed");
      assert.strictEqual(yield* statusOf(failed.invoiceId), "unpaid");
      assert.strictEqual(yield* World.creditOf(id), 0);
    }),
  );

  test.effect("waits for a bank, goes on at a provider, or pays later", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* World.addPayMethod(id, "bank");
      const cookie = yield* signedIn(id);
      const waiting = yield* buy(cookie, { amount: 2000, way: { payMethodId: yield* methodOf(id) } });
      assert.strictEqual(waiting.payment._tag, "Pending");
      const begun = yield* buy(cookie, { amount: 2000, way: { gateway: "stripe" } });
      World.isWith(begun.payment, { _tag: "Begun" });
      if (begun.payment._tag === "Begun") assert.strictEqual(begun.payment.checkout._tag, "Redirect");
      assert.strictEqual((yield* buy(cookie, { amount: 2000 })).payment._tag, "Open");
      assert.strictEqual(yield* World.creditOf(id), 0);
    }),
  );

  test.effect("never pays with what somebody else keeps, nor without the right to pay", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const { id: other } = yield* World.addCustomer("Grace Hopper");
      yield* World.addPayMethod(other);
      const theirs = yield* methodOf(other);
      const tried = yield* buy(yield* signedIn(id), { amount: 2000, way: { payMethodId: theirs } });
      assert.strictEqual(tried.payment._tag, "Failed");
      assert.strictEqual(yield* World.creditOf(id), 0);

      const permissions: ReadonlyArray<ContactPermission> = ["services"];
      const { userId } = yield* addMember(id, { rights: World.rightsTo(...permissions) });
      const kim = cookieOf("customer", yield* operation(Sessions.begin({ _tag: "User", id: userId }, ["password"])));
      const answer = yield* send("/api/credit", { method: "POST", headers: { cookie: kim }, body: { amount: 2000 } });
      assert.strictEqual(answer.status, 403);
      const charging = Struct.omit(yield* chargingOf(id), ["currency"]);
      const turned = yield* send("/api/charging", {
        method: "PUT",
        headers: { cookie: kim },
        body: { ...charging, usesCredit: false },
      });
      assert.strictEqual(turned.status, 403);
      assert.isTrue((yield* chargingOf(id)).usesCredit);
    }),
  );

  test.effect("says why staff gave it, and not what they call that among themselves", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const change: CreditChange = {
        _tag: "Given",
        cause: "goodwill",
        amount: Amount.Positive.make(500),
        note: "For the trouble",
        notify: true,
      };
      yield* World.onAccount(id, Credits.adjust(change));
      const headers = { cookie: yield* signedIn(id) };
      const answers = yield* Effect.forEach(
        ["/api/credit", "/api/statement?from=2025-01-01&until=2029-12-31"],
        Effect.fnUntraced(function* (path) {
          const answer = yield* send(path, { headers });
          assert.strictEqual(answer.status, 200, path);
          return yield* Effect.promise(() => answer.text());
        }),
      );
      for (const answer of answers) {
        assert.include(answer, "For the trouble");
        assert.notInclude(answer, "goodwill");
      }
    }),
  );
});
