import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, DateTime, Effect } from "effect";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { CustomerId } from "#domain/Ids";
import type { ReportName } from "#domain/Reports";
import { TicketNumber } from "#domain/Support";
import { CountryCode } from "#domain/Text";
import { cellText } from "#localization/Cells";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Invoices from "#server/Invoices";
import * as Modules from "#server/Modules";
import { first, inquiry, known, Office, operation } from "#server/Operation";
import * as Reports from "#server/Reports";
import * as Transactions from "#server/Transactions";
import { wordingFor } from "#server/Wording";

import * as World from "../support/world.ts";

const day = (text: string) => CalendarDate.make(text);
const at = (moment: string) => DateTime.makeUnsafe(moment);
const amount = (value: number) => Amount.Amount.make(value);

/** The rows of a report as an English reader sees them. */
const tableOf = (name: ReportName, filter = {}) =>
  inquiry(
    Effect.gen(function* () {
      const { settings } = yield* Office;
      const { rows } = yield* Reports.view(name, filter);
      const modules = yield* Modules.named;
      const wording = wordingFor({ language: "en", timeZone: null, region: CountryCode.make("US") }, settings);
      return Array.map(rows, (cells) =>
        Array.join(
          Array.map(cells, (cell) => cellText(cell, wording, modules)),
          " | ",
        ),
      );
    }),
  );

const address = (country: string) => ({
  country: CountryCode.make(country),
  area: "",
  locality: "Berlin",
  district: "",
  postcode: "10115",
  sortingCode: "",
  lines: ["Invalidenstr. 1"],
});

/** Writes what the database would note by its own clock at another moment. */
const writing = <A, E, R>(effect: (writer: Writer["Service"]) => Effect.Effect<A, E, R>) =>
  operation(Effect.flatMap(Writer, effect));

const placed = (customerId: CustomerId, number: string, createdAt: string) =>
  writing((writer) =>
    known(
      first(
        writer
          .insert(tables.orders)
          .values({ customerId, number, total: amount(0), placedOn: World.begin, createdAt: at(createdAt) })
          .returning(),
      ),
    ),
  );

const paid = (customerId: CustomerId, paidOn: string, value: number, fee = 0) =>
  writing((writer) =>
    writer.insert(tables.transactions).values({
      customerId,
      gateway: "stripe",
      reference: `${paidOn} ${value}`,
      amount: amount(value),
      fee: amount(fee),
      paidOn: day(paidOn),
    }),
  );

