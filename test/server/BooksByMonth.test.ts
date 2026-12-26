/** The books month by month, and what of them an accountant has. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Stream, String, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { stateOf } from "#domain/Books";
import { CalendarDate } from "#domain/CalendarDate";
import type { BooksHandoverId, CustomerId } from "#domain/Ids";
import type { TransactionEdit } from "#domain/Payments";
import { Rate } from "#domain/Rate";
import type { Settings } from "#domain/Settings";
import { spanOfMonth } from "#domain/Spans";
import { CountryCode } from "#domain/Text";
import * as BooksByMonth from "#server/BooksByMonth";
import * as Invoices from "#server/Invoices";
import * as Journal from "#server/Journal";
import { inquiry, operation } from "#server/Operation";
import * as Payments from "#server/Payments";
import * as TaxRules from "#server/TaxRules";
import * as Transactions from "#server/Transactions";

import * as Desk from "../support/desk.ts";
import { addressIn } from "../support/places.ts";
import * as World from "../support/world.ts";

const accounts: NonNullable<(typeof Settings.Encoded)["bookAccounts"]> = {
  receivable: "1400",
  credit: "1718",
  revenue: [{ rate: 19_000, account: "8400" }],
  untaxed: "8200",
  reverseCharge: "8338",
  tax: "1776",
  money: { stripe: "1360" },
  elsewhere: "1000",
  noted: "1590",
  fees: "4970",
  grants: "4900",
};
const january = "2025-01";
const reader = { language: "en", timeZone: null } as const;

/** An invoice of the day that it is. */
const invoiced = (id: CustomerId, value: number, taxable = false) =>
  World.onAccount(
    id,
    Invoices.raise({
      lines: [{ kind: "manual", description: "Work", amount: Amount.Amount.make(value), taxable }],
      due: World.begin,
    }),
  );

const viewed = inquiry(BooksByMonth.view(january));
const listed = (only?: "open") =>
  inquiry(BooksByMonth.entries(january, only === undefined ? {} : { only }, reader)).pipe(
    Effect.map(({ entries }) => Array.map(entries, Struct.get("document"))),
  );
const fileOf = (part?: BooksHandoverId | "open") =>
  inquiry(
    Effect.flatMap(
      Journal.journal({ ...spanOfMonth(january), ...(part === undefined ? {} : { part }) }, reader),
      ({ content }) => Stream.mkString(Stream.decodeText(content)),
    ),
  );
/** The documents that a file has a posting of. */
const inFile = (part?: BooksHandoverId | "open") =>
  Effect.map(fileOf(part), (text) =>
    Array.dedupe(
      Array.map(Array.drop(Array.filter(String.split(text, "\r\n"), String.isNonEmpty), 1), (row) => {
        const [, document = ""] = String.split(row, ",");
        return document;
      }),
    ),
  );

const handOver = operation(BooksByMonth.handOver(january));

