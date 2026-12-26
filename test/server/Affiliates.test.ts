import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, Schema, Stream, Struct } from "effect";

import type { AffiliateStanding, AffiliateTerms, CommissionWay } from "#domain/Affiliates";
import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import { NotFound } from "#domain/Errors";
import type { AffiliateId, CustomerId, InvoiceId, ProductId } from "#domain/Ids";
import { OwnAmount } from "#domain/OwnAmount";
import { PayoutAccount } from "#domain/Payouts";
import * as Rate from "#domain/Rate";
import { CurrencyCode } from "#domain/Text";
import { Actor } from "#server/Actor";
import * as Affiliates from "#server/Affiliates";
import * as Billing from "#server/Billing";
import * as Currencies from "#server/Currencies";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import * as OwnAffiliate from "#server/OwnAffiliate";
import * as Payments from "#server/Payments";
import * as Products from "#server/Products";
import * as Rewriting from "#server/Rewriting";
import * as Transfers from "#server/Transfers";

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

/** Another affiliate with a code, who has brought somebody that paid, and the commission is so much. */
const sells = Effect.fnUntraced(function* (code: string, commission: number, currency?: CurrencyCode) {
  yield* World.setRules({ affiliates: true, minimumPayout: 50, commissionToBank: true });
  const { id: customerId } = yield* World.addCustomer(`Seller ${code}`, currency === undefined ? {} : { currency });
  const id = yield* World.onAccount(customerId, Affiliates.join({ code }));
  const buyer = yield* World.addCustomer(`Buyer of ${code}`);
  const plan = yield* World.addProduct({ prices: { monthly: commission * 10 } });
  const { invoice } = yield* World.order(buyer.id, { products: [World.cartProduct(plan)] }, code);
  yield* World.pay(invoice, `payment of ${code}`);
  return { id, customerId };
});

const account = PayoutAccount.make({
  holder: "Ada Lovelace",
  number: "DE89370400440532013000",
  bank: "Commerzbank",
  bic: "COBADEFFXXX",
});

const ending = { holder: "Ada Lovelace", ending: "3000" };

/** The codes of those who have enough to be paid, or not. */
const codesOf = (standing: AffiliateStanding) =>
  Effect.map(inquiry(Affiliates.staffList({ standing })), ({ entries }) => Array.map(entries, Struct.get("code")));

const written = ({ content }: Effect.Success<ReturnType<typeof Transfers.sepa>>) =>
  Stream.mkString(Stream.decodeText(content));

/** The bank account that a customer has named. */
const names = (id: CustomerId, payoutAccount: PayoutAccount) =>
  operation(
    Writer.use((writer) => writer.update(tables.customers).set({ payoutAccount }).where(eq(tables.customers.id, id))),
  );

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

