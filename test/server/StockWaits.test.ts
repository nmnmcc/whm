import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, Option, pipe, Redacted, Ref, String, Struct } from "effect";
import { TestClock } from "effect/testing";

import { CalendarDate } from "#domain/CalendarDate";
import type { CustomerId, ProductId } from "#domain/Ids";
import { Email } from "#domain/Text";
import { Actor } from "#server/Actor";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Merging from "#server/Merging";
import { inquiry, ofAccount, operation } from "#server/Operation";
import * as Products from "#server/Products";
import * as StockWaits from "#server/StockWaits";
import * as Store from "#server/Store";

import { answerOf } from "../support/desk.ts";
import * as Post from "../support/mail.ts";
import * as World from "../support/world.ts";

const wanted = (quantity = 1) => ({ quantity, choices: [] });
const lovelace = Email.make("ada@example.com");
const rafael = Email.make("rafael@example.com");
const stranger = (quantity = 1) => ({ ...wanted(quantity), email: rafael, language: "en" as const });
const guest: Store.Visitor = { language: "en", customerId: null };

/** A server of which there is none any more. */
const soldOut = World.addProduct({ prices: { monthly: 1000 }, values: { quantities: "several", stock: 0 } });

const wait = (id: CustomerId, product: ProductId, quantity = 1) =>
  World.onAccount(id, StockWaits.wait(product, wanted(quantity)));
const own = (id: CustomerId, product: ProductId) =>
  Effect.map(inquiry(ofAccount(id)(StockWaits.own(product))), Option.fromNullOr);
const arrive = (product: ProductId, stock: number) =>
  Effect.andThen(operation(Products.setStock(product, { stock, arrivesOn: null })), StockWaits.run);
const stockOf = (product: ProductId) => Effect.map(inquiry(Products.view(product)), Struct.get("stock"));
const keptFor = Effect.fnUntraced(function* (id: CustomerId, product: ProductId) {
  const found = Option.getOrThrow(yield* own(id, product));
  return found._tag === "Kept" ? found.id : yield* Effect.die("Nothing is kept for them.");
});
const activities = Effect.gen(function* () {
  const { read } = yield* Database;
  const all = yield* read.query.activities.findMany({ orderBy: { id: "asc" } });
  return Array.filter(
    Array.map(all, ({ activity }) => activity._tag),
    String.startsWith("Stock"),
  );
});

/** What the link in the mail to a new address says. */
const invited = Effect.gen(function* () {
  yield* World.work;
  const all = yield* World.Outside.use(({ mails }) => Ref.get(mails));
  const links = Array.flatMap(all, (mail) =>
    mail._tag === "StockWaitInvited" ? [pipe(Redacted.value(mail.link), String.split("/"), Array.lastNonEmpty)] : [],
  );
  return Redacted.make(links.at(-1) ?? "");
});

