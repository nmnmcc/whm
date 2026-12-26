import { assert, layer } from "@effect/vitest";
import { Array, Effect, Stream, Struct } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import type { CustomerId, QuoteId } from "#domain/Ids";
import type { OwnQuoteFilter, QuoteInput } from "#domain/Quotes";
import * as Rate from "#domain/Rate";
import * as Attachments from "#server/Attachments";
import { inquiry, ofAccount, operation } from "#server/Operation";
import * as QuoteMessages from "#server/QuoteMessages";
import * as Quotes from "#server/Quotes";
import * as Rewriting from "#server/Rewriting";
import * as Staff from "#server/Staff";
import * as Workbench from "#server/Workbench";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const line = { details: "", quantity: 1, discount: Rate.zero, taxable: true };

const input = (customerId: CustomerId, values: Partial<QuoteInput> = {}): QuoteInput => ({
  recipient: { _tag: "Customer", id: customerId },
  subject: "A new shop",
  validUntil: CalendarDate.make("2025-02-14"),
  introduction: "",
  deposit: null,
  steps: [],
  notes: "",
  staffNotes: "",
  lines: [
    { ...line, description: "Design", unitPrice: World.dollars(3000).amount },
    { ...line, description: "Training", unitPrice: World.dollars(100).amount },
  ],
  ...values,
});

const delivered = (customerId: CustomerId, values?: Partial<QuoteInput>) =>
  operation(
    Effect.gen(function* () {
      const id = yield* Quotes.create(input(customerId, values));
      yield* Quotes.send(id);
      return id;
    }),
  );

const post = (customerId: CustomerId, id: QuoteId, message: string) =>
  World.onAccount(customerId, QuoteMessages.post(id, { message }));
const askAgain = (customerId: CustomerId, id: QuoteId) => World.onAccount(customerId, QuoteMessages.askAgain(id));
const answer = (id: QuoteId, message: string) => operation(QuoteMessages.answer(id, { message }));
const view = (customerId: CustomerId, id: QuoteId) => inquiry(ofAccount(customerId)(Quotes.view(id)));

const change = { version: 1, line: 1, quantity: 3, on: CalendarDate.make("2025-02-01"), message: "For all of us" };

layer(World.layer, { buildPerTest: true })("What is written about a quote", (test) => {
  test.effect("waits for staff until one of them answers", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const roleId = yield* operation(Staff.addRole({ name: "Billing", permissions: ["billing"], leavesOut: [] }));
      const clerk = yield* Desk.addAdmin("Clara", [], { roleId });
      const listed = inquiry(Workbench.list({ kind: "Quote" }));
      const waiting = listed.pipe(Desk.asAdmin(ada));
      const { id: customerId } = yield* World.addCustomer("Mary Shelley");
      const id = yield* delivered(customerId);
      assert.deepStrictEqual((yield* waiting).entries, []);

      yield* post(customerId, id, "Is hosting part of it?");
      yield* post(customerId, id, "And mail?");
      const { entries } = yield* waiting;
      assert.deepStrictEqual(Array.map(entries, Struct.get("what")), [{ _tag: "Quote", wish: null }]);
      assert.deepStrictEqual((yield* listed.pipe(Desk.asAdmin(clerk))).entries, entries);
      World.isWith(yield* view(customerId, id), { isAsked: true, stage: "delivered" });

      yield* answer(id, "Both are.").pipe(Desk.asAdmin(ada));
      yield* World.work;
      assert.deepStrictEqual((yield* waiting).entries, []);
      const { isAsked, messages } = yield* view(customerId, id);
      assert.isFalse(isAsked);
      assert.deepStrictEqual(Array.map(messages, Struct.pick(["isStaff", "message", "name"])), [
        { isStaff: false, message: "Is hosting part of it?", name: "Mary Shelley" },
        { isStaff: false, message: "And mail?", name: "Mary Shelley" },
        { isStaff: true, message: "Both are.", name: "Ada" },
      ]);
      assert.strictEqual(yield* World.mailsOf("StaffQuoteMessage"), 2);
      assert.strictEqual(yield* World.mailsOf("QuoteMessage"), 1);
    }),
  );

  test.effect("can be a change of a line as it was read, with files that nobody else gets", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const { id: other } = yield* World.addCustomer("Charles Babbage");
      const id = yield* delivered(customerId);
      const ask = (wanted: Partial<typeof change>) =>
        Attachments.withFiles(
          [{ name: "plan.txt", content: Stream.make(new TextEncoder().encode("Six of us")) }],
          (files) => World.onAccount(customerId, QuoteMessages.askForChange(id, { ...change, ...wanted }, files)),
          "attachments",
        );
      yield* ask({});
      const { messages, stage, version } = yield* view(customerId, id);
      World.isWith({ stage, version }, { stage: "delivered", version: 1 });
      const [asked] = messages;
      assert.deepStrictEqual(asked?.wish, {
        _tag: "Change",
        description: "Training",
        quantity: 3,
        on: CalendarDate.make("2025-02-01"),
      });
      const file = asked?.files[0] ?? assert.fail("The file is gone.");
      assert.strictEqual(file.name, "plan.txt");
      const own = yield* inquiry(ofAccount(customerId)(QuoteMessages.ownFile(id, file.id)));
      assert.strictEqual(own.name, "plan.txt");
      assert.strictEqual(
        yield* Desk.answerOf(inquiry(ofAccount(other)(QuoteMessages.ownFile(id, file.id)))),
        "NotFound",
      );

      assert.strictEqual(yield* Desk.answerOf(ask({ line: 2 })), "NotFound");
      assert.strictEqual(yield* Desk.answerOf(ask({ version: 2 })), "quote_changed");
      yield* World.onAccount(customerId, Quotes.accept(id, { version: 1, purchaseOrder: "" }, Effect.void));
      assert.strictEqual(yield* Desk.answerOf(ask({})), "quote_not_open");
    }),
  );

  test.effect("can be the wish for the same offer once more, as soon as it has ended and only once", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const id = yield* delivered(customerId);
      assert.strictEqual(yield* Desk.answerOf(askAgain(customerId, id)), "quote_open");
      yield* World.setDay("2025-02-15");
      yield* askAgain(customerId, id);
      assert.strictEqual(yield* Desk.answerOf(askAgain(customerId, id)), "quote_asked");

      yield* operation(Quotes.edit(id, input(customerId, { validUntil: CalendarDate.make("2025-03-15") })));
      yield* operation(Quotes.send(id));
      World.isWith(yield* view(customerId, id), { isAsked: false, isExpired: false, sentOn: "2025-02-15" });
      yield* World.onAccount(customerId, Quotes.accept(id, { version: 2, purchaseOrder: "" }, Effect.void));
      assert.strictEqual(yield* Desk.answerOf(askAgain(customerId, id)), "quote_accepted");
    }),
  );

  test.effect("is between staff and the customer who has received the quote", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const { id: other } = yield* World.addCustomer("Charles Babbage");
      const draft = yield* operation(Quotes.create(input(customerId)));
      assert.strictEqual(yield* Desk.answerOf(post(customerId, draft, "Hello?")), "NotFound");
      assert.strictEqual(yield* Desk.answerOf(answer(draft, "Soon.")), "quote_not_sent");
      yield* operation(Quotes.send(draft));
      assert.strictEqual(yield* Desk.answerOf(post(other, draft, "Hello?")), "NotFound");
    }),
  );
});

