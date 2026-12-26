/** The credit of all customers as staff see it, and how they give it and take it. */
import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Option, String, Struct } from "effect";

import { Amount, Positive } from "#domain/Amount";
import { addDays, CalendarDate } from "#domain/CalendarDate";
import type { CreditCause, CreditChange, CreditHoldingFilter, CreditMoveFilter, CreditReason } from "#domain/Credit";
import type { CustomerId } from "#domain/Ids";
import { CurrencyCode, Email } from "#domain/Text";
import * as Billing from "#server/Billing";
import * as Credits from "#server/Credits";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Invoices from "#server/Invoices";
import * as Ledger from "#server/Ledger";
import { inquiry, known, operation } from "#server/Operation";

import { addAdmin, answerOf } from "../support/desk.ts";
import * as Post from "../support/mail.ts";
import * as World from "../support/world.ts";

const euro = CurrencyCode.make("EUR");
const amount = (cents: number) => Positive.make(cents);

const given = (
  cents: number,
  terms: Partial<Extract<CreditChange, { readonly _tag: "Given" }>> = {},
): CreditChange => ({
  _tag: "Given",
  cause: "compensation",
  amount: amount(cents),
  note: "For the outage",
  notify: false,
  ...terms,
});
const taken = (cents: number, note = "Given by mistake"): CreditChange => ({
  _tag: "Taken",
  amount: amount(cents),
  note,
  notify: false,
});

const adjust = (id: CustomerId, change: CreditChange) => World.onAccount(id, Credits.adjust(change));
const listed = (filter: CreditHoldingFilter = {}) => inquiry(Credits.list(filter));
const names = (filter: CreditHoldingFilter = {}) =>
  Effect.map(listed(filter), ({ entries }) => Array.map(entries, ({ customer }) => customer.name));
const moved = (filter: CreditMoveFilter = {}) =>
  Effect.map(inquiry(Credits.changes(filter)), ({ entries }) =>
    Array.map(entries, ({ admin, amount: { amount: cents }, customer }): ReadonlyArray<unknown> => [
      customer.name,
      cents,
      admin,
    ]),
  );

/** Work that is due on a day. It is a draft until somebody issues it. */
const drafted = (id: CustomerId, cents: number, due: string) =>
  World.onAccount(
    id,
    Billing.write({
      due: CalendarDate.make(due),
      notes: "",
      lines: [{ description: "Website work", amount: amount(cents), taxable: false }],
    }),
  );
const issued = Effect.fnUntraced(function* (id: CustomerId, cents: number, due: string) {
  const invoice = yield* drafted(id, cents, due);
  yield* World.onAccount(id, Invoices.publish(invoice, false));
  return invoice;
});

const nextOf = (id: CustomerId) =>
  Effect.flatMap(listed(), ({ entries }) =>
    Effect.map(
      known(Effect.succeed(Option.getOrUndefined(Array.findFirst(entries, ({ customer }) => customer.id === id)))),
      Struct.get("next"),
    ),
  );

/** Three customers with credit from different sides, one of them in euros, and one who has used all of theirs. */
const several = Effect.gen(function* () {
  yield* operation(
    Writer.use((writer) => writer.insert(tables.currencies).values({ code: euro, decimals: 2, rate: 0.5 })),
  );
  const { id: ada } = yield* World.addCustomer("Ada Lovelace");
  const { id: grace } = yield* World.addCustomer("Grace Hopper", { currency: euro });
  const { id: alan } = yield* World.addCustomer("Alan Turing");
  const { id: mary } = yield* World.addCustomer("Mary Shelley");
  const adminId = yield* addAdmin("Grete");
  const entered = (
    day: string,
    customerId: CustomerId,
    cents: number,
    reason: CreditReason,
    cause: CreditCause | null = null,
  ) =>
    operation(
      Writer.use((writer) =>
        writer.insert(tables.creditEntries).values({
          customerId,
          amount: Amount.make(cents),
          reason,
          cause,
          adminId: reason._tag === "Adjusted" ? adminId : null,
          createdAt: DateTime.makeUnsafe(`${day}T12:00:00Z`),
        }),
      ),
    );
  yield* entered("2024-12-20", alan, 300, { _tag: "Received", payment: "TRANSFER-7" });
  yield* entered("2024-12-20", mary, 100, { _tag: "Commission" });
  yield* entered("2025-01-10", ada, 500, { _tag: "Adjusted", note: "For the outage" }, "compensation");
  yield* entered("2025-01-11", mary, -100, { _tag: "Applied", invoice: "INV-8" });
  yield* entered("2025-01-12", grace, 1000, { _tag: "Adjusted", note: "Ten years with us" }, "goodwill");
  yield* entered("2025-01-14", ada, -200, { _tag: "Adjusted", note: "Given by mistake" });
  return { ada };
});

