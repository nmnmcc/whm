import { assert, layer } from "@effect/vitest";
import { Array, Effect, Exit, Ref, Result, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { CustomerId, QuoteId } from "#domain/Ids";
import type { Prospect, QuoteInput, QuoteLine } from "#domain/Quotes";
import * as Rate from "#domain/Rate";
import { CountryCode, CurrencyCode, Email } from "#domain/Text";
import * as Currencies from "#server/Currencies";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import * as Quotes from "#server/Quotes";
import * as Rewriting from "#server/Rewriting";

import { wholeCountry } from "../support/places.ts";
import * as World from "../support/world.ts";

const line = (description: string, unitPrice: number, values: Partial<QuoteLine> = {}): QuoteLine => ({
  description,
  details: "",
  quantity: 1,
  unitPrice: Amount.Amount.make(unitPrice),
  discount: Rate.zero,
  taxable: true,
  ...values,
});

const input = (recipient: QuoteInput["recipient"], values: Partial<QuoteInput> = {}): QuoteInput => ({
  recipient,
  subject: "A new shop",
  validUntil: CalendarDate.make("2025-02-14"),
  introduction: "",
  deposit: null,
  steps: [],
  notes: "",
  staffNotes: "",
  lines: [
    line("Design", 1000, { quantity: 3, discount: Rate.Rate.make(10_000) }),
    line("Launch", 500, { taxable: false }),
  ],
  ...values,
});

const toCustomer = (id: CustomerId) => ({ _tag: "Customer", id }) as const;

const prospect: Prospect = {
  name: "Grace Hopper",
  company: "",
  email: Email.make("grace@example.org"),
  address: {
    country: CountryCode.make("DE"),
    area: "",
    locality: "Berlin",
    district: "",
    postcode: "10115",
    sortingCode: "",
    lines: ["Invalidenstr. 1"],
  },
  taxId: "",
  language: "de",
};

const refusal = <A, E extends object, R>(effect: Effect.Effect<A, E, R>, rule: string) =>
  Effect.map(Effect.flip(effect), (error) => World.isWith(error, { _tag: "Refused", rule }));

const missing = <A, E extends object, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.map(Effect.flip(effect), (error) => World.isWith(error, { _tag: "NotFound" }));

/** Accepts a quote as it was at first, or in a later version. */
const accept = (customerId: CustomerId, id: QuoteId, version = 1) =>
  World.onAccount(customerId, Quotes.accept(id, { version, purchaseOrder: "" }, Effect.void));
const view = (customerId: CustomerId, id: QuoteId) => inquiry(ofAccount(customerId)(Quotes.view(id)));
const staffView = (id: QuoteId) => inquiry(Quotes.staffView(id));

/** A quote that its customer has received. */
const delivered = (customerId: CustomerId, values?: Partial<QuoteInput>) =>
  operation(
    Effect.gen(function* () {
      const id = yield* Quotes.create(input(toCustomer(customerId), values));
      yield* Quotes.send(id);
      return id;
    }),
  );

/** Adds 19 % to what is sold to Germany. */
const taxed = Effect.gen(function* () {
  yield* World.setRules({ taxes: true });
  yield* operation(
    Writer.use((writer) =>
      writer.insert(tables.taxRules).values({
        level: 1,
        country: wholeCountry("DE"),
        name: { en: "VAT", de: "USt." },
        rate: Rate.Rate.make(19_000),
      }),
    ),
  );
});

layer(World.layer, { buildPerTest: true })("Quotes", (test) => {
  test.effect("are accepted as they were read, and not as they were changed meanwhile", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const id = yield* operation(Quotes.create(input(toCustomer(customerId), { lines: [line("Design", 1000)] })));
      yield* operation(Quotes.send(id));
      const { total, version } = yield* view(customerId, id);
      yield* operation(Quotes.edit(id, input(toCustomer(customerId), { lines: [line("Design", 2000)] })));
      yield* refusal(
        World.onAccount(customerId, Quotes.accept(id, { version, purchaseOrder: "" }, Effect.void)),
        "quote_changed",
      );
      yield* refusal(operation(Quotes.acceptFor(id, { notify: true, version, purchaseOrder: "" })), "quote_changed");

      const now = yield* view(customerId, id);
      assert.strictEqual(now.total, total * 2);
      const invoiceId = yield* World.onAccount(
        customerId,
        Quotes.accept(id, { version: now.version, purchaseOrder: "" }, Effect.void),
      );
      World.isWith(yield* World.invoiceNow(invoiceId), { total: now.total });
    }),
  );

  test.effect("are drafts until they are sent, and become an invoice once they are accepted", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const id = yield* operation(Quotes.create(input(toCustomer(customerId))));
      yield* missing(view(customerId, id));
      yield* missing(accept(customerId, id));
      assert.deepStrictEqual((yield* inquiry(ofAccount(customerId)(Quotes.list({})))).entries, []);

      yield* operation(Quotes.send(id));
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("QuoteDelivered"), 1);
      const seen = yield* view(customerId, id);
      World.isWith(seen, { stage: "delivered", total: 3200, invoices: [] });
      assert.deepStrictEqual(Array.map(seen.lines, Struct.get("amount")), [2700, 500]);

      const invoiceId = yield* accept(customerId, id);
      const invoice = yield* World.invoiceNow(invoiceId);
      World.isWith(invoice, { status: "unpaid", total: 3200, dueOn: World.begin });
      assert.deepStrictEqual(Array.map(invoice.items, Struct.get("description")), ["3 × Design", "Launch"]);

      yield* refusal(accept(customerId, id), "quote_not_open");
      yield* refusal(World.onAccount(customerId, Quotes.decline(id)), "quote_not_open");
      yield* refusal(operation(Quotes.edit(id, input(toCustomer(customerId)))), "quote_accepted");
      yield* refusal(operation(Quotes.send(id)), "quote_accepted");
      yield* refusal(operation(Quotes.remove(id)), "quote_accepted");
      World.isWith(yield* view(customerId, id), { stage: "accepted", total: 3200 });
    }),
  );

  test.effect("cost what they said, also once another currency is the default", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const id = yield* delivered(customerId);
      yield* operation(Currencies.makeStandard(CurrencyCode.make("JPY")));
      World.isWith(yield* view(customerId, id), { total: 3200, currency: { code: World.usd, decimals: 2 } });
      World.isWith(yield* World.invoiceNow(yield* accept(customerId, id)), { total: 3200 });
    }),
  );

  test.effect("can be accepted on their last day and not after it", () =>
    Effect.gen(function* () {
      yield* World.setRules({ timeZone: "Asia/Tokyo" });
      const { id: customerId } = yield* World.addCustomer();
      const last = yield* delivered(customerId, { validUntil: CalendarDate.make("2025-02-01") });
      const late = yield* delivered(customerId, { validUntil: CalendarDate.make("2025-01-31") });
      // It is still noon of 1 February in London, and 21:00 in Tokyo.
      yield* World.setDay("2025-02-01");
      World.isWith(yield* view(customerId, late), { isExpired: true });
      yield* refusal(accept(customerId, late), "quote_expired");
      yield* refusal(operation(Quotes.send(late)), "quote_expired");
      yield* accept(customerId, last);
      // Staff may still agree.
      yield* operation(Quotes.acceptFor(late, { notify: true, version: 1, purchaseOrder: "" }));
      World.isWith(yield* view(customerId, late), { stage: "accepted" });
    }),
  );

  test.effect("become one invoice if they are accepted twice at the same time", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const id = yield* delivered(customerId);
      const exits = yield* Effect.all(
        [
          Effect.exit(accept(customerId, id)),
          Effect.exit(operation(Quotes.acceptFor(id, { notify: true, version: 1, purchaseOrder: "" }))),
        ],
        { concurrency: "unbounded" },
      );
      assert.strictEqual(Array.filter(exits, Exit.isSuccess).length, 1);
      assert.strictEqual((yield* World.unpaid(customerId)).length, 1);
    }),
  );

  test.effect("of one customer are nobody else's business", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const { id: other } = yield* World.addCustomer("Charles Babbage");
      const id = yield* delivered(customerId);
      yield* missing(view(other, id));
      yield* missing(accept(other, id));
      yield* missing(World.onAccount(other, Quotes.decline(id)));
      assert.deepStrictEqual((yield* inquiry(ofAccount(other)(Quotes.list({})))).entries, []);
    }),
  );

  test.effect("tell the staff what a customer has answered, but not what they have noted themselves", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const [wanted, unwanted, noted, gone] = yield* Effect.all([
        delivered(customerId),
        delivered(customerId),
        delivered(customerId),
        delivered(customerId),
      ]);
      yield* accept(customerId, wanted);
      yield* World.onAccount(customerId, Quotes.decline(unwanted));
      yield* operation(Quotes.acceptFor(noted, { notify: true, version: 1, purchaseOrder: "" }));
      yield* operation(Quotes.setBack(gone, { stage: "lost" }));
      yield* World.work;
      const { mails } = yield* World.Outside;
      assert.deepStrictEqual(
        Array.filterMap(yield* Ref.get(mails), (mail) =>
          mail._tag === "StaffQuoteAnswered" ? Result.succeed([mail.quoteId, mail.stage]) : Result.failVoid,
        ),
        [
          [wanted, "accepted"],
          [unwanted, "lost"],
        ],
      );
    }),
  );

  test.effect("remind of themselves once before they end, and again if they end later", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const id = yield* delivered(customerId);
      yield* operation(
        Effect.flatMap(Quotes.create(input({ _tag: "Prospect", prospect, currency: World.usd })), Quotes.send),
      );
      const declined = yield* delivered(customerId);
      yield* World.onAccount(customerId, Quotes.decline(declined));
      // Whoever gets it with three days left has just read when it ends.
      yield* World.liveThrough("2025-02-10");
      assert.strictEqual(yield* World.mailsOf("QuoteEnding"), 0);
      yield* World.liveThrough("2025-02-11");
      assert.strictEqual(yield* World.mailsOf("QuoteEnding"), 2);
      yield* delivered(customerId);
      yield* World.liveThrough("2025-02-13");
      assert.strictEqual(yield* World.mailsOf("QuoteEnding"), 2);

      const later = { validUntil: CalendarDate.make("2025-02-20") };
      yield* operation(Quotes.edit(id, input(toCustomer(customerId), later)));
      yield* World.liveThrough("2025-02-16");
      assert.strictEqual(yield* World.mailsOf("QuoteEnding"), 2);
      yield* World.liveThrough("2025-02-18");
      assert.strictEqual(yield* World.mailsOf("QuoteEnding"), 3);
    }),
  );

  test.effect("that were declined can be changed and offered again", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const id = yield* delivered(customerId);
      yield* World.onAccount(customerId, Quotes.decline(id));
      yield* refusal(accept(customerId, id), "quote_not_open");
      yield* operation(Quotes.edit(id, input(toCustomer(customerId), { lines: [line("Design", 2000)] })));
      World.isWith(yield* view(customerId, id), { stage: "lost", total: 2000 });
      yield* operation(Quotes.send(id));
      yield* accept(customerId, id, 2);
      World.isWith((yield* World.unpaid(customerId))[0], { total: 2000 });
    }),
  );

  test.effect("go to people without an account, with the taxes of their country and in their language", () =>
    Effect.gen(function* () {
      yield* taxed;
      const id = yield* operation(Quotes.create(input({ _tag: "Prospect", prospect, currency: World.usd })));
      const seen = yield* staffView(id);
      World.isWith(seen, { subtotal: 3200, total: 3713, recipient: { _tag: "Prospect", prospect } });
      assert.strictEqual(seen.taxes.length, 1);
      World.isWith(seen.taxes[0], { name: "USt.", rate: 19_000, base: 2700, amount: 513 });

      yield* operation(Quotes.send(id));
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("QuoteDelivered"), 1);
      yield* refusal(
        operation(Quotes.acceptFor(id, { notify: true, version: 1, purchaseOrder: "" })),
        "quote_without_account",
      );

      const { address, language, name } = prospect;
      const { id: customerId } = yield* World.addCustomer(name, { address, language });
      yield* operation(Quotes.edit(id, input(toCustomer(customerId))));
      const invoice = yield* World.invoiceNow(yield* accept(customerId, id, 2));
      World.isWith(invoice, { total: 3713, tax1: 513 });
    }),
  );

  test.effect("ask for a deposit, so that they become two invoices which are together what they cost", () =>
    Effect.gen(function* () {
      yield* taxed;
      const { id: customerId } = yield* World.addCustomer("Grace", { address: prospect.address });
      const deposit = { share: Rate.Rate.make(33_333), restAfter: 14 };
      const lines = [
        line("Design", 333, { quantity: 3, details: "Three drafts" }),
        line("Launch", 501, { taxable: false }),
      ];
      const id = yield* delivered(customerId, { deposit, lines });
      // 999 and 501 are divided into 333 and 167, and 666 and 334. The customer lives in Germany.
      const seen = yield* view(customerId, id);
      assert.deepStrictEqual(seen.deposit, {
        ...deposit,
        now: Amount.Amount.make(563),
        rest: Amount.Amount.make(1127),
      });

      const first = yield* World.invoiceNow(yield* accept(customerId, id));
      World.isWith(first, { dueOn: World.begin, subtotal: 500, tax1: 63, total: 563 });
      const after = yield* view(customerId, id);
      assert.deepStrictEqual(after.deposit, seen.deposit);
      const [, second] = after.invoices;
      const rest = yield* World.invoiceNow(yield* known(Effect.succeed(second?.id)));
      World.isWith(rest, { dueOn: "2025-01-29", subtotal: 1000, tax1: 127, total: 1127 });
      assert.deepStrictEqual(Array.map(first.items, Struct.get("description")), [
        "Deposit (33,333\u00A0%): 3 × Design",
        "Deposit (33,333\u00A0%): Launch",
      ]);
      assert.deepStrictEqual(Array.map(rest.items, Struct.get("description")), [
        "Rest (66,667\u00A0%): 3 × Design",
        "Rest (66,667\u00A0%): Launch",
      ]);

      // One invoice can take the place of both.
      const merged = yield* World.onAccount(customerId, Rewriting.merge({ invoices: [first.id, rest.id] }));
      assert.deepStrictEqual(Array.map((yield* view(customerId, id)).invoices, Struct.get("id")), [merged]);
    }),
  );

  test.effect("that wait, were not wanted or were withdrawn can only be accepted once they are sent again", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const id = yield* operation(Quotes.create(input(toCustomer(customerId))));
      yield* refusal(operation(Quotes.setBack(id, { stage: "withdrawn" })), "quote_not_sent");
      yield* operation(Quotes.send(id));
      yield* Effect.forEach(
        ["on_hold", "lost", "withdrawn"] as const,
        Effect.fnUntraced(function* (stage) {
          yield* operation(Quotes.setBack(id, { stage }));
          World.isWith(yield* view(customerId, id), { stage });
          yield* refusal(accept(customerId, id), "quote_not_open");
          yield* refusal(World.onAccount(customerId, Quotes.decline(id)), "quote_not_open");
        }),
      );
      yield* operation(Quotes.send(id));
      yield* accept(customerId, id);
      yield* refusal(operation(Quotes.setBack(id, { stage: "lost" })), "quote_accepted");
    }),
  );

  test.effect("are accepted by staff without a mail if they want it so, and keep what only staff know", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const id = yield* delivered(customerId, { staffNotes: "She asked for a discount", introduction: "Dear Ada" });
      assert.notProperty(yield* view(customerId, id), "staffNotes");
      World.isWith(yield* staffView(id), { staffNotes: "She asked for a discount", introduction: "Dear Ada" });
      yield* operation(Quotes.acceptFor(id, { notify: false, version: 1, purchaseOrder: "" }));
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("InvoiceCreated"), 0);
      assert.strictEqual(yield* World.mailsOf("QuoteAccepted"), 0);
      World.isWith(yield* view(customerId, id), { stage: "accepted" });
    }),
  );

  test.effect("that were accepted keep the taxes of their invoice", () =>
    Effect.gen(function* () {
      yield* taxed;
      const { id: customerId } = yield* World.addCustomer("Grace", { address: prospect.address });
      const id = yield* delivered(customerId);
      yield* accept(customerId, id);
      yield* World.setRules({ taxes: false });
      World.isWith(yield* view(customerId, id), { total: 3713 });
    }),
  );

  test.effect("are copied as drafts that begin anew", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const id = yield* delivered(customerId);
      yield* accept(customerId, id);
      const copy = yield* operation(Quotes.duplicate(id));
      const [before, after] = [yield* staffView(id), yield* staffView(copy)];
      World.isWith(after, { stage: "draft", invoices: [], validUntil: "2025-02-14", subject: before.subject });
      assert.notStrictEqual(after.number, before.number);
      assert.deepStrictEqual(after.lines, before.lines);

      yield* operation(Quotes.remove(copy));
      yield* missing(staffView(copy));
      const { entries } = yield* inquiry(Quotes.staffList({ search: "shop", customerId }));
      assert.deepStrictEqual(Array.map(entries, Struct.get("id")), [id]);
      assert.deepStrictEqual((yield* inquiry(Quotes.staffList({ stage: "draft" }))).entries, []);
    }),
  );
});