layer(World.layer, { buildPerTest: true })("Reports of what is to come and what was", (test) => {
  test.effect("expect what renews by the month in which it is due, without what is to end", () =>
    Effect.gen(function* () {
      const { id: ada } = yield* World.addCustomer("Ada");
      const monthly = yield* World.addProduct({ prices: { monthly: 1000 } });
      // The domain is due again in a year, which is after the twelve months.
      yield* World.running(ada, monthly, { domains: [World.cartDomain("example.com")] });
      const { id: grace } = yield* World.addCustomer("Grace");
      const quarterly = yield* World.addProduct({ prices: { quarterly: 3000 } });
      const ending = yield* World.running(grace, quarterly, {}, "quarterly");
      yield* writing((writer) =>
        writer.insert(tables.cancelRequests).values({ serviceId: ending.id, kind: "end_of_period", reason: "" }),
      );
      const months = ["February", "March", "April", "May", "June", "July", "August", "September", "October"];
      assert.deepStrictEqual(yield* tableOf("forecast"), [
        ...Array.map(months, (month) => `${month} 2025 | USD | 1 | $10.00`),
        "November 2025 | USD | 1 | $10.00",
        "December 2025 | USD | 1 | $10.00",
      ]);
    }),
  );

  test.effect("put each month beside the same month a year before", () =>
    Effect.gen(function* () {
      const { id: ada } = yield* World.addCustomer("Ada", { createdAt: at("2025-01-10T12:00:00Z") });
      const { id: bob } = yield* World.addCustomer("Bob", { createdAt: at("2024-01-20T12:00:00Z") });
      yield* World.addCustomer("Cleo", { createdAt: at("2024-02-03T12:00:00Z") });
      yield* paid(ada, "2025-01-12", 1000, 30);
      yield* paid(bob, "2024-01-25", 400);
      // Long before, and not in the report.
      yield* paid(bob, "2023-01-25", 900);
      yield* placed(ada, "1", "2025-01-12T12:00:00Z");
      yield* placed(bob, "2", "2024-01-21T12:00:00Z");
      assert.deepStrictEqual(yield* tableOf("year_on_year", { from: day("2025-01-01"), until: day("2025-02-28") }), [
        "January 2025 | USD | $9.70 | $4.00 | 1 | 1 | 1 | 1",
        "February 2025 | USD | $0.00 | $0.00 | 0 | 1 | 0 | 0",
      ]);
    }),
  );

  test.effect("count the work of each day", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ada", { address: address("DE") });
      const raised = (draft: boolean) =>
        World.onAccount(
          id,
          Invoices.raise({
            lines: [{ kind: "manual", description: "Work", amount: amount(500), taxable: false }],
            due: World.begin,
            draft,
          }),
        );
      const invoice = yield* raised(false);
      yield* raised(true);
      yield* World.onAccount(
        id,
        Transactions.receive({
          amount: Amount.Positive.make(500),
          asCredit: false,
          invoices: [invoice.id],
          reference: "t1",
          paidOn: World.begin,
          gateway: "Bank",
          fee: Amount.zero,
          note: "",
        }),
      );
      const order = yield* placed(id, "1", "2025-01-14T12:00:00Z");
      yield* writing((writer) =>
        Effect.gen(function* () {
          yield* writer.insert(tables.activities).values({
            actor: "system",
            customerId: id,
            activity: { _tag: "OrderAccepted", orderId: order.id, order: order.number },
            createdAt: at("2025-01-15T09:00:00Z"),
          });
          const department = yield* known(
            first(
              writer
                .insert(tables.departments)
                .values({ name: { en: "Help" } })
                .returning(),
            ),
          );
          const opened = at("2025-01-14T12:00:00Z");
          const ticket = yield* known(
            first(
              writer
                .insert(tables.tickets)
                .values({
                  number: TicketNumber.make("ABCD2345"),
                  departmentId: department.id,
                  customerId: id,
                  copies: [],
                  language: "en",
                  subject: "Help",
                  lastReplyAt: opened,
                  createdAt: opened,
                })
                .returning(),
            ),
          );
          // Two answers to one ticket on one day are one ticket answered; a note is none.
          yield* writer.insert(tables.ticketReplies).values([
            { ticketId: ticket.id, author: "customer", message: "Help", createdAt: opened },
            {
              ticketId: ticket.id,
              author: "staff",
              internal: true,
              message: "Hm",
              createdAt: at("2025-01-15T08:00:00Z"),
            },
            { ticketId: ticket.id, author: "staff", message: "Soon", createdAt: at("2025-01-15T09:00:00Z") },
            { ticketId: ticket.id, author: "staff", message: "Done", createdAt: at("2025-01-15T10:00:00Z") },
          ]);
        }),
      );
      assert.deepStrictEqual(yield* tableOf("daily", { from: day("2025-01-14"), until: day("2025-01-15") }), [
        "Jan 14, 2025 | 1 | 0 | 0 | 0 | 1 | 0 | 0",
        "Jan 15, 2025 | 0 | 1 | 1 | 1 | 0 | 1 | 0",
      ]);
    }),
  );

  test.effect("count customers by country, and how long services and domains live", () =>
    Effect.gen(function* () {
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { id: ada } = yield* World.addCustomer("Ada", { address: address("DE") });
      yield* World.running(ada, product, { domains: [World.cartDomain("example.com")] });
      const { id: bob } = yield* World.addCustomer("Bob", { address: address("DE") });
      const ended = yield* World.running(bob, product);
      yield* World.addCustomer("Cleo", { address: address("FR") });
      yield* World.addCustomer("Dan", { address: address("FR"), status: "closed" });
      yield* World.addCustomer("Eve");
      yield* writing((writer) =>
        writer
          .update(tables.services)
          .set({ status: "terminated", registeredOn: day("2024-10-15"), terminatedOn: day("2025-01-15") })
          .where(eq(tables.services.id, ended.id)),
      );
      assert.deepStrictEqual(yield* tableOf("countries"), ["Germany | 2 | 1", "France | 1 | 0", " | 1 | 0"]);
      // Ada's service lived since today, and Bob's for three months.
      assert.deepStrictEqual(yield* tableOf("lifetimes"), [
        "Product | Plan 1 | Monthly | 1 | 1 | 1.5",
        "Domain | .com |  | 1 | 0 | 0",
      ]);
    }),
  );
});
