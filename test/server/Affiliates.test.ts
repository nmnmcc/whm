import { assert, layer } from "@effect/vitest";
import { Array, Effect, Schema, Struct } from "effect";

import type { AffiliateTerms, Settlement } from "#domain/Affiliates";
import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import { NotFound } from "#domain/Errors";
import type { AffiliateId, CustomerId, InvoiceId, ProductId } from "#domain/Ids";
import * as Rate from "#domain/Rate";
import { Actor } from "#server/Actor";
import * as Affiliates from "#server/Affiliates";
import * as Billing from "#server/Billing";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import * as OwnAffiliate from "#server/OwnAffiliate";
import * as Payments from "#server/Payments";
import * as Products from "#server/Products";
import * as Rewriting from "#server/Rewriting";

import { answerOf } from "../support/desk.ts";
import * as World from "../support/world.ts";

/** An affiliate who brought someone that pays a price, and the commission for that. */
const broughtFor = Effect.fnUntraced(function* (price: number, rules: Parameters<typeof World.setRules>[0] = {}) {
  yield* World.setRules({ affiliates: true, minimumPayout: 50, ...rules });
  const { id: seller } = yield* World.addCustomer();
  yield* World.onAccount(seller, Affiliates.join());
  const { read } = yield* Database;
  const { code, id: affiliateId } = yield* known(read.query.affiliates.findFirst());
  const buyer = yield* World.addCustomer("Charles Babbage");
  const plan = yield* World.addProduct({ prices: { monthly: price } });
  const { invoice } = yield* World.order(buyer.id, { products: [World.cartProduct(plan)] }, code);
  yield* World.pay(invoice, "payment");
  const { id: commissionId } = yield* known(read.query.commissions.findFirst());
  return { affiliateId, buyer: buyer.id, code, commissionId, invoice, seller };
});
const earned = broughtFor(1000);

/** What an affiliate can have paid out, what they still have to wait for, and what they got. */
const balanceOf = (affiliateId: AffiliateId) =>
  Effect.map(inquiry(Affiliates.staffView(affiliateId)), ({ maturing, paidOut, payable }): ReadonlyArray<number> => [
    payable.amount,
    maturing.amount,
    paidOut.amount,
  ]);

const agree = (affiliateId: AffiliateId, terms: AffiliateTerms | null) =>
  operation(Affiliates.withAffiliate(affiliateId)(Affiliates.agree(terms)));

const share = (rate: number) => ({ _tag: "Share", rate: Rate.Rate.make(rate) }) as const;

/** The payment of an invoice that is still in the books. */
const paymentOf = Effect.fnUntraced(function* (id: InvoiceId) {
  const { payments } = yield* inquiry(Billing.staffView(id));
  const { id: payment } = yield* Effect.fromOption(
    Array.findFirst(payments, ({ amount, isStruck }) => amount > 0 && !isStruck),
  );
  return payment;
});
const strike = (id: InvoiceId) => Effect.flatMap(paymentOf(id), (payment) => Payments.strike(payment));
const refund = (id: InvoiceId, amount: number) =>
  Effect.flatMap(paymentOf(id), (payment) =>
    Payments.refund(payment, {
      amount: Amount.Positive.make(amount),
      way: { _tag: "External", reference: `back ${amount}` },
      reason: "",
      notify: false,
    }),
  );

/** What staff have transferred by themselves. */
const bank = (amount: number): Settlement => ({
  _tag: "External",
  amount: Amount.Positive.make(amount),
  reference: "Transfer 1",
});

const joins = (id: CustomerId, code: string) => answerOf(World.onAccount(id, Affiliates.join({ code })));
const renames = (id: CustomerId, code: string) => answerOf(World.onAccount(id, Affiliates.rename({ code })));
const follows = (code: string) =>
  answerOf(Effect.provideService(Affiliates.visit(code), Actor, { _tag: "Guest", ip: "192.0.2.1" }));

const count = (search: string) =>
  Effect.map(inquiry(Affiliates.staffList({ search })), ({ entries }) => entries.length);

