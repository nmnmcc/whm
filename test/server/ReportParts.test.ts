/** Reports that belong to another one, those about what ends, and the one number that stands for each. */
import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, DateTime, Effect, Record } from "effect";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import { Cell, type ReportName, TalliedReport } from "#domain/Reports";
import { CountryCode, CurrencyCode, HostName } from "#domain/Text";
import { cellText } from "#localization/Cells";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Endings from "#server/Endings";
import * as Ledger from "#server/Ledger";
import * as Modules from "#server/Modules";
import { inquiry, Office, operation } from "#server/Operation";
import * as Provisioning from "#server/Provisioning";
import * as Reports from "#server/Reports";
import { wordingFor } from "#server/Wording";

import { addDepartment, answer, addAdmin, open } from "../support/desk.ts";
import * as World from "../support/world.ts";

const written = Effect.gen(function* () {
  const { settings } = yield* Office;
  const modules = yield* Modules.named;
  const wording = wordingFor({ language: "en", timeZone: null, region: CountryCode.make("US") }, settings);
  return (cell: Cell) => cellText(cell, wording, modules);
});

/** The rows of a report as an English reader sees them. */
const tableOf = (name: ReportName, filter = {}) =>
  inquiry(
    Effect.gen(function* () {
      const { rows } = yield* Reports.view(name, filter);
      const text = yield* written;
      return Array.map(rows, (cells) => Array.join(Array.map(cells, text), " | "));
    }),
  );

/** The records that the rows of a report lead to. */
const recordsIn = (name: ReportName) =>
  Effect.map(inquiry(Reports.view(name, {})), ({ rows }) =>
    Array.map(rows, (cells) =>
      Array.map(Array.filter(cells, Cell.guards.Record), ({ value: { about } }) => about?._tag ?? "nothing"),
    ),
  );

const figuresOf = (...names: ReadonlyArray<TalliedReport>) =>
  inquiry(
    Effect.gen(function* () {
      const text = yield* written;
      const all = yield* Reports.figures(names);
      return Record.fromIterableWith(all, ({ name, value }) => [name, value._tag === "Nothing" ? "–" : text(value)]);
    }),
  );

const writing = <A, E, R>(effect: (writer: Writer["Service"]) => Effect.Effect<A, E, R>) =>
  operation(Effect.flatMap(Writer, effect));

const noon = DateTime.makeUnsafe("2025-01-15T12:00:00Z");