layer(World.layer, { buildPerTest: true })("The books by month", (test) => {
  test.effect("know which entries came after the month was handed over, and have a file of these alone", () =>
    Effect.gen(function* () {
      yield* World.setRules({ bookAccounts: accounts });
      const ada = yield* Desk.addAdmin("Ada");
      const { id } = yield* World.addCustomer();
      const invoice = yield* invoiced(id, 1000);
      yield* World.pay(invoice, "pi_1");
      const { number } = yield* World.invoiceNow(invoice.id);
      World.isWith(yield* Effect.flip(handOver), { rule: "books_month_running" });
      assert.strictEqual(stateOf(yield* viewed, World.begin), "running");

      yield* World.setDay("2025-02-03");
      World.isWith(yield* viewed, { entries: 2, open: 2, handedAt: null, handovers: [] });
      const handover = yield* handOver.pipe(Desk.asAdmin(ada));
      World.isWith(yield* viewed, { entries: 2, open: 0 });
      World.isWith((yield* viewed).handovers[0], { id: handover, admin: "Ada", entries: 2 });
      World.isWith(yield* Effect.flip(handOver), { rule: "books_nothing_open" });

      // A transfer of January is found on the account in February.
      const late = yield* invoiced(id, 500);
      yield* World.onAccount(
        id,
        Transactions.receive({
          paidOn: CalendarDate.make("2025-01-31"),
          gateway: "Bank",
          reference: "late",
          amount: Amount.Positive.make(500),
          fee: Amount.zero,
          note: "",
          invoices: World.sharing([late.id]),
          asCredit: false,
          notify: false,
        }),
      ).pipe(Desk.asAdmin(ada));
      assert.deepStrictEqual(yield* listed(), ["late", "pi_1", number]);
      assert.deepStrictEqual(yield* listed("open"), ["late"]);
      assert.deepStrictEqual(yield* inFile("open"), ["late"]);
      assert.deepStrictEqual(yield* inFile(handover), [number, "pi_1"]);
      const months = (yield* inquiry(BooksByMonth.year({}))).months;
      assert.deepStrictEqual(Array.map(months, Struct.pick(["month", "entries", "open"])), [
        { month: "2025-02", entries: 1, open: 1 },
        { month: january, entries: 3, open: 1 },
      ]);

      // What the accountant has can only be taken out of the books, which is a later entry of the same day.
      yield* operation(BooksByMonth.handOver(january)).pipe(Desk.asAdmin(ada));
      const money = yield* inquiry(Transactions.list({ search: "late" }));
      const [entered] = money.entries;
      assert(entered !== undefined);
      const { fee, gateway, paidOn } = entered;
      const edit = (values: Partial<TransactionEdit>) =>
        World.onAccount(
          id,
          Transactions.edit(entered.id, { fee: fee.amount, gateway, paidOn, reference: "late", note: "", ...values }),
        ).pipe(Desk.asAdmin(ada));
      World.isWith(yield* inquiry(Transactions.view(entered.id)), { isEditable: false });
      World.isWith(yield* Effect.flip(edit({ paidOn: CalendarDate.make("2025-01-30") })), {
        rule: "payment_handed_over",
      });
      yield* edit({ note: "Found on the statement" });
      yield* Payments.strike(entered.id).pipe(Desk.asAdmin(ada));
      World.isWith(yield* viewed, { entries: 4, open: 1 });

      yield* Effect.forEach((yield* viewed).handovers, ({ id: each }) => operation(BooksByMonth.takeBack(each))).pipe(
        Desk.asAdmin(ada),
      );
      World.isWith(yield* viewed, { entries: 4, open: 4, handedAt: null, handovers: [] });
    }),
  );

  test.effect("cannot be handed over as long as a rate has no account, and keep the accounts that they had", () =>
    Effect.gen(function* () {
      yield* World.setRules({
        bookAccounts: { ...accounts, revenue: [] },
        taxes: true,
        companyAddress: addressIn("DE"),
      });
      yield* operation(
        TaxRules.add({
          level: 1,
          name: { en: "VAT" },
          country: CountryCode.make("DE"),
          area: null,
          rate: Rate.make(19_000),
          follows: false,
        }),
      );
      const { id } = yield* World.addCustomer("Jonas", { address: addressIn("DE") });
      const invoice = yield* invoiced(id, 1000, true);
      yield* World.pay(invoice, "pi_1");
      const { number } = yield* World.invoiceNow(invoice.id);
      yield* World.setDay("2025-02-03");
      World.isWith(yield* viewed, { unplaced: [{ rate: 19_000, country: "DE", entries: 1 }] });
      const { entries } = yield* inquiry(BooksByMonth.entries(january, {}, reader));
      const taxed = Array.filter(entries, ({ document }) => document === number);
      assert.lengthOf(taxed, 1);
      World.isWith(taxed[0], { postings: [] });
      World.isWith(yield* Effect.flip(handOver), { rule: "books_rate_without_account" });
      World.isWith(yield* viewed, { open: 2, handovers: [] });

      const settle = (account: string) =>
        World.setRules({ bookAccounts: { ...accounts, revenue: [{ rate: 19_000, account }] } });
      yield* settle("8400");
      const handover = yield* handOver;
      yield* settle("8401");
      assert.include(yield* fileOf(handover), ",8400,");
      assert.include(yield* fileOf(), ",8401,");
    }),
  );
});
