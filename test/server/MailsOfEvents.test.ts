import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, String } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import type { CustomerId } from "#domain/Ids";
import type { QuoteInput } from "#domain/Quotes";
import * as Rate from "#domain/Rate";
import * as Affiliates from "#server/Affiliates";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Handovers from "#server/Handovers";
import * as Merging from "#server/Merging";
import { known, operation } from "#server/Operation";
import * as Quotes from "#server/Quotes";

import { addMember } from "../support/desk.ts";
import { charles } from "../support/joining.ts";
import * as Post from "../support/mail.ts";
import * as World from "../support/world.ts";

/** The letters whose subject has some words, without what clients of mail show beside it. */
const about = (words: string) =>
  Effect.map(
    Post.letters,
    Array.filter(({ subject }) => String.includes(words)(subject)),
  );

const onlyAbout = Effect.fnUntraced(function* (words: string) {
  const found = yield* about(words);
  assert.lengthOf(found, 1, words);
  return yield* known(Effect.succeed(found[0]));
});

/** The last overdue notice. */
const lastNotice = Effect.gen(function* () {
  const found = yield* about("overdue");
  return yield* known(Effect.succeed(found.at(-1)));
});

/** Has a quote accepted by its customer. */
const accepted = Effect.fnUntraced(function* (customerId: CustomerId, deposit: QuoteInput["deposit"]) {
  const line = { details: "", quantity: 1, discount: Rate.zero, taxable: true };
  const id = yield* operation(
    Quotes.create({
      recipient: { _tag: "Customer", id: customerId },
      subject: "A new shop",
      validUntil: CalendarDate.make("2025-02-14"),
      introduction: "",
      deposit,
      steps: [],
      notes: "",
      staffNotes: "",
      lines: [
        { ...line, description: "Design", unitPrice: World.dollars(3000).amount },
        { ...line, description: "Launch", unitPrice: World.dollars(1000).amount },
      ],
    }),
  );
  yield* operation(Quotes.send(id));
  yield* World.work;
  yield* Post.clear;
  yield* World.onAccount(customerId, Quotes.accept(id, { version: 1, purchaseOrder: "" }, Effect.void));
  yield* World.work;
});

/** The database has a clock of its own, which knows nothing of the day of the test. */
const datedNow = (table: typeof tables.commissions | typeof tables.payouts | typeof tables.referrals) =>
  operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      yield* writer.update(table).set({ createdAt: yield* DateTime.now });
    }),
  );

const program = { affiliates: true, minimumPayout: 50 };

/** An affiliate through whom somebody ordered on the first day, and has paid. */
const affiliate = Effect.gen(function* () {
  yield* World.setRules(program);
  const { id: seller } = yield* World.addCustomer();
  yield* World.onAccount(seller, Affiliates.join());
  const { read } = yield* Database;
  const { code } = yield* known(read.query.affiliates.findFirst());
  const buyer = yield* World.addCustomer("Charles Babbage");
  const plan = yield* World.addProduct({ prices: { onetime: 1000 }, values: { payType: "onetime" } });
  const { invoice } = yield* World.order(buyer.id, { products: [World.cartProduct(plan)] }, code);
  yield* World.pay(invoice, "payment");
  yield* datedNow(tables.referrals);
  yield* datedNow(tables.commissions);
  return seller;
});