layer(World.layer, { buildPerTest: true })("Reports about one matter", (test) => {
  test.effect("have what ended and what will end, with the reason and what it brought in a month", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices: { monthly: 1000, annually: 9600 } });
      const { id: ada } = yield* World.addCustomer("Ada");
      const { id: bob } = yield* World.addCustomer("Bob");
      const wished = yield* World.running(ada, plan, { domains: [World.cartDomain("example.com")] });
      const unpaid = yield* World.running(bob, plan, {}, "annually");
      yield* World.running(bob, plan);
      yield* writing((writer) =>
        writer
          .update(tables.services)
          .set({ registeredOn: CalendarDate.make("2024-11-02") })
          .where(eq(tables.services.id, unpaid.id)),
      );

      yield* World.onAccount(
        ada,
        Endings.request(wished.id, { kind: "end_of_period", reason: "Moving", stopDomain: false }),
      );
      // The database writes down by its own clock when it was asked for.
      yield* writing((writer) => writer.update(tables.cancelRequests).set({ createdAt: noon }));
      const asked =
        "Ada | Plan 1 | Jan 15, 2025 | Jan 15, 2025 | Feb 15, 2025 | Customer’s request | Moving | No | USD | $10.00";
      assert.deepStrictEqual(yield* tableOf("leaving"), [asked]);
      assert.deepStrictEqual(yield* recordsIn("leaving"), [["Customer", "Service"]]);

      // Nobody asked for that one, and it was not paid for any more.
      yield* writing((writer) =>
        writer
          .update(tables.services)
          .set({ nextDue: CalendarDate.make("2025-01-02") })
          .where(eq(tables.services.id, unpaid.id)),
      );
      yield* Provisioning.terminate({ customerId: bob, id: unpaid.id }, "asked");
      yield* World.work;
      yield* writing((writer) =>
        writer.update(tables.domains).set({ status: "transferred_away", endedOn: CalendarDate.make("2025-01-10") }),
      );
      const gone = [
        "Bob | Plan 1 | Nov 2, 2024 |  | Jan 15, 2025 | Not paid |  | Yes | USD | $8.00",
        "Ada | example.com | Jan 15, 2025 |  | Jan 10, 2025 | Transferred away |  | Yes | USD | $1.00",
      ];
      assert.deepStrictEqual(yield* tableOf("leaving"), [asked, ...gone]);
      // What is still to end belongs to now, and not to a time that is over.
      const past = { from: CalendarDate.make("2025-01-01"), until: CalendarDate.make("2025-01-14") };
      assert.deepStrictEqual(yield* tableOf("leaving", past), gone.slice(1));
      assert.deepStrictEqual(yield* tableOf("causes"), [
        "Transferred away | 1",
        "Not paid | 1",
        "Customer’s request | 1",
      ]);
      assert.deepStrictEqual(yield* tableOf("churn", { from: CalendarDate.make("2024-11-01") }), [
        "November 2024 | 0 | 0 | ",
        "December 2024 | 1 | 0 | 0%",
        "January 2025 | 1 | 1 | 100%",
      ]);
      assert.deepStrictEqual(yield* figuresOf("leaving", "causes", "churn"), { leaving: "3", causes: "3", churn: "1" });
    }),
  );

  test.effect("know what runs out if nobody does anything about it", () =>
    Effect.gen(function* () {
      const { id: ada } = yield* World.addCustomer("Ada");
      const { id: bob } = yield* World.addCustomer("Bob");
      const names = ["late.com", "off.com", "later.com", "renews.com"];
      const { invoice } = yield* World.order(ada, { domains: Array.map(names, (name) => World.cartDomain(name)) });
      yield* World.pay(invoice, "domains");
      yield* World.work;
      const until = (name: string, day: string, autoRenew = false) =>
        writing((writer) =>
          writer
            .update(tables.domains)
            .set({ expiresOn: CalendarDate.make(day), autoRenew })
            .where(eq(tables.domains.name, HostName.make(name))),
        );
      yield* until("late.com", "2025-01-20");
      yield* until("off.com", "2025-02-14");
      yield* until("later.com", "2025-02-15");
      yield* until("renews.com", "2025-01-20", true);
      yield* writing((writer) =>
        writer.insert(tables.payMethods).values(
          Array.map(["2024-12", "2025-02", "2025-03"] as const, (expires, position) => ({
            customerId: bob,
            gateway: "stripe",
            token: Uint8Array.of(position),
            digest: Uint8Array.of(position),
            label: `Visa ${position}`,
            expires,
            position,
          })),
        ),
      );
      assert.deepStrictEqual(yield* tableOf("expiring"), [
        "Visa 0 | Bob | Card | Dec 31, 2024 |  |  | ",
        "late.com | Ada | Domain | Jan 20, 2025 | No |  | ",
        "off.com | Ada | Domain | Feb 14, 2025 | No |  | ",
        "Visa 1 | Bob | Card | Feb 28, 2025 |  |  | ",
      ]);
      assert.deepStrictEqual(yield* recordsIn("expiring"), [
        ["nothing", "Customer"],
        ["Domain", "Customer"],
        ["Domain", "Customer"],
        ["nothing", "Customer"],
      ]);
    }),
  );

  test.effect("lead to the invoices and payments that the sums are from", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { id: ada } = yield* World.addCustomer("Ada");
      const { id: bob } = yield* World.addCustomer("Bob");
      const { invoice: paid } = yield* World.order(ada, { products: [World.cartProduct(plan)] });
      yield* World.pay(paid, "first");
      const { invoice: late } = yield* World.order(bob, { products: [World.cartProduct(plan)] });
      yield* World.setDay("2025-01-25");
      const { invoice: fresh } = yield* World.order(bob, { products: [World.cartProduct(plan)] });

      const month = { from: World.begin };
      assert.deepStrictEqual(yield* tableOf("payments", month), [
        `Ada | Jan 15, 2025 | ${paid.number} | test | USD | $10.00 | $0.00 | $10.00`,
      ]);
      assert.deepStrictEqual(yield* recordsIn("payments"), [["Customer", "Invoice"]]);
      const [first, second] = yield* tableOf("unpaid_invoices");
      assert.strictEqual(first, `${late.number} | Bob | Jan 15, 2025 | 10 | 0 | USD | $10.00`);
      assert.strictEqual(second, `${fresh.number} | Bob | Jan 25, 2025 |  | 0 | USD | $10.00`);
      assert.deepStrictEqual(yield* tableOf("debtors"), [
        "Bob | USD | $10.00 | $10.00 | $0.00 | $0.00 | $0.00 | $20.00",
      ]);
      assert.deepStrictEqual(yield* figuresOf("income", "aging"), { income: "$10.00", aging: "$20.00" });
    }),
  );

  test.effect("say how long the first reply took by the day of the week, and have every day", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ada");
      const desk = yield* addDepartment("Desk");
      const grace = yield* addAdmin("Grace", [desk]);
      const { id: ticketId } = yield* open(id, desk);
      yield* answer(grace, ticketId, { message: "Done." });
      const days = yield* tableOf("reply_days");
      assert.lengthOf(days, 7);
      assert.strictEqual(days[0], "Monday | 0 | ");
    }),
  );

  test.effect("have one number for each, in the currency of the operator, or none if nothing is known", () =>
    Effect.gen(function* () {
      const yen = CurrencyCode.make("JPY");
      const { id: ada } = yield* World.addCustomer("Ada");
      const { id: aiko } = yield* World.addCustomer("青木 愛子", { currency: yen });
      yield* World.onAccount(ada, Ledger.grant(Amount.Amount.make(500), { _tag: "Adjusted", note: "" }));
      yield* World.onAccount(aiko, Ledger.grant(Amount.Amount.make(1500), { _tag: "Adjusted", note: "" }));
      yield* writing((writer) => writer.update(tables.customers).set({ createdAt: noon }));
      // 150 yen are worth a dollar.
      const known = yield* figuresOf("credit", "customers", "usage", "lifetimes", "top_customers");
      assert.deepStrictEqual(known, {
        credit: "$15.00",
        customers: "2",
        usage: "–",
        lifetimes: "–",
        top_customers: "$0.00",
      });
      // Every report has one, however little there is.
      const all = yield* inquiry(Reports.figures(TalliedReport.literals));
      assert.lengthOf(all, TalliedReport.literals.length);
    }),
  );
});
