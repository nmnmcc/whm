/** What payment providers send to the bank, which payments are in it, and how it is known when it arrives. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Ref, Struct } from "effect";
import { TestClock } from "effect/testing";

import { CalendarDate } from "#domain/CalendarDate";
import type { InvoiceId, TransactionId } from "#domain/Ids";
import { CurrencyCode } from "#domain/Text";
import * as BankEntries from "#server/BankEntries";
import { Database } from "#server/database/Database";
import * as Invoices from "#server/Invoices";
import type { Settlement } from "#server/modules/Gateway";
import { inquiry, known, operation } from "#server/Operation";
import * as Settlements from "#server/Settlements";
import * as Transactions from "#server/Transactions";

import { byHand, type Line, statement } from "../support/bank.ts";
import { addAdmin, asAdmin } from "../support/desk.ts";
import * as World from "../support/world.ts";

const on = (day: string) => CalendarDate.make(day);

/** A payment that the provider told of. */
const paid = Effect.fnUntraced(function* (reference: string, amount: number) {
  const { id: customerId } = yield* World.addCustomer(reference);
  const lines = [
    { kind: "manual", description: "Work", amount: World.dollars(amount).amount, taxable: false },
  ] as const;
  const { id } = yield* World.onAccount(customerId, Invoices.raise({ lines, due: World.begin }));
  yield* World.tell({
    _tag: "Paid",
    payableId: id satisfies InvoiceId,
    reference,
    amount: World.dollars(amount),
    fee: null,
    kept: null,
  });
  const [entry] = (yield* inquiry(Transactions.list({ customerId }))).entries;
  return (yield* known(Effect.succeed(entry))).id;
});

const view = (id: TransactionId) => inquiry(Transactions.view(id));

const sent = (changes: Partial<Settlement> = {}): Settlement => ({
  reference: "po_1",
  day: on("2025-01-16"),
  amount: World.dollars(2890),
  statement: "Stripe",
  payments: ["pi_1", "pi_2"],
  ...changes,
});

/** Has the provider tell of these. */
const follow = (...told: ReadonlyArray<Settlement>) =>
  Settlements.follow("stripe").pipe(World.stripeWith({ settlements: () => Effect.succeed(told) }));

const arrives = (lines: ReadonlyArray<Line>, isAutomatic = true) =>
  BankEntries.enter(statement(lines), { ...byHand, isAutomatic });

const arrival: Line = { name: "STRIPE PAYMENTS EUROPE LTD", amount: "28.90", text: "STRIPE P4XYZ", on: "2025-01-16" };

const states = Effect.map(inquiry(BankEntries.list({})), ({ entries }) =>
  Array.map(entries, ({ settlement, state }) => [state, settlement?.reference]),
);