layer(World.layer, { buildPerTest: true })("The quotes of a customer", (test) => {
  test.effect("are found by what became of them, and by the year in which they were sent", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const found = (filter: OwnQuoteFilter) =>
        Effect.map(inquiry(ofAccount(customerId)(Quotes.list(filter))), ({ entries }) =>
          Array.map(entries, Struct.get("subject")),
        );
      yield* delivered(customerId, { subject: "Early", validUntil: CalendarDate.make("2025-01-31") });
      yield* World.setDay("2026-01-10");
      const late = { validUntil: CalendarDate.make("2026-02-14") };
      yield* delivered(customerId, { ...late, subject: "Open" });
      const unwanted = yield* delivered(customerId, { ...late, subject: "Unwanted" });
      yield* World.onAccount(customerId, Quotes.decline(unwanted));

      assert.deepStrictEqual(yield* found({}), ["Unwanted", "Open", "Early"]);
      assert.deepStrictEqual(yield* found({ state: "open" }), ["Open"]);
      assert.deepStrictEqual(yield* found({ state: "expired" }), ["Early"]);
      assert.deepStrictEqual(yield* found({ state: "lost" }), ["Unwanted"]);
      assert.deepStrictEqual(yield* found({ year: "2025" }), ["Early"]);
      assert.deepStrictEqual(yield* inquiry(ofAccount(customerId)(Quotes.summary)), { years: ["2026", "2025"] });
    }),
  );

  test.effect("have invoices that name the order of the customer, also once they are one", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const id = yield* delivered(customerId, { deposit: { share: Rate.Rate.make(40_000), restAfter: 30 } });
      yield* World.onAccount(customerId, Quotes.accept(id, { version: 1, purchaseOrder: "KA-31" }, Effect.void));
      const { invoices } = yield* view(customerId, id);
      const orders = yield* Effect.forEach(invoices, ({ id: invoice }) => World.invoiceNow(invoice));
      assert.deepStrictEqual(Array.map(orders, Struct.get("purchaseOrder")), ["KA-31", "KA-31"]);

      const merged = yield* World.onAccount(
        customerId,
        Rewriting.merge({ invoices: Array.map(invoices, Struct.get("id")) }),
      );
      World.isWith(yield* World.invoiceNow(merged), { purchaseOrder: "KA-31" });
    }),
  );
});