layer(World.layer, { buildPerTest: true })("The credit of all customers", (test) => {
  test.effect("is listed with what gave it, however it is narrowed down and put in order", () =>
    Effect.gen(function* () {
      const { ada } = yield* several;
      const all = yield* listed();
      // Whoever's credit changed last comes first, also if some of it was taken.
      assert.deepStrictEqual(
        Array.map(all.entries, ({ changedOn, credit, customer, source }) => [
          customer.name,
          credit.amount,
          source._tag,
          changedOn,
        ]),
        [
          ["Ada Lovelace", 300, "Adjusted", "2025-01-14"],
          ["Grace Hopper", 1000, "Adjusted", "2025-01-12"],
          ["Alan Turing", 300, "Received", "2024-12-20"],
        ],
      );
      World.isWith(all.entries[0], { cause: "compensation", source: { _tag: "Adjusted", note: "For the outage" } });
      assert.deepStrictEqual(
        Array.map(all.sums, (sum) => [sum.currency.code, sum.amount]),
        [
          ["EUR", 1000],
          ["USD", 600],
        ],
      );

      assert.deepStrictEqual(yield* names({ kind: "received" }), ["Alan Turing"]);
      assert.deepStrictEqual(yield* names({ currency: euro }), ["Grace Hopper"]);
      assert.deepStrictEqual(yield* names({ search: "lovelace" }), ["Ada Lovelace"]);
      assert.deepStrictEqual(yield* names({ search: "ten years" }), ["Grace Hopper"]);
      assert.deepStrictEqual(yield* names({ search: "transfer-7" }), ["Alan Turing"]);
      // What something is called here is no word of staff.
      assert.deepStrictEqual(yield* names({ search: "goodwill" }), []);
      assert.deepStrictEqual((yield* listed({ search: "turing" })).sums, [World.dollars(300)]);
      assert.deepStrictEqual(yield* names({ order: { by: "name", isDescending: false } }), [
        "Ada Lovelace",
        "Alan Turing",
        "Grace Hopper",
      ]);
      // Ten euros are worth twenty dollars.
      assert.strictEqual((yield* names({ order: { by: "credit", isDescending: true } }))[0], "Grace Hopper");
      yield* adjust(ada, taken(300));
      assert.deepStrictEqual(yield* names({ search: "lovelace" }), []);
    }),
  );

  test.effect("is summed up in the currency of the operator, with what this month has brought and taken", () =>
    Effect.gen(function* () {
      yield* several;
      assert.deepStrictEqual(yield* inquiry(Credits.sums), {
        credit: World.dollars(2600),
        customers: 3,
        added: World.dollars(2500),
        used: World.dollars(100),
      });
    }),
  );

  test.effect("is told change by change, with whose it is and who has done it", () =>
    Effect.gen(function* () {
      yield* several;
      assert.deepStrictEqual(yield* moved(), [
        ["Ada Lovelace", -200, "Grete"],
        ["Grace Hopper", 1000, "Grete"],
        ["Mary Shelley", -100, null],
        ["Ada Lovelace", 500, "Grete"],
        ["Mary Shelley", 100, null],
        ["Alan Turing", 300, null],
      ]);
      assert.deepStrictEqual(yield* moved({ kind: "used" }), [["Mary Shelley", -100, null]]);
      assert.deepStrictEqual(yield* moved({ currency: euro }), [["Grace Hopper", 1000, "Grete"]]);
      assert.deepStrictEqual(yield* moved({ search: "by mistake" }), [["Ada Lovelace", -200, "Grete"]]);
      assert.lengthOf(yield* moved({ search: "shelley" }), 2);
    }),
  );

  test.effect("says what takes it next: a draft, what is renewed first, or somebody by hand", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      yield* World.running(id, product);
      yield* World.setDay("2025-01-20");
      yield* World.running(id, product);
      yield* adjust(id, given(300));

      const next = yield* nextOf(id);
      const on = next?._tag === "Renewal" ? next.on : World.begin;
      assert.notStrictEqual(on, World.begin);
      // The invoice comes on that day and not before.
      yield* World.liveThrough(addDays(on, -1));
      assert.strictEqual(yield* World.creditOf(id), 300);
      yield* World.liveThrough(on);
      assert.strictEqual(yield* World.creditOf(id), 0);

      yield* World.onAccount(id, Ledger.grant(amount(300), { _tag: "Commission" }));
      const draft = yield* drafted(id, 700, "2025-03-01");
      assert.deepStrictEqual(yield* nextOf(id), { _tag: "Draft", id: draft });

      const { id: careful } = yield* World.addCustomer("Grace Hopper", { appliesCredit: false });
      yield* adjust(careful, given(300));
      assert.deepStrictEqual(yield* nextOf(careful), { _tag: "ByHand" });
      const { id: idle } = yield* World.addCustomer("Alan Turing");
      yield* adjust(idle, given(300));
      assert.isNull(yield* nextOf(idle));
    }),
  );
});