layer(Post.layer, { buildPerTest: true })("A customer gets a mail", (test) => {
  test.effect("once, when a payment was begun that takes some days", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice } = yield* World.order(id, { products: [World.cartProduct(plan)] });
      const waiting = { _tag: "Payment", gateway: "stripe", reference: "debit-1" } as const;
      const begun = { _tag: "Pending", payableId: invoice.id, reference: "debit-1" } as const;
      yield* World.tell(begun);
      yield* World.tell(begun);
      yield* World.work;
      const { text } = yield* onlyAbout("under way");
      assert.include(text, "Still to pay: US$10.00\nExpected by: 29 Jan 2025\n");
      World.isWith(yield* World.invoiceNow(invoice.id), { hold: { ...waiting, until: "2025-01-29" } });
      assert.include(text, `/invoices/${invoice.id}`);
    }),
  );

  test.effect("that says what follows when a quote is accepted, before the invoices come", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* accepted(id, { share: Rate.Rate.make(25_000), restAfter: 14 });
      const subjects = Array.map(yield* Post.letters, ({ subject }) => subject);
      assert.lengthOf(subjects, 3);
      assert.match(subjects[0] ?? "", /^Quote \S+, US\$40\.00, accepted$/);
      const { text } = yield* onlyAbout("accepted");
      assert.include(text, "Subject: A new shop\n");
      assert.include(text, "Total: US$40.00\n");
      assert.include(text, "Deposit: US$10.00\nDue date: 15 Jan 2025\nRest: US$30.00\nRest due on: 29 Jan 2025\n");
      const { read } = yield* Database;
      const { depositInvoiceId } = yield* known(read.query.quotes.findFirst());
      assert.include(text, `/invoices/${depositInvoiceId}`);
    }),
  );

  test.effect("that speaks of one invoice when an accepted quote asks for no deposit", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* accepted(id, null);
      const { text } = yield* onlyAbout("accepted");
      assert.include(text, "Total: US$40.00\n");
      assert.notMatch(text, /deposit|rest/iu);
    }),
  );

  test.effect("about an overdue invoice that says how late it is, what it is for, and what will come", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const service = yield* World.running(id, plan);
      yield* World.setRules({ overdueNoticeDays: [1, 2, 5], suspendAfter: 4 });
      yield* World.liveThrough("2025-02-01");
      yield* World.liveThrough("2025-02-16");
      const first = yield* lastNotice;
      assert.include(first.subject, ", 1 day overdue");
      assert.include(first.text, "\nServices and domains: Plan 1 – example.com\nSuspension on: 19 Feb 2025\n");
      yield* World.liveThrough("2025-02-17");
      const second = yield* lastNotice;
      assert.include(second.subject, ", 2 days overdue");

      yield* World.liveThrough("2025-02-18");
      World.isWith(yield* World.serviceNow(service.id), { status: "active" });
      yield* World.liveThrough("2025-02-19");
      World.isWith(yield* World.serviceNow(service.id), { status: "suspended" });
      yield* World.liveThrough("2025-02-20");
      const third = yield* lastNotice;
      assert.include(third.subject, ", 5 days overdue");
      assert.notInclude(third.text, "Suspension on");
    }),
  );

  test.effect("about an overdue invoice without a day on which nothing will happen", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
      yield* World.setRules({ overdueNoticeDays: [1], suspendAfter: null });
      yield* World.liveThrough("2025-02-01");
      yield* World.liveThrough("2025-02-16");
      assert.notInclude((yield* lastNotice).text, "Suspension on");
    }),
  );

  test.effect("about an account that they are offered, unless the offer has ended before it goes out", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const { id: contactId } = yield* addMember(id, { email: charles });
      const until = CalendarDate.make("2025-01-22");
      const offer = World.onAccount(id, Handovers.offer({ contactId, role: "everything", until }));
      yield* offer;
      yield* World.work;
      yield* onlyAbout("hands over");

      yield* offer;
      const { id: other } = yield* World.addCustomer("Grace Hopper");
      yield* operation(Merging.merge(id, other));
      yield* World.work;
      yield* onlyAbout("hands over");
    }),
  );

  test.effect("once about each month in which something came through their link", () =>
    Effect.gen(function* () {
      yield* affiliate;
      yield* World.liveThrough("2025-01-31");
      assert.isEmpty(yield* about("Affiliate programme"));
      yield* World.liveThrough("2025-02-01");
      yield* World.liveThrough("2025-02-02");
      const { text } = yield* onlyAbout("Affiliate programme");
      assert.include(text, "Services ordered: 1\nCommission earned: US$1.00\nCommission paid out: US$0.00\n");
      assert.include(text, "Ready to be paid out: US$0.00\nNot confirmed yet: US$1.00\n");
      // Nothing happened in February.
      yield* World.liveThrough("2025-03-01");
      assert.lengthOf(yield* about("Affiliate programme"), 1);
    }),
  );

  test.effect("about no month any more once the account is closed", () =>
    Effect.gen(function* () {
      yield* affiliate;
      yield* operation(
        Writer.use((writer) => writer.update(tables.customers).set({ status: "closed", closing: World.closed })),
      );
      yield* World.liveThrough("2025-02-01");
      assert.isEmpty(yield* about("Affiliate programme"));
    }),
  );

  test.effect("about what was paid out in a month, and none of it while there are no affiliates", () =>
    Effect.gen(function* () {
      const seller = yield* affiliate;
      yield* World.setRules({ affiliates: false });
      yield* World.liveThrough("2025-02-01");
      assert.isEmpty(yield* about("Affiliate programme"));
      yield* World.setRules(program);
      yield* World.setDay("2025-02-20");
      yield* World.onAccount(seller, Affiliates.payOut());
      yield* datedNow(tables.payouts);
      yield* World.liveThrough("2025-03-01");
      const { text } = yield* onlyAbout("Affiliate programme");
      assert.include(text, "Services ordered: 0\nCommission earned: US$0.00\nCommission paid out: US$1.00\n");
    }),
  );
});