layer(World.layer, { buildPerTest: true })("Affiliates", (test) => {
  test.effect("earn a share of what those they bring pay, when that can no longer be refunded", () =>
    Effect.gen(function* () {
      const { seller } = yield* earned;
      const { id: ownerId } = yield* World.ownerOf(seller);
      const payOut = World.onAccount(seller, Affiliates.payOut()).pipe(
        Effect.provideService(Actor, { _tag: "User", id: ownerId, contactId: null, ip: "" }),
      );
      World.isWith(yield* Effect.flip(payOut), { rule: "payout_below_minimum" });
      yield* World.setDay("2025-02-20");
      yield* payOut;
      assert.strictEqual(yield* World.creditOf(seller), 100);
      World.isWith(yield* Effect.flip(payOut), { rule: "payout_below_minimum" });
    }),
  );

  test.effect("earn nothing from their own orders", () =>
    Effect.gen(function* () {
      yield* World.setRules({ affiliates: true });
      const { id } = yield* World.addCustomer();
      yield* World.onAccount(id, Affiliates.join());
      const { read } = yield* Database;
      const { code } = yield* known(read.query.affiliates.findFirst());
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice } = yield* World.order(id, { products: [World.cartProduct(plan)] }, code);
      yield* World.pay(invoice, "payment");
      // It is the same person, whatever the account is called.
      const { id: ownerId } = yield* World.ownerOf(id);
      const second = yield* World.addCustomer("Analytical Engines", { ownerId });
      const { invoice: another } = yield* World.order(second.id, { products: [World.cartProduct(plan)] }, code);
      yield* World.pay(another, "payment");
      assert.lengthOf(yield* read.query.commissions.findMany(), 0);
    }),
  );

  test.effect("earn with a product what is said of it, unless something was agreed with them", () =>
    Effect.gen(function* () {
      const { affiliateId, buyer, code, seller } = yield* earned;
      const { read } = yield* Database;
      const [certificate, server] = [
        yield* World.addProduct({ prices: { monthly: 1000 } }),
        yield* World.addProduct({ prices: { monthly: 1000 } }),
      ];
      yield* operation(Products.setCommission(certificate, { commission: { _tag: "None" } }));
      const own = { _tag: "Own", commission: share(20_000), recurring: true } as const;
      yield* operation(Products.setCommission(server, { commission: own }));
      assert.deepStrictEqual(yield* inquiry(Products.commission(server)), { commission: own });
      /** What the affiliate earns with one more order of a product. */
      const earnedWith = Effect.fnUntraced(function* (product: ProductId) {
        const before = yield* read.query.commissions.findMany();
        const { invoice } = yield* World.order(buyer, { products: [World.cartProduct(product)] }, code);
        yield* World.pay(invoice, `payment ${invoice.id}`);
        const after = yield* read.query.commissions.findMany({ orderBy: { id: "asc" } });
        return Array.map(Array.drop(after, before.length), Struct.get("amount"));
      });
      assert.deepStrictEqual(yield* earnedWith(certificate), []);
      assert.deepStrictEqual(yield* earnedWith(server), [200]);
      const forAffiliate = Effect.map(inquiry(ofAccount(seller)(OwnAffiliate.program)), ({ products }) =>
        Array.map(products, ({ commission: brings, terms }) => ({ earned: terms?.commission ?? null, brings })),
      );
      assert.deepStrictEqual(yield* forAffiliate, [
        { earned: share(10_000), brings: World.dollars(100) },
        { earned: null, brings: World.dollars(0) },
        { earned: share(20_000), brings: World.dollars(200) },
      ]);

      yield* agree(affiliateId, { commission: share(5000), recurring: false });
      assert.deepStrictEqual(yield* earnedWith(certificate), [50]);
      assert.deepStrictEqual(yield* earnedWith(server), [50]);
      const agreed = { earned: share(5000), brings: World.dollars(50) };
      assert.deepStrictEqual(yield* forAffiliate, [agreed, agreed, agreed]);
      World.isWith(yield* inquiry(Affiliates.staffView(affiliateId)), { commission: share(5000), isAgreed: true });

      yield* agree(affiliateId, null);
      yield* World.setRules({ affiliates: true, commission: share(30_000) });
      World.isWith(yield* inquiry(Affiliates.staffView(affiliateId)), { commission: share(30_000), isAgreed: false });
      assert.deepStrictEqual(yield* earnedWith(yield* World.addProduct({ prices: { monthly: 1000 } })), [300]);
    }),
  );

  test.effect("earn with renewals of a product that says so, and with no others", () =>
    Effect.gen(function* () {
      const { buyer, code } = yield* earned;
      const { read } = yield* Database;
      const server = yield* World.addProduct({ prices: { monthly: 1000 } });
      yield* operation(
        Products.setCommission(server, { commission: { _tag: "Own", commission: share(20_000), recurring: true } }),
      );
      const { invoice } = yield* World.order(buyer, { products: [World.cartProduct(server)] }, code);
      yield* World.pay(invoice, "server");
      yield* World.work;
      yield* World.liveThrough("2025-02-15");
      yield* Effect.forEach(yield* World.unpaid(buyer), (due) => World.pay(due, `renewal ${due.id}`));
      const all = yield* read.query.commissions.findMany({ orderBy: { id: "asc" } });
      // The other service was renewed as well.
      assert.deepStrictEqual(Array.map(all, Struct.get("amount")), [100, 200, 200]);
    }),
  );

  test.effect("see what they earned and how it was paid, but not from whom", () =>
    Effect.gen(function* () {
      const { affiliateId, commissionId, seller } = yield* earned;
      const own = ofAccount(seller);
      World.isWith((yield* inquiry(own(OwnAffiliate.view))) ?? undefined, {
        payable: World.dollars(0),
        maturing: World.dollars(100),
        paidOut: World.dollars(0),
        customers: 1,
      });
      World.isWith(yield* inquiry(own(OwnAffiliate.program)), {
        commission: share(10_000),
        recurring: false,
        remembersFor: 90,
        maturesAfter: 30,
        minimum: World.dollars(50),
        toBank: false,
      });
      const { entries } = yield* inquiry(own(Affiliates.commissionList({})));
      assert.deepStrictEqual(Array.map(entries, Struct.omit(["createdAt", "id"])), [
        {
          product: { en: "Plan 1" },
          isRenewal: false,
          paid: World.dollars(1000),
          rate: Rate.Rate.make(10_000),
          amount: World.dollars(100),
          maturesOn: CalendarDate.make("2025-02-14"),
          reversed: false,
        },
      ]);
      const forStaff = yield* inquiry(Affiliates.staffCommissionList(affiliateId, {}));
      World.isWith(forStaff.entries[0], { id: commissionId, amount: World.dollars(100) });
      World.isWith(forStaff.entries[0]?.customer, { name: "Charles Babbage" });

      const buyer = yield* World.addCustomer("Grace Hopper");
      assert.isNull(yield* inquiry(ofAccount(buyer.id)(OwnAffiliate.view)));
      assert.lengthOf((yield* inquiry(ofAccount(buyer.id)(Affiliates.commissionList({})))).entries, 0);
    }),
  );

  test.effect("get a commission earlier, or lose it, if staff say so", () =>
    Effect.gen(function* () {
      const { affiliateId, commissionId, seller } = yield* earned;
      const staff = (effect: ReturnType<typeof Affiliates.approve | typeof Affiliates.reverse>) =>
        operation(Affiliates.withEarnerOf(commissionId)(effect));
      const settle = (settlement: Settlement) =>
        operation(Affiliates.withAffiliate(affiliateId)(Affiliates.settle(settlement)));
      const balance = balanceOf(affiliateId);

      yield* staff(Affiliates.reverse(commissionId));
      assert.deepStrictEqual(yield* balance, [0, 0, 0]);
      yield* staff(Affiliates.approve(commissionId));
      assert.deepStrictEqual(yield* balance, [100, 0, 0]);

      World.isWith(yield* Effect.flip(settle(bank(101))), { rule: "payout_exceeds_commission" });
      yield* settle(bank(40));
      assert.strictEqual(yield* World.creditOf(seller), 0);
      yield* settle({ _tag: "Credit" });
      assert.strictEqual(yield* World.creditOf(seller), 60);
      const { entries } = yield* inquiry(Affiliates.staffPayoutList(affiliateId, {}));
      assert.deepStrictEqual(Array.map(entries, Struct.get("reference")), [null, "Transfer 1"]);

      // What was paid out is owed if it was not earned after all.
      yield* staff(Affiliates.reverse(commissionId));
      assert.deepStrictEqual(yield* balance, [-100, 0, 100]);
      World.isWith(yield* Effect.flip(settle({ _tag: "Credit" })), { rule: "payout_below_minimum" });
    }),
  );

  test.effect("are found by staff, who agree with each on the commission", () =>
    Effect.gen(function* () {
      const { affiliateId, code } = yield* earned;
      yield* agree(affiliateId, { commission: { _tag: "Fixed", amount: Amount.Amount.make(500) }, recurring: true });
      World.isWith(yield* inquiry(Affiliates.staffView(affiliateId)), {
        commission: { _tag: "Fixed", amount: 500 },
        recurring: true,
      });
      assert.deepStrictEqual(yield* Effect.all(Array.map([code, "ada", "charles", ""], count)), [1, 1, 0, 1]);
    }),
  );

  test.effect("have each visitor counted once a day", () =>
    Effect.gen(function* () {
      const { affiliateId, code } = yield* earned;
      const visit = (ip: string, whose = code) =>
        Effect.provideService(Affiliates.visit(whose), Actor, { _tag: "Guest", ip });
      yield* visit("192.0.2.1");
      yield* visit("192.0.2.1");
      yield* visit("192.0.2.2");
      // Whoever has followed the link of another one counts for this one all the same.
      const other = yield* World.addCustomer();
      yield* World.onAccount(other.id, Affiliates.join({ code: "other" }));
      /** What the other affiliate sees of the last months. */
      const visits = Effect.gen(function* () {
        const { lately } = yield* Effect.fromNullishOr(yield* inquiry(ofAccount(other.id)(OwnAffiliate.view)));
        return Array.map(lately.visitors, ({ count: visitors, month }) => [month, visitors]);
      });
      yield* visit("192.0.2.1", "other");
      assert.deepStrictEqual(Array.takeRight(yield* visits, 2), [
        ["2024-12-01", 0],
        ["2025-01-01", 1],
      ]);
      yield* World.setDay("2025-02-03");
      yield* visit("192.0.2.1", "other");
      assert.deepStrictEqual(Array.takeRight(yield* visits, 3), [
        ["2024-12-01", 0],
        ["2025-01-01", 1],
        ["2025-02-01", 1],
      ]);
      // Nobody counts while there is no programme.
      yield* World.setRules({ affiliates: false });
      yield* visit("192.0.2.4");
      yield* World.setRules({ affiliates: true });
      assert.isTrue(Schema.is(NotFound)(yield* Effect.flip(visit("192.0.2.3", "nobody"))));
      World.isWith(yield* inquiry(Affiliates.staffView(affiliateId)), { visitors: 2 });
    }),
  );

  test.effect("choose the code of their link, which nobody else has", () =>
    Effect.gen(function* () {
      yield* World.setRules({ affiliates: true });
      const [one, other] = [yield* World.addCustomer(), yield* World.addCustomer("Charles Babbage")];
      assert.strictEqual(yield* joins(one.id, "ada"), "done");
      assert.strictEqual(yield* joins(other.id, "ada"), "affiliates_code_taken");
      assert.strictEqual(yield* renames(other.id, "charles"), "NotFound");
      assert.strictEqual(yield* joins(other.id, "charles"), "done");
      assert.strictEqual(yield* renames(one.id, "charles"), "affiliates_code_taken");
      assert.strictEqual(yield* renames(one.id, "countess"), "done");
      assert.deepStrictEqual(yield* Effect.all([follows("ada"), follows("countess")]), ["NotFound", "done"]);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("A commission", (test) => {
  test.effect("is gone with its payment, and is waited for anew when the customer pays after all", () =>
    Effect.gen(function* () {
      const { affiliateId, commissionId, invoice, seller } = yield* earned;
      const balance = balanceOf(affiliateId);
      assert.deepStrictEqual(yield* balance, [0, 100, 0]);
      yield* World.setDay("2025-02-20");
      assert.deepStrictEqual(yield* balance, [100, 0, 0]);
      yield* World.onAccount(seller, Affiliates.payOut());
      yield* strike(invoice.id);
      assert.deepStrictEqual(yield* balance, [-100, 0, 100]);
      const approve = operation(Affiliates.withEarnerOf(commissionId)(Affiliates.approve(commissionId)));
      assert.strictEqual(yield* answerOf(approve), "commission_worthless");
      World.isWith((yield* inquiry(Affiliates.staffCommissionList(affiliateId, {}))).entries[0], {
        maturesOn: null,
        reversed: false,
      });
      yield* World.pay(invoice, "again");
      assert.deepStrictEqual(yield* balance, [-100, 100, 100]);
      yield* World.setDay("2025-04-20");
      assert.deepStrictEqual(yield* balance, [0, 0, 100]);
    }),
  );

  test.effect("shrinks with what the customer gets back, to the last cent, unless it is fixed", () =>
    Effect.gen(function* () {
      const { affiliateId, invoice } = yield* broughtFor(999);
      const balance = balanceOf(affiliateId);
      assert.deepStrictEqual(yield* balance, [0, 100, 0]);
      yield* refund(invoice.id, 333);
      assert.deepStrictEqual(yield* balance, [0, 67, 0]);
      yield* refund(invoice.id, 665);
      assert.deepStrictEqual(yield* balance, [0, 0, 0]);
      yield* refund(invoice.id, 1);
      assert.deepStrictEqual(yield* balance, [0, 0, 0]);
    }),
  );

  test.effect("that is fixed stays whole until nothing is left of the price", () =>
    Effect.gen(function* () {
      const { affiliateId, buyer, code } = yield* earned;
      yield* agree(affiliateId, { commission: { _tag: "Fixed", amount: Amount.Amount.make(500) }, recurring: false });
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice } = yield* World.order(buyer, { products: [World.cartProduct(plan)] }, code);
      yield* World.pay(invoice, "second");
      const balance = balanceOf(affiliateId);
      assert.deepStrictEqual(yield* balance, [0, 600, 0]);
      yield* refund(invoice.id, 999);
      assert.deepStrictEqual(yield* balance, [0, 600, 0]);
      yield* refund(invoice.id, 1);
      assert.deepStrictEqual(yield* balance, [0, 100, 0]);
    }),
  );

  test.effect("is a share of the price without the taxes in it", () =>
    Effect.gen(function* () {
      yield* operation(
        Writer.use((writer) =>
          writer.insert(tables.taxRules).values({ name: { en: "VAT" }, level: 1, rate: Rate.Rate.make(20_000) }),
        ),
      );
      const { affiliateId, invoice } = yield* broughtFor(1200, { taxes: true, taxInclusive: true });
      World.isWith(yield* World.invoiceNow(invoice.id), { total: 1200, subtotal: 1000 });
      assert.deepStrictEqual(yield* balanceOf(affiliateId), [0, 100, 0]);
      yield* refund(invoice.id, 300);
      assert.deepStrictEqual(yield* balanceOf(affiliateId), [0, 75, 0]);
    }),
  );

  test.effect("is earned with the next payment if the first one was none", () =>
    Effect.gen(function* () {
      const { affiliateId, buyer, invoice } = yield* earned;
      yield* World.work;
      yield* World.liveThrough("2025-02-05");
      const renewal = yield* known(Effect.map(World.unpaid(buyer), ([first]) => first));
      yield* strike(invoice.id);
      yield* World.pay(renewal, "renewal");
      assert.deepStrictEqual(yield* balanceOf(affiliateId), [0, 100, 0]);
      yield* World.pay(invoice, "again");
      assert.deepStrictEqual(yield* balanceOf(affiliateId), [0, 100, 0]);
    }),
  );

  test.effect("goes on with an invoice that takes the place of its own", () =>
    Effect.gen(function* () {
      const { affiliateId, invoice } = yield* earned;
      yield* World.setDay("2025-02-20");
      const { items } = yield* World.invoiceNow(invoice.id);
      yield* operation(
        Billing.withOwnerOf(invoice.id)(
          Rewriting.replace(invoice.id, {
            due: World.begin,
            lines: Array.map(items, ({ description, id, taxable }) => ({
              id,
              description,
              taxable,
              amount: Amount.NotZero.make(500),
            })),
            notes: "",
            reason: "",
          }),
        ),
      );
      assert.deepStrictEqual(yield* balanceOf(affiliateId), [50, 0, 0]);
    }),
  );

  test.effect("is paid out or taken back first, and the balance is right either way", () =>
    Effect.gen(function* () {
      const { affiliateId, invoice, seller } = yield* earned;
      yield* World.setDay("2025-02-20");
      yield* Effect.all([Effect.exit(World.onAccount(seller, Affiliates.payOut())), strike(invoice.id)], {
        concurrency: "unbounded",
      });
      const [payable = 0, maturing, paidOut = 0] = yield* balanceOf(affiliateId);
      assert.deepStrictEqual([payable + paidOut, maturing], [0, 0]);
      assert.strictEqual(yield* World.creditOf(seller), paidOut);
    }),
  );
});