/** Pays an affiliate, and answers why not. */
const pay = Effect.fnUntraced(function* (
  id: AffiliateId,
  way: CommissionWay,
  amount: number,
  paidOn: CalendarDate = CalendarDate.make("2025-01-15"),
) {
  const refused = yield* Affiliates.paySeveral({
    payouts: [{ id, way, amount: Amount.Positive.make(amount) }],
    reference: "Transfer 1",
    paidOn,
  });
  return Array.map(refused, Struct.get("rule"));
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
      const balance = balanceOf(affiliateId);

      yield* staff(Affiliates.reverse(commissionId));
      assert.deepStrictEqual(yield* balance, [0, 0, 0]);
      yield* staff(Affiliates.approve(commissionId));
      assert.deepStrictEqual(yield* balance, [100, 0, 0]);

      assert.deepStrictEqual(yield* pay(affiliateId, "elsewhere", 101), ["payout_exceeds_commission"]);
      assert.isEmpty(yield* pay(affiliateId, "elsewhere", 40));
      assert.strictEqual(yield* World.creditOf(seller), 0);
      assert.isEmpty(yield* pay(affiliateId, "credit", 60));
      assert.strictEqual(yield* World.creditOf(seller), 60);
      const { entries } = yield* inquiry(Affiliates.staffPayoutList(affiliateId, {}));
      assert.deepStrictEqual(Array.map(entries, Struct.get("reference")), [null, "Transfer 1"]);

      // What was paid out is owed if it was not earned after all.
      yield* staff(Affiliates.reverse(commissionId));
      assert.deepStrictEqual(yield* balance, [-100, 0, 100]);
      assert.deepStrictEqual(yield* pay(affiliateId, "credit", 60), ["payout_exceeds_commission"]);
    }),
  );

  test.effect("are found by staff, who agree with each on the commission", () =>
    Effect.gen(function* () {
      const { affiliateId, code } = yield* earned;
      yield* agree(affiliateId, { commission: { _tag: "Fixed", amount: OwnAmount.make(500) }, recurring: true });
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
      yield* agree(affiliateId, { commission: { _tag: "Fixed", amount: OwnAmount.make(500) }, recurring: false });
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

  test.effect("stays what it was, and what follows earns as much, once another currency is the default", () =>
    Effect.gen(function* () {
      const { affiliateId, buyer, code } = yield* earned;
      yield* agree(affiliateId, { commission: { _tag: "Fixed", amount: OwnAmount.make(500) }, recurring: false });
      yield* operation(Currencies.makeStandard(CurrencyCode.make("JPY")));
      const balance = balanceOf(affiliateId);
      assert.deepStrictEqual(yield* balance, [0, 100, 0]);
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice } = yield* World.order(buyer, { products: [World.cartProduct(plan)] }, code);
      yield* World.pay(invoice, "second");
      assert.deepStrictEqual(yield* balance, [0, 600, 0]);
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

  test.effect("are paid several at once, each in their way, and whoever cannot be is left out", () =>
    Effect.gen(function* () {
      const [first, second, third] = [yield* sells("ada", 100), yield* sells("grace", 60), yield* sells("jean", 40)];
      yield* World.setDay("2025-02-20");
      assert.deepStrictEqual(yield* codesOf("reached"), ["grace", "ada"]);
      assert.deepStrictEqual(yield* codesOf("below"), ["jean"]);
      World.isWith(yield* inquiry(Affiliates.figures), {
        counts: { all: 3, reached: 2, below: 1 },
        money: [
          {
            payable: World.dollars(200),
            maturing: World.dollars(0),
            paidOut: World.dollars(0),
            brought: World.dollars(2000),
          },
        ],
      });

      const payouts = {
        payouts: [
          { id: first.id, way: "bank", amount: Amount.Positive.make(100) },
          { id: second.id, way: "credit", amount: Amount.Positive.make(60) },
        ],
        reference: "AB-1223",
        paidOn: CalendarDate.make("2025-02-19"),
      } as const;
      assert.deepStrictEqual(Array.map(yield* Affiliates.paySeveral(payouts), Struct.pick(["id", "rule"])), [
        { id: first.id, rule: "payout_without_account" },
      ]);
      yield* names(first.customerId, account);
      assert.deepStrictEqual(yield* pay(first.id, "bank", 100, CalendarDate.make("2025-02-21")), ["payment_in_future"]);
      assert.isEmpty(yield* Affiliates.paySeveral({ ...payouts, payouts: [payouts.payouts[0]] }));
      assert.isEmpty(yield* pay(third.id, "elsewhere", 40, CalendarDate.make("2025-02-20")));
      World.isWith(yield* inquiry(Affiliates.figures), {
        counts: { all: 3, reached: 0, below: 3 },
        money: [
          {
            payable: World.dollars(0),
            maturing: World.dollars(0),
            paidOut: World.dollars(200),
            brought: World.dollars(2000),
          },
        ],
      });
      World.isWith((yield* inquiry(Affiliates.staffPayoutList(first.id, {}))).entries[0], {
        reference: "AB-1223",
        paidOn: "2025-02-19",
      });
      assert.strictEqual(yield* World.creditOf(second.customerId), 60);
      // Whoever was paid in a way that only the operator knows is told by them.
      yield* World.work;
      assert.deepStrictEqual([yield* World.mailsOf("PayoutSent"), yield* World.mailsOf("CommissionPaid")], [1, 1]);
    }),
  );

  test.effect("are sent transfers with a file for the bank, if it is euros from one IBAN to others", () =>
    Effect.gen(function* () {
      const euro = CurrencyCode.make("EUR");
      yield* operation(Currencies.add({ code: euro, decimals: 2, rate: 1 }));
      const { customerId, id } = yield* sells("ada", 1234, euro);
      yield* names(customerId, account);
      yield* World.setDay("2025-02-20");
      const file = {
        affiliates: [id],
        amounts: [Amount.Positive.make(1234)],
        reference: "AB-1223 & more",
        paidOn: CalendarDate.make("2025-02-21"),
      } as const;
      assert.strictEqual(yield* answerOf(inquiry(Transfers.sepa(file))), "transfers_not_sepa");
      World.isWith(yield* inquiry(Affiliates.staffView(id)), { account: { ...ending, isSepa: false } });
      yield* World.setRules({
        affiliates: true,
        minimumPayout: 50,
        commissionToBank: true,
        bankAccount: "FR7630006000011234567890189",
        bankCode: "AGRIFRPP",
      });
      World.isWith(yield* inquiry(Affiliates.staffView(id)), { account: { ...ending, isSepa: true } });
      const order = yield* Effect.flatMap(inquiry(Transfers.sepa(file)), written);
      for (const part of [
        "<NbOfTxs>1</NbOfTxs><CtrlSum>12.34</CtrlSum>",
        "<ReqdExctnDt><Dt>2025-02-21</Dt></ReqdExctnDt>",
        "<DbtrAcct><Id><IBAN>FR7630006000011234567890189</IBAN></Id></DbtrAcct>",
        '<InstdAmt Ccy="EUR">12.34</InstdAmt>',
        "<BICFI>COBADEFFXXX</BICFI>",
        "<CdtrAcct><Id><IBAN>DE89370400440532013000</IBAN></Id></CdtrAcct>",
        "<Ustrd>AB-1223 &amp; more</Ustrd>",
      ]) {
        assert.include(order, part);
      }
      const reads = { language: "en", timeZone: null } as const;
      const table = yield* Effect.flatMap(inquiry(Transfers.table(file, reads)), written);
      assert.include(table, "Ada Lovelace,DE89370400440532013000,COBADEFFXXX,12.34,EUR,2025-02-21,AB-1223 & more");
      const more = { ...file, amounts: [Amount.Positive.make(1235)] };
      assert.strictEqual(yield* answerOf(inquiry(Transfers.sepa(more))), "payout_exceeds_commission");
    }),
  );

  test.effect("are shown with whom they brought, and when more can be paid out", () =>
    Effect.gen(function* () {
      const { affiliateId, buyer } = yield* earned;
      const { ahead } = yield* inquiry(Affiliates.staffView(affiliateId));
      assert.deepStrictEqual(ahead, [{ on: CalendarDate.make("2025-02-14"), amount: World.dollars(100) }]);
      const { entries } = yield* inquiry(Affiliates.brought(affiliateId, {}));
      World.isWith(entries[0], { payments: 1, commission: World.dollars(100) });
      assert.strictEqual(entries[0]?.bought?.customer.id, buyer);
      World.isWith((yield* inquiry(Affiliates.staffList({}))).entries[0], { customers: 1, account: null });
    }),
  );

  test.effect("get another code or other terms from staff in one step", () =>
    Effect.gen(function* () {
      const { affiliateId } = yield* earned;
      const change = (code: string, terms: AffiliateTerms | null) =>
        operation(Affiliates.withAffiliate(affiliateId)(Affiliates.change({ code, terms })));
      yield* change("berg", { commission: share(25_000), recurring: true });
      World.isWith(yield* inquiry(Affiliates.staffView(affiliateId)), {
        code: "berg",
        commission: share(25_000),
        recurring: true,
        isAgreed: true,
      });
      yield* sells("grace", 60);
      assert.strictEqual(yield* answerOf(change("grace", null)), "affiliates_code_taken");
      World.isWith(yield* inquiry(Affiliates.staffView(affiliateId)), { code: "berg", isAgreed: true });
      yield* change("berg", null);
      World.isWith(yield* inquiry(Affiliates.staffView(affiliateId)), { code: "berg", isAgreed: false });
    }),
  );
});