layer(World.layer, { buildPerTest: true })("A product that is sold out", (test) => {
  test.effect("is kept for those who have waited longest, and nobody else can order it", () =>
    Effect.gen(function* () {
      const product = yield* soldOut;
      const { id: ada } = yield* World.addCustomer("Ada Lovelace");
      const { id: grace } = yield* World.addCustomer("Grace Hopper");
      const { id: alan } = yield* World.addCustomer("Alan Turing");
      yield* wait(ada, product, 2);
      yield* TestClock.adjust("1 minute");
      yield* wait(grace, product, 2);
      yield* TestClock.adjust("1 minute");
      yield* wait(alan, product);
      // Whoever asks for something else keeps the place.
      yield* wait(ada, product, 3);
      World.isWith(Option.getOrUndefined(yield* own(ada, product)), { _tag: "Waiting", place: 1, quantity: 3 });
      World.isWith(Option.getOrUndefined(yield* own(alan, product)), { _tag: "Waiting", place: 3 });
      yield* StockWaits.run;
      assert.strictEqual(yield* World.mailsOf("StockArrived"), 0);

      // Three are not enough for all, and who wants too many does not keep the others waiting.
      yield* arrive(product, 4);
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("StockArrived"), 2);
      World.isWith(Option.getOrUndefined(yield* own(ada, product)), { _tag: "Kept", quantity: 3 });
      World.isWith(Option.getOrUndefined(yield* own(grace, product)), { _tag: "Waiting", place: 1 });
      World.isWith(Option.getOrUndefined(yield* own(alan, product)), { _tag: "Kept", quantity: 1 });
      World.isWith(yield* inquiry(Products.view(product)), { stock: 0, waits: { waiting: 1, kept: 2 } });

      const { domains, products } = { domains: [], products: [World.cartProduct(product)] };
      assert.strictEqual(yield* answerOf(World.order(grace, { domains, products })), "products_in_stock");
      const waitId = yield* keptFor(ada, product);
      const kept = [{ ...World.cartProduct(product), quantity: 2, waitId }];
      const quote = yield* inquiry(
        Store.quote({ domains, products: kept, promotion: null, renewals: [], renewedServices: [] }, guest),
      );
      assert.isNull(quote.products[0]?.refusal ?? null);
      // What is not needed of it is there for the next one.
      yield* World.order(ada, { domains, products: kept });
      assert.strictEqual(yield* stockOf(product), 1);
      assert.isTrue(Option.isNone(yield* own(ada, product)));
      assert.strictEqual(yield* answerOf(World.order(grace, { domains, products: kept })), "products_in_stock");
      assert.deepStrictEqual(yield* World.failures, []);
    }),
  );

  test.effect("is waited for once by two accounts that become one, also once they are two again", () =>
    Effect.gen(function* () {
      const product = yield* soldOut;
      const { id: ada } = yield* World.addCustomer("Ada Lovelace");
      const { id: grace } = yield* World.addCustomer("Grace Hopper");
      yield* wait(grace, product);
      yield* arrive(product, 1);
      yield* wait(ada, product, 3);
      yield* operation(Merging.mergeAs(ada, { otherId: grace, remains: "this", facts: {}, answers: {} }));
      // What was kept for the other one is there again.
      assert.strictEqual(yield* stockOf(product), 1);
      World.isWith(Option.getOrUndefined(yield* own(ada, product)), { _tag: "Waiting", quantity: 3 });
      yield* World.onAccount(ada, Merging.split());
      assert.strictEqual(yield* stockOf(product), 1);
      World.isWith(Option.getOrUndefined(yield* own(ada, product)), { _tag: "Waiting", quantity: 3 });
      assert.isTrue(Option.isNone(yield* own(grace, product)));
    }),
  );

  test.effect("goes to the next one after a day, and back to the stock if nobody waits", () =>
    Effect.gen(function* () {
      const product = yield* soldOut;
      const { id: ada } = yield* World.addCustomer("Ada Lovelace");
      const { id: grace } = yield* World.addCustomer("Grace Hopper");
      yield* wait(ada, product);
      yield* TestClock.adjust("1 minute");
      yield* wait(grace, product);
      yield* arrive(product, 1);
      const waitId = yield* keptFor(ada, product);
      World.isWith((yield* inquiry(StockWaits.kept(waitId))) ?? undefined, { productId: product, quantity: 1 });
      yield* TestClock.adjust("23 hours");
      yield* StockWaits.run;
      World.isWith(Option.getOrUndefined(yield* own(grace, product)), { _tag: "Waiting", place: 1 });

      yield* TestClock.adjust("1 hour");
      yield* StockWaits.run;
      assert.isTrue(Option.isNone(yield* own(ada, product)));
      assert.isNull(yield* inquiry(StockWaits.kept(waitId)));
      World.isWith(Option.getOrUndefined(yield* own(grace, product)), { _tag: "Kept" });
      assert.strictEqual(yield* stockOf(product), 0);

      yield* World.onAccount(grace, StockWaits.leave(product));
      assert.strictEqual(yield* stockOf(product), 1);
      assert.strictEqual(yield* answerOf(World.onAccount(grace, StockWaits.leave(product))), "NotFound");
      assert.deepStrictEqual(yield* activities, [
        "StockAwaited",
        "StockAwaited",
        "StockKept",
        "StockReleased",
        "StockKept",
        "StockForgone",
      ]);
    }),
  );

  test.effect("is back on the stock when whoever it was kept for is gone", () =>
    Effect.gen(function* () {
      const product = yield* soldOut;
      const { id } = yield* World.addCustomer("Ada Lovelace");
      yield* wait(id, product, 2);
      yield* arrive(product, 2);
      assert.strictEqual(yield* stockOf(product), 0);
      yield* operation(
        Writer.use((writer) => writer.delete(tables.stockWaits).where(eq(tables.stockWaits.customerId, id))),
      );
      assert.strictEqual(yield* stockOf(product), 2);
    }),
  );

  test.effect("cannot be waited for by who may not be written to, or in numbers that nobody can order", () =>
    Effect.gen(function* () {
      const product = yield* soldOut;
      const one = yield* World.addProduct({ prices: { monthly: 1000 }, values: { stock: 0 } });
      const retired = yield* World.addProduct({ prices: { monthly: 1000 }, values: { stock: 0, status: "retired" } });
      const { id: ada } = yield* World.addCustomer("Ada Lovelace");
      const { id: eve } = yield* World.addCustomer("Eve", { isProven: false });
      const themselves = Effect.provideService(Actor, {
        ...(yield* World.ownerOf(eve)),
        contactId: null,
        ip: "192.0.2.1",
      });
      assert.strictEqual(yield* answerOf(themselves(wait(eve, product))), "email_not_verified");
      assert.strictEqual(yield* answerOf(wait(ada, one, 2)), "quantity_not_offered");
      assert.strictEqual(yield* answerOf(wait(ada, retired)), "NotFound");
      assert.deepStrictEqual(yield* activities, []);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("Somebody without an account", (test) => {
  test.effect("waits for a product once the address has shown to be theirs", () =>
    Effect.gen(function* () {
      const product = yield* soldOut;
      yield* StockWaits.invite(product, stranger(2));
      const count = Effect.map(inquiry(Products.view(product)), Struct.get("waits"));
      assert.deepStrictEqual(yield* count, { waiting: 0, kept: 0 });
      const token = yield* invited;
      World.isWith(yield* StockWaits.confirm(token), { place: 1 });
      World.isWith(yield* StockWaits.confirm(token), { place: 1 });
      assert.deepStrictEqual(yield* count, { waiting: 1, kept: 0 });
      // Whoever has the link cannot fill the log with it.
      assert.deepStrictEqual(yield* activities, ["StockAwaited"]);

      yield* arrive(product, 5);
      assert.strictEqual(yield* stockOf(product), 3);
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("StockArrived"), 1);
      // The link counts nothing any more while something is kept.
      World.isWith(yield* StockWaits.confirm(token), { place: 0 });
      assert.strictEqual(yield* stockOf(product), 3);
      yield* TestClock.adjust("25 hours");
      assert.strictEqual(yield* answerOf(StockWaits.confirm(token)), "link_expired");
      assert.strictEqual(yield* answerOf(StockWaits.confirm(Redacted.make("made-up"))), "link_expired");
    }),
  );

  test.effect("gets no more than three such mails a day", () =>
    Effect.gen(function* () {
      const product = yield* soldOut;
      const invite = answerOf(StockWaits.invite(product, stranger()));
      const answers = yield* Effect.all([invite, invite, invite, invite]);
      assert.deepStrictEqual(Array.take(answers, 3), ["done", "done", "done"]);
      assert.notStrictEqual(answers[3], "done");
    }),
  );
});

layer(Post.layer, { buildPerTest: true })("The mails to those who wait", (test) => {
  test.effect("lead to what is kept for them, until when it is", () =>
    Effect.gen(function* () {
      const product = yield* soldOut;
      const { id } = yield* World.addCustomer("Ada Lovelace", { email: lovelace });
      yield* wait(id, product, 2);
      yield* StockWaits.invite(product, { ...wanted(), email: rafael, language: "de" });
      yield* arrive(product, 2);
      const waitId = yield* keptFor(id, product);
      yield* Post.send;
      const { text } = yield* Post.letterTo(lovelace);
      assert.include(text, "2 × Plan 1");
      assert.include(text, `?kept=${waitId}`);
      const asking = yield* Post.letterTo(rafael);
      assert.include(asking.subject, "Warteliste für Plan 1");
      assert.include(asking.text, "/waiting/");

      // Nobody is told of what is gone by the time that the mail goes out.
      yield* TestClock.adjust("1 day");
      yield* StockWaits.run;
      yield* Post.deliver({ _tag: "Customer", id }, { _tag: "StockArrived", waitId }, Post.mailOf(2));
      assert.lengthOf(yield* Post.addressesWritten, 2);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("The store", (test) => {
  test.effect("tells when there will be more, and how many wait for it", () =>
    Effect.gen(function* () {
      const product = yield* soldOut;
      const { id } = yield* World.addCustomer("Ada Lovelace");
      yield* wait(id, product);
      const slug = (yield* inquiry(Products.view(product))).place?.slug;
      const arrival = Effect.map(
        inquiry(Store.product(slug ?? (yield* Effect.die("It has no address.")), guest)),
        Struct.get("arrival"),
      );
      const say = (day: string, stock: number) =>
        operation(Products.setStock(product, { stock, arrivesOn: CalendarDate.make(day) }));
      yield* say("2025-02-01", 0);
      assert.deepStrictEqual<unknown>(yield* arrival, { on: "2025-02-01", waiting: 1 });
      // A day that is over says nothing.
      yield* say("2025-01-02", 0);
      assert.deepStrictEqual<unknown>(yield* arrival, { on: null, waiting: 1 });
      yield* say("2025-02-01", 5);
      assert.isNull(yield* arrival);
    }),
  );
});