layer(Post.layer, { buildPerTest: true })("Staff", (test) => {
  test.effect("give credit, which pays what is open, the oldest debt first", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const later = yield* issued(id, 900, "2025-02-20");
      const first = yield* issued(id, 400, "2025-02-10");

      // It is foreseen without being done.
      const foreseen = yield* Credits.foresee(id, given(1000));
      assert.deepStrictEqual(
        Array.flatMap(foreseen, (each) =>
          each._tag === "Settled" ? [[each.invoice.id, each.from.amount, each.to.amount]] : [],
        ),
        [
          [later, 900, 300],
          [first, 400, 0],
        ],
      );
      assert.strictEqual(yield* World.creditOf(id), 0);
      World.isWith(yield* World.invoiceNow(first), { status: "unpaid", credit: 0 });

      assert.isNull(yield* adjust(id, given(1000)));
      World.isWith(yield* World.invoiceNow(first), { status: "paid", credit: 400 });
      World.isWith(yield* World.invoiceNow(later), { status: "unpaid", credit: 600 });
      assert.strictEqual(yield* World.creditOf(id), 0);
    }),
  );

  test.effect("leave it to customers who say themselves what their credit pays", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ada Lovelace", { appliesCredit: false });
      const invoice = yield* issued(id, 400, "2025-02-10");
      yield* adjust(id, given(1000));
      assert.strictEqual(yield* World.creditOf(id), 1000);
      World.isWith(yield* World.invoiceNow(invoice), { status: "unpaid", credit: 0 });
    }),
  );

  test.effect("take no more than there is", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* adjust(id, given(500));
      assert.strictEqual(yield* answerOf(adjust(id, taken(501))), "customers_credit_covers");
      assert.strictEqual(yield* answerOf(Credits.foresee(id, taken(501))), "customers_credit_covers");
      yield* adjust(id, taken(500));
      assert.strictEqual(yield* World.creditOf(id), 0);
    }),
  );

  test.effect("have the customer pay for it, who has it only then", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const invoice = yield* known(
        Effect.map(adjust(id, { _tag: "Invoiced", amount: amount(2000) }), (made) => made ?? undefined),
      );
      assert.strictEqual(yield* World.creditOf(id), 0);
      yield* World.pay({ id: invoice, customerId: id }, "card-1");
      assert.strictEqual(yield* World.creditOf(id), 2000);
      World.isWith((yield* listed()).entries[0]?.source, { _tag: "FundsAdded" });
      const [bought] = (yield* inquiry(Credits.changes({ kind: "bought" }))).entries;
      World.isWith(bought?.paidBy ?? undefined, { gateway: "test" });
    }),
  );

  test.effect("write to the customer about it if they want to", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ada Lovelace", { email: Email.make("ada@example.com") });
      yield* adjust(id, given(500));
      yield* World.work;
      assert.deepStrictEqual(yield* Post.letters, []);

      yield* adjust(id, given(250, { notify: true, note: "For your patience" }));
      yield* World.work;
      const { subject, text } = yield* Post.onlyLetter;
      assert.include(subject, "$7.50");
      assert.isTrue(String.includes("For your patience")(text));
      assert.isTrue(String.includes("$2.50")(text));
      assert.isTrue(String.includes("/credit")(text));
    }),
  );
});