layer(World.layer, { buildPerTest: true })("What a provider sends to the bank", (test) => {
  test.effect("is told on the page of each payment in it, and so is its arrival", () =>
    Effect.gen(function* () {
      const [one, two, other] = yield* Effect.all([paid("pi_1", 2000), paid("pi_2", 1000), paid("pi_3", 500)]);
      World.isWith(yield* view(one), { settlement: null, arrival: null });
      yield* follow(sent());
      const settlement = {
        ...Struct.pick(sent(), ["amount", "day", "reference"]),
        gateway: "stripe",
        payments: 2,
      };
      for (const id of [one, two]) World.isWith(yield* view(id), { settlement, arrival: null });
      World.isWith(yield* view(other), { settlement: null });

      assert.deepStrictEqual(yield* arrives([arrival]), { entered: 1, matched: 1 });
      const [entry] = (yield* inquiry(BankEntries.list({ state: "matched" }))).entries;
      World.isWith(entry, {
        payment: null,
        settlement: { gateway: "stripe", reference: "po_1", day: on("2025-01-16") },
      });
      World.isWith((yield* view(one)).arrival ?? undefined, {
        bookedOn: on("2025-01-16"),
        amount: World.dollars(2890),
      });
      assert.deepStrictEqual(yield* inquiry(BankEntries.counts), { open: 0, matched: 1, ignored: 0 });
      assert.isNull((yield* view(other)).arrival);
    }),
  );

  test.effect("is known at the bank also if the provider tells of it later", () =>
    Effect.gen(function* () {
      yield* arrives([arrival, { ...arrival, amount: "11.00" }]);
      assert.deepStrictEqual(yield* states, [
        ["open", undefined],
        ["open", undefined],
      ]);
      yield* follow(sent());
      assert.sameDeepMembers(yield* states, [
        ["open", undefined],
        ["matched", "po_1"],
      ]);
    }),
  );

  test.effect("waits for staff if anything is left to decide", () =>
    Effect.gen(function* () {
      yield* follow(sent());
      const doubtful: ReadonlyArray<ReadonlyArray<Line>> = [
        [{ ...arrival, amount: "28.91" }],
        [{ ...arrival, on: "2025-01-12" }],
        [{ ...arrival, name: "Ada Lovelace", text: "Pinstripes" }],
      ];
      yield* Effect.forEach(doubtful, (lines) => arrives(lines));
      // Nobody has asked for anything to be matched by itself.
      yield* arrives([{ ...arrival, reference: "by hand" }], false);
      assert.deepStrictEqual(
        Array.map(yield* states, ([state]) => state),
        ["open", "open", "open", "open"],
      );
      // Of two that say the same, nobody can tell which one it was.
      yield* arrives([{ ...arrival, reference: "B-1" }]);
      assert.isTrue(Array.every(yield* states, ([state]) => state === "open"));
    }),
  );

  test.effect("is no payment of a customer, unless staff say that it was not recognised rightly", () =>
    Effect.gen(function* () {
      const grace = asAdmin(yield* addAdmin("Grace"));
      const { id: customerId } = yield* World.addCustomer();
      yield* follow(sent());
      yield* arrives([arrival]);
      const [entry] = (yield* inquiry(BankEntries.list({}))).entries;
      assert(entry !== undefined);
      const match = World.onAccount(
        customerId,
        BankEntries.match({ entries: [entry.id], invoices: [], waives: false, remembers: false }),
      ).pipe(grace);
      World.isWith(yield* Effect.flip(match), { rule: "bank_entry_settled" });
      yield* operation(BankEntries.setAside({ entries: [entry.id], isIgnored: false })).pipe(grace);
      assert.deepStrictEqual(yield* states, [["open", undefined]]);
      // What staff have said stays, although the provider tells the same every day.
      yield* follow(sent());
      assert.deepStrictEqual(yield* states, [["open", undefined]]);
      yield* TestClock.adjust("2 days");
      yield* match;
      assert.strictEqual(yield* World.creditOf(customerId), 2890);
    }),
  );

  test.effect("changes until it has arrived, and is gone if the bank gave it back", () =>
    Effect.gen(function* () {
      const id = yield* paid("pi_1", 2000);
      yield* follow(sent(), sent({ reference: "po_2", payments: [], day: on("2025-01-10") }));
      yield* follow(sent({ day: on("2025-01-17") }), sent({ reference: "po_2", payments: [], day: on("2025-01-10") }));
      World.isWith((yield* view(id)).settlement ?? undefined, { day: on("2025-01-17") });
      // It is in another one now.
      yield* follow(sent({ reference: "po_3", day: on("2025-01-20") }));
      World.isWith((yield* view(id)).settlement ?? undefined, { reference: "po_3" });
      const kept = yield* Database.use(({ read }) => read.query.settlements.findMany());
      assert.deepStrictEqual(Array.map(kept, Struct.get("reference")), ["po_3"]);

      // What has arrived stays, whatever the provider tells.
      yield* arrives([{ ...arrival, on: "2025-01-20" }]);
      yield* follow();
      World.isWith((yield* view(id)).settlement ?? undefined, { reference: "po_3" });
    }),
  );

  test.effect("in a currency that the operator does not have is left out", () =>
    Effect.gen(function* () {
      const kronor = { code: CurrencyCode.make("SEK"), decimals: 2 };
      yield* follow(sent({ amount: { ...World.dollars(100), currency: kronor } }), sent({ reference: "po_2" }));
      const kept = yield* Database.use(({ read }) => read.query.settlements.findMany());
      assert.deepStrictEqual(Array.map(kept, Struct.get("reference")), ["po_2"]);
    }),
  );

  test.effect("is asked for every day, as far back as something may be new", () =>
    Effect.gen(function* () {
      const asked = yield* Ref.make<ReadonlyArray<string>>([]);
      const settlements = (since: string) =>
        Effect.as(Ref.update(asked, Array.append(since)), [sent({ day: on("2025-01-16"), payments: [] })]);
      const days = Effect.forEach(["2025-01-16", "2025-01-17", "2025-03-01"], World.liveThrough, { discard: true });
      yield* days.pipe(World.stripeWith({ settlements }));
      assert.deepStrictEqual(yield* Ref.get(asked), ["2024-10-18", "2025-01-03", "2025-01-16"]);
      // One that does not answer stops nothing, and is asked again on the next day.
      yield* World.liveThrough("2025-03-02").pipe(
        World.stripeWith({ settlements: () => Effect.fail(World.unreachable) }),
      );
      const failed = yield* World.failures;
      assert.deepStrictEqual(failed, []);
      // Without the ability, nobody is asked.
      yield* World.liveThrough("2025-03-03");
      assert.lengthOf(yield* Ref.get(asked), 3);
    }),
  );
});
