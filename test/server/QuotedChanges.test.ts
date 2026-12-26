import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, Option, Struct } from "effect";
import { TestClock } from "effect/testing";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { CustomerId, ProductId, QuoteId, ServiceId } from "#domain/Ids";
import type { QuoteInput, StaffQuoteView } from "#domain/Quotes";
import * as Rate from "#domain/Rate";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { inquiry, known, operation } from "#server/Operation";
import * as Quotes from "#server/Quotes";
import * as Services from "#server/Services";
import * as Upgrades from "#server/Upgrades";

import * as World from "../support/world.ts";

/** A service whose month was paid on the 15th of January, and a plan for four times as much. */
const running = Effect.gen(function* () {
  const { id: customerId } = yield* World.addCustomer();
  const small = yield* World.addProduct({ prices: { monthly: 1000 } });
  const big = yield* World.addProduct({ prices: { monthly: 4000 }, package: "business" });
  yield* World.makeExchangeable(small, big);
  const { id } = yield* World.running(customerId, small);
  return { customerId, id, small, big };
});

const offer = (serviceId: ServiceId, productId: ProductId) =>
  operation(Quotes.offerChange({ serviceId, productId, cycle: "monthly", quantity: 1, choices: [] }));

const viewOf = (id: QuoteId) => inquiry(Quotes.staffView(id));

/** The quote as staff send it back from its form. */
const inputOf = (view: StaffQuoteView, customerId: CustomerId): QuoteInput => ({
  ...Struct.pick(view, ["introduction", "notes", "staffNotes", "steps", "subject", "validUntil"]),
  lines: Array.map(view.lines, Struct.omit(["amount"])),
  recipient: { _tag: "Customer", id: customerId },
  deposit: null,
});

const accept = (customerId: CustomerId, id: QuoteId, version = 1) =>
  World.onAccount(customerId, Quotes.accept(id, { version, purchaseOrder: "" }, Effect.void));

/** The only one that there is. */
const only = <A>(all: ReadonlyArray<A>) => {
  assert.lengthOf(all, 1);
  return known(Effect.succeed(all[0]));
};

const refusal = <A, E extends object, R>(effect: Effect.Effect<A, E, R>, rule: string, part?: string) =>
  Effect.map(Effect.flip(effect), (error) =>
    World.isWith(error, { _tag: "Refused", rule, ...(part === undefined ? {} : { part }) }),
  );

