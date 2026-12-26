import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, DateTime, Effect, Redacted } from "effect";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { FieldInput } from "#domain/CustomFields";
import { agree } from "#domain/Discount";
import type { CustomerId, ProductId, ServiceId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import type { ReportName } from "#domain/Reports";
import { TicketNumber } from "#domain/Support";
import { CountryCode, HostName } from "#domain/Text";
import { cellText } from "#localization/Cells";
import * as CustomFields from "#server/CustomFields";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Domains from "#server/Domains";
import * as Erasure from "#server/Erasure";
import * as Invoices from "#server/Invoices";
import * as Modules from "#server/Modules";
import { first, inquiry, known, Office, operation } from "#server/Operation";
import * as Reports from "#server/Reports";
import * as Services from "#server/Services";
import * as Transactions from "#server/Transactions";
import { wordingFor } from "#server/Wording";

import * as World from "../support/world.ts";

const day = (text: string) => CalendarDate.make(text);
const at = (moment: string) => DateTime.makeUnsafe(moment);
const amount = (value: number) => Amount.Amount.make(value);

/** The rows of a report as a reader sees them, in English unless another language is named. */
const tableOf = (name: ReportName, filter = {}, language: Language = "en") =>
  inquiry(
    Effect.gen(function* () {
      const { settings } = yield* Office;
      const { rows } = yield* Reports.view(name, filter);
      const modules = yield* Modules.named;
      const wording = wordingFor({ language, timeZone: null, region: CountryCode.make("US") }, settings);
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

const statusOf = (id: ServiceId, values: Partial<typeof tables.services.$inferInsert>) =>
  writing((writer) => writer.update(tables.services).set(values).where(eq(tables.services.id, id)));

/** A product in a cart together with one of an add-on. */
const withAddon = (product: ProductId, addon: ProductId) => ({
  ...World.cartProduct(product),
  addons: [{ productId: addon, quantity: 1 }],
});

/** The one service of a customer that waits to be set up. */
const idOfPending = (customerId: CustomerId) =>
  Database.use(({ read }) =>
    Effect.map(
      known(read.query.services.findFirst({ where: { customerId, status: "pending" }, columns: { id: true } })),
      ({ id }) => id,
    ),
  );

/** A domain that was registered on a day for some years, and expires on another. */
const registered = (customerId: CustomerId, name: string, years: number, from: string, expiresOn: string) =>
  writing((writer) =>
    Effect.map(
      known(
        first(
          writer
            .insert(tables.domains)
            .values({
              customerId,
              name: HostName.make(name),
              kind: "register",
              status: "active",
              years,
              firstAmount: amount(1000),
              recurringAmount: agree(amount(1000)),
              registeredOn: day(from),
              expiresOn: day(expiresOn),
              nextDue: day(expiresOn),
              nextInvoice: day(expiresOn),
              registrant: World.registrant,
              nameservers: [],
            })
            .returning({ id: tables.domains.id }),
        ),
      ),
      ({ id }) => id,
    ),
  );

const joined = (name: string, on: string) => World.addCustomer(name, { createdAt: at(`${on}T12:00:00Z`) });

/** How customers found the operator. A choice without texts is known by its value. */
const ways: FieldInput["shape"] = {
  _tag: "Choice",
  choices: [
    { value: "search", text: { en: "Search engine", de: "Suchmaschine" } },
    { value: "friend", text: { en: "A friend", de: "Bekannte" } },
    { value: "fair", text: {} },
  ],
};

const answered = (id: CustomerId, value: string) =>
  World.onAccount(
    id,
    CustomFields.answer({ _tag: "Customer", customerId: id }, { found_us: Redacted.make(value) }, "staff"),
  );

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
        writer
          .insert(tables.cancelRequests)
          .values({ serviceId: ending.id, askedBy: "customer", endsOn: CalendarDate.make("2025-04-15"), reason: "" }),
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
          notify: false,
          invoices: World.sharing([invoice.id]),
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
                  source: "web",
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

  test.effect("count customers by country with the services that run, without add-ons", () =>
    Effect.gen(function* () {
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const addon = yield* World.addAddon(product, 100, 0);
      const { id: ada } = yield* World.addCustomer("Ada", { address: address("DE") });
      yield* World.running(ada, product, { products: [withAddon(product, addon)] });
      const suspended = yield* World.running(ada, product);
      const { id: bob } = yield* World.addCustomer("Bob", { address: address("DE") });
      const terminated = yield* World.running(bob, product);
      const { id: cleo } = yield* World.addCustomer("Cleo", { address: address("FR") });
      const completed = yield* World.running(cleo, product);
      // What still runs in an account that is closed is not counted either.
      const { id: dan } = yield* World.addCustomer("Dan", { address: address("FR") });
      yield* World.running(dan, product);
      yield* writing((writer) =>
        writer
          .update(tables.customers)
          .set({ status: "closed", closing: World.closed })
          .where(eq(tables.customers.id, dan)),
      );
      // Nor is one that was erased, of which no place is known.
      const { id: gus } = yield* World.addCustomer("Gus", { address: address("FR") });
      yield* World.onAccount(gus, Erasure.erase(true));
      const { id: fay } = yield* World.addCustomer("Fay", { address: address("JP") });
      yield* World.order(fay, { products: [World.cartProduct(product)] });
      yield* World.addCustomer("Eve");
      yield* statusOf(suspended.id, { status: "suspended" });
      yield* statusOf(terminated.id, { status: "terminated", terminatedOn: World.begin });
      yield* statusOf(completed.id, { status: "completed" });
      assert.deepStrictEqual(yield* tableOf("countries"), [
        "Germany | 2 | 1 | 1",
        "France | 1 | 1 | 1",
        "Japan | 1 | 0 | 0",
        " | 1 | 0 | 0",
      ]);
    }),
  );

  test.effect("tell how long services, add-ons and domains lived that ended, and how many still live", () =>
    Effect.gen(function* () {
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const addon = yield* World.addAddon(product, 100, 0);
      const { id: ada } = yield* World.addCustomer("Ada");
      yield* World.running(ada, product, {
        products: [withAddon(product, addon)],
        domains: [World.cartDomain("example.com")],
      });
      const ended = (from: string, status: "terminated" | "cancelled", products = [World.cartProduct(product)]) =>
        Effect.gen(function* () {
          const { id } = yield* World.addCustomer();
          const service = yield* World.running(id, product, { products });
          yield* statusOf(service.id, { status, registeredOn: day(from), terminatedOn: World.begin });
          return service;
        });
      // Three months, six months and a year. The add-on of the first ended after a month.
      const { id: short } = yield* ended("2024-10-15", "terminated", [withAddon(product, addon)]);
      yield* ended("2024-07-15", "cancelled");
      yield* ended("2024-01-15", "terminated");
      yield* writing((writer) =>
        writer
          .update(tables.services)
          .set({ status: "terminated", registeredOn: day("2024-12-15"), terminatedOn: World.begin })
          .where(eq(tables.services.parentId, short)),
      );
      // An order that is never paid never runs, and its service has no day on which it stopped.
      const { id: dan } = yield* World.addCustomer("Dan");
      yield* World.order(dan, { products: [World.cartProduct(product)] });
      const never = yield* World.onAccount(
        dan,
        Effect.gen(function* () {
          const pending = yield* Services.serviceFrom(yield* idOfPending(dan));
          yield* Services.ended(pending);
          return pending.id;
        }),
      );
      World.isWith(yield* World.serviceNow(never), { status: "cancelled", terminatedOn: null });
      // A domain lives until it expires, or until the day on which it went away before.
      yield* operation(World.addExtension(".org", { registrar: "namesilo" }));
      yield* operation(World.addExtension(".net", { registrar: "namesilo" }));
      const expired = yield* registered(ada, "example.org", 1, "2023-01-15", "2024-01-15");
      yield* writing((writer) =>
        writer
          .update(tables.domains)
          .set({ status: "expired", endedOn: day("2024-03-01") })
          .where(eq(tables.domains.id, expired)),
      );
      const moved = yield* registered(ada, "example.net", 2, "2024-07-15", "2026-07-15");
      yield* World.onAccount(
        ada,
        Effect.flatMap(Domains.domainFrom(moved), (domain) => Domains.ended(domain, "transferred_away")),
      );
      World.isWith(yield* World.domainNow(moved), { status: "transferred_away", endedOn: World.begin });
      assert.deepStrictEqual(yield* tableOf("lifetimes"), [
        "Product | Plan 1 | Monthly | 1 | 3 | 7 | 6",
        "Add-on | Backups | Monthly | 1 | 1 | 1 | 1",
        "Domain | .com | Yearly | 1 | 0 |  | ",
        "Domain | .net | Every 2 years | 0 | 1 | 6 | 6",
        "Domain | .org | Yearly | 0 | 1 | 12 | 12",
      ]);
    }),
  );

  test.effect("count where customers come from, month by month, in the words of the reader", () =>
    Effect.gen(function* () {
      const report = { from: day("2024-12-01"), until: day("2025-01-31") };
      const { id: ada } = yield* joined("Ada", "2025-01-10");
      const { id: bob } = yield* joined("Bob", "2025-01-12");
      const { id: cleo } = yield* joined("Cleo", "2025-01-14");
      yield* joined("Dan", "2025-01-20");
      const { id: eve } = yield* joined("Eve", "2024-12-20");
      const { id: fay } = yield* joined("Fay", "2025-01-21");
      // Nobody is asked yet.
      assert.deepStrictEqual(yield* tableOf("origins", report), []);
      yield* World.addField({ _tag: "Customers" }, "found_us", { shape: ways, origin: true });
      yield* answered(ada, "search");
      yield* answered(bob, "search");
      yield* answered(cleo, "friend");
      yield* answered(eve, "friend");
      yield* answered(fay, "fair");
      // Whoever was erased has answered, and nobody knows what any more.
      const { id: gus } = yield* joined("Gus", "2025-01-22");
      yield* answered(gus, "friend");
      yield* World.onAccount(gus, Erasure.erase(true));
      assert.deepStrictEqual(yield* tableOf("origins", report), [
        "December 2024 | A friend | 1",
        "January 2025 | Search engine | 2",
        "January 2025 | A friend | 1",
        "January 2025 | fair | 1",
        "January 2025 | No answer | 1",
      ]);
      assert.deepStrictEqual(yield* tableOf("origins", report, "de"), [
        "Dezember 2024 | Bekannte | 1",
        "Januar 2025 | Suchmaschine | 2",
        "Januar 2025 | Bekannte | 1",
        "Januar 2025 | fair | 1",
        "Januar 2025 | Keine Antwort | 1",
      ]);
    }),
  );
});