layer(World.layer, { buildPerTest: true })("A quote for a change of a service", (test) => {
  test.effect("holds the price of its day, and changes the service once it is paid", () =>
    Effect.gen(function* () {
      const { big, customerId, id, small } = yield* running;
      const { read } = yield* Database;
      const quoteId = yield* offer(id, big);
      const quote = yield* viewOf(quoteId);
      World.isWith(quote, { stage: "draft", validUntil: "2025-02-14", total: 3000 });
      assert.strictEqual(quote.service?.id, id);
      const details = "Price from then on: US$40.00, Monthly";
      World.isWith(yield* only(quote.lines), { amount: 3000, details, isChange: true });
      yield* operation(Quotes.send(quoteId));
      yield* World.work;
      World.isWith(yield* World.serviceNow(id), { productId: small });
      assert.deepStrictEqual(yield* read.select().from(tables.upgrades), [], "nothing is ordered with it");

      // Ten days later the rest of the month costs less, and the plan more. The quote says what it said.
      yield* TestClock.adjust("10 days");
      yield* operation(
        Writer.use((writer) =>
          writer
            .update(tables.prices)
            .set({ price: Amount.Amount.make(9000) })
            .where(eq(tables.prices.productId, big)),
        ),
      );
      const invoiceId = yield* accept(customerId, quoteId);
      const invoice = yield* known(read.query.invoices.findFirst({ where: { id: invoiceId }, with: { items: true } }));
      World.isWith(invoice, { total: 3000, dueOn: "2025-01-25" });
      const rest = { periodStart: "2025-01-25", periodEnd: "2025-02-15" };
      World.isWith(yield* only(invoice.items), { kind: "upgrade", amount: 3000, ...rest });
      World.isWith(yield* known(read.query.orders.findFirst({ where: { invoiceId } })), { customerId });
      World.isWith(yield* World.serviceNow(id), { productId: small });

      yield* World.pay(invoice, "T-9");
      yield* World.work;
      World.isWith(yield* World.serviceNow(id), { productId: big, recurringAmount: 4000, nextDue: "2025-02-15" });
      World.isWith(yield* viewOf(quoteId), { stage: "accepted" });
    }),
  );

  test.effect("can cost less than usual, and contain other work", () =>
    Effect.gen(function* () {
      const { big, customerId, id } = yield* running;
      const quoteId = yield* offer(id, big);
      const input = inputOf(yield* viewOf(quoteId), customerId);
      const [change] = input.lines;
      assert(change !== undefined);
      const work = { ...change, description: "Moving the website", isChange: false };
      const lines = [work, { ...change, discount: Rate.Rate.make(50_000) }];
      yield* operation(Quotes.edit(quoteId, { ...input, lines }));
      yield* operation(Quotes.send(quoteId));
      const invoiceId = yield* accept(customerId, quoteId, 2);
      const { read } = yield* Database;
      const items = yield* read.query.invoiceItems.findMany({ where: { invoiceId }, orderBy: { id: "asc" } });
      assert.lengthOf(items, 2);
      World.isWith(items[0] ?? {}, { amount: 3000, kind: "manual" });
      World.isWith(items[1] ?? {}, { amount: 1500, kind: "upgrade" });
    }),
  );

  test.effect("is accepted by nobody once the service is not what it was", () =>
    Effect.gen(function* () {
      const { big, customerId, id, small } = yield* running;
      const quoteId = yield* offer(id, big);
      yield* operation(Quotes.send(quoteId));

      yield* World.onAccount(customerId, Services.update(id, { quantity: 2 }));
      yield* refusal(accept(customerId, quoteId), "quote_outdated");
      yield* World.onAccount(
        customerId,
        Services.update(id, { quantity: 1, nextDue: CalendarDate.make("2025-03-15") }),
      );
      yield* refusal(accept(customerId, quoteId), "quote_outdated");
      yield* World.onAccount(customerId, Services.update(id, { nextDue: CalendarDate.make("2025-02-15") }));

      const { id: other } = yield* World.addCustomer("Mary Shelley");
      yield* World.onAccount(customerId, Services.update(id, { customerId: other }));
      yield* refusal(accept(customerId, quoteId), "quote_outdated");
      yield* World.onAccount(other, Services.update(id, { customerId }));

      const plan = { productId: big, cycle: "monthly", quantity: 1, choices: [], starts: "now" } as const;
      yield* World.onAccount(customerId, Upgrades.decide(id, plan));
      yield* refusal(accept(customerId, quoteId), "quote_outdated");
      World.isWith(yield* viewOf(quoteId), { stage: "delivered" });
      yield* World.onAccount(customerId, Upgrades.decide(id, { ...plan, productId: small }));
      yield* accept(customerId, quoteId);
    }),
  );

  test.effect("is for the customer of the service alone, without a deposit, until the service is due", () =>
    Effect.gen(function* () {
      const { big, customerId, id, small } = yield* running;
      const quoteId = yield* offer(id, big);
      const input = inputOf(yield* viewOf(quoteId), customerId);
      const edit = (values: Partial<QuoteInput>) => operation(Quotes.edit(quoteId, { ...input, ...values }));
      const { id: other } = yield* World.addCustomer("Mary Shelley");
      const wrong: ReadonlyArray<Partial<QuoteInput>> = [
        { recipient: { _tag: "Customer", id: other } },
        { deposit: { share: Rate.Rate.make(50_000), restAfter: 14 } },
        { validUntil: CalendarDate.make("2025-02-15") },
        { lines: Array.map(input.lines, Struct.omit(["isChange"])) },
        { lines: [...input.lines, ...input.lines] },
      ];
      yield* Effect.forEach(wrong, (values) =>
        refusal(edit(values), "quote_of_change", Option.getOrThrow(Array.head(Struct.keys(values)))),
      );
      yield* edit({ subject: "More room", validUntil: CalendarDate.make("2025-02-01") });
      World.isWith(yield* viewOf(quoteId), { subject: "More room", version: 2 });

      yield* refusal(operation(Quotes.duplicate(quoteId)), "quote_of_change");
      yield* refusal(operation(Quotes.create(input)), "quote_of_change", "lines");
      // A smaller plan costs nothing, so there is nothing to accept.
      const { id: larger } = yield* World.running(customerId, big);
      yield* refusal(offer(larger, small), "quote_of_change");
    }),
  );
});
