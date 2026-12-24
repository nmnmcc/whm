import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, DateTime, Effect, Stream, String, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { CustomerId, InvoiceId } from "#domain/Ids";
import * as Rate from "#domain/Rate";
import { ReportName, reports } from "#domain/Reports";
import { TicketNumber } from "#domain/Support";
import * as Tax from "#domain/Tax";
import { CountryCode, CurrencyCode, Tag } from "#domain/Text";
import type { TicketStatusId } from "#domain/TicketStatus";
import type { Translated } from "#domain/Translated";
import { cellText } from "#localization/Cells";
import * as Corrections from "#server/Corrections";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Ledger from "#server/Ledger";
import * as Modules from "#server/Modules";
import { first, inquiry, known, Office, operation } from "#server/Operation";
import * as Provisioning from "#server/Provisioning";
import * as Reports from "#server/Reports";
import { wordingFor } from "#server/Wording";

import { addAdmin, addDepartment, addStatus, answer, open } from "../support/desk.ts";
import * as World from "../support/world.ts";

const yen = CurrencyCode.make("JPY");
const amount = (value: number) => Amount.Amount.make(value);
const reader = { language: "en", timeZone: null } as const;

const party = { name: "", company: "", taxId: "", country: null, address: [] };
const untaxed: Tax.Policy = {
  tax1: { name: {}, rate: Rate.zero },
  tax2: { name: {}, rate: Rate.zero },
  compound: false,
  inclusive: false,
  perLine: false,
  reverseCharge: false,
};

const buyerIn = (country: string, taxId = "", company = "") => ({
  ...party,
  name: "Ada",
  company,
  taxId,
  country: CountryCode.make(country),
});

const line = (value: number, taxable = true): Tax.Line => ({ amount: amount(value), taxable });

/** Enters money that an invoice got as a whole. */
const book = Effect.fnUntraced(function* (values: typeof tables.transactions.$inferInsert, invoiceId: InvoiceId) {
  const writer = yield* Writer;
  const { amount: got, id } = yield* known(first(writer.insert(tables.transactions).values(values).returning()));
  yield* writer.insert(tables.allocations).values({ transactionId: id, invoiceId, amount: got });
  return id;
});

/** Writes an invoice into the books, which was paid as a whole if it was. */
const invoiced = (
  customerId: CustomerId,
  lines: ReadonlyArray<Tax.Line>,
  {
    buyer = party,
    dueOn = World.begin,
    paidOn,
    policy = untaxed,
  }: {
    readonly buyer?: typeof tables.invoices.$inferInsert.buyer;
    readonly dueOn?: CalendarDate;
    readonly paidOn?: CalendarDate;
    readonly policy?: Tax.Policy;
  } = {},
) =>
  operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const totals = Tax.compute(policy, lines);
      const number = `INV-${yield* writer.$count(tables.invoices)}`;
      const { id } = yield* known(
        first(
          writer
            .insert(tables.invoices)
            .values({
              customerId,
              owed: true,
              status: "draft",
              issuedOn: World.begin,
              dueOn,
              language: "en",
              seller: party,
              buyer,
              ...totals,
              tax1Name: policy.tax1.name,
              tax2Name: policy.tax2.name,
              tax1Rate: policy.tax1.rate,
              tax2Rate: policy.tax2.rate,
              taxCompound: policy.compound,
              taxInclusive: policy.inclusive,
              groupsLines: true,
              taxPerLine: policy.perLine,
              reverseCharge: policy.reverseCharge,
            })
            .returning(),
        ),
      );
      yield* writer
        .insert(tables.invoiceItems)
        .values(Array.map(lines, (each) => ({ ...each, invoiceId: id, kind: "manual" as const, description: "Work" })));
      yield* writer
        .update(tables.invoices)
        .set({ status: "unpaid", number, dueAsIssued: dueOn })
        .where(eq(tables.invoices.id, id));
      if (paidOn !== undefined) {
        yield* book(
          {
            customerId,
            gateway: "stripe",
            reference: number,
            amount: totals.total,
            paidOn,
          },
          id,
        );
        yield* writer.update(tables.invoices).set({ status: "paid", paidOn }).where(eq(tables.invoices.id, id));
      }
      return id;
    }),
  );

/** Books money that moved on some day. */
const moved = (invoiceId: InvoiceId, on: string, value: number, fee = 0, at = `${on}T00:00:00Z`) =>
  operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const { customerId } = yield* known(writer.query.invoices.findFirst({ where: { id: invoiceId } }));
      const values = {
        customerId,
        gateway: "stripe",
        paidOn: CalendarDate.make(on),
        createdAt: DateTime.makeUnsafe(at),
      };
      const reference = `${yield* writer.$count(tables.transactions)}`;
      const paid = yield* book({ ...values, reference, amount: amount(Math.abs(value)), fee: amount(fee) }, invoiceId);
      if (value > 0) return;
      // What is paid back was paid before.
      yield* book({ ...values, reference: `back ${reference}`, amount: amount(value), refundOf: paid }, invoiceId);
    }),
  );

/** The rows of a report as an English reader sees them. */
const tableOf = (name: ReportName, filter = {}) =>
  inquiry(
    Effect.gen(function* () {
      const { settings } = yield* Office;
      const { rows } = yield* Reports.view(name, filter);
      const modules = yield* Modules.named;
      const wording = wordingFor({ ...reader, region: CountryCode.make("US") }, settings);
      return Array.map(rows, (cells) =>
        Array.join(
          Array.map(cells, (cell) => cellText(cell, wording, modules)),
          " | ",
        ),
      );
    }),
  );

const fileOf = (name: ReportName, reads: Parameters<typeof Reports.file>[2]) =>
  inquiry(
    Effect.gen(function* () {
      const { content } = yield* Reports.file(name, {}, reads);
      // The mark at the beginning is a part of it.
      return new TextDecoder("utf-8", { ignoreBOM: true }).decode(yield* Stream.mkUint8Array(content));
    }),
  );

layer(World.layer, { buildPerTest: true })("Reports", (test) => {
  test.effect("show income in the months of the operator, each currency by itself, and months without any", () =>
    Effect.gen(function* () {
      yield* World.setRules({ timeZone: "Asia/Tokyo" });
      const { id: ada } = yield* World.addCustomer();
      const { id: aiko } = yield* World.addCustomer("青木 愛子", { currency: yen });
      const [dollars, yens] = [yield* invoiced(ada, [line(1_000_000)]), yield* invoiced(aiko, [line(1_000_000)])];
      yield* moved(dollars, "2024-10-31", 1000, 30);
      yield* moved(dollars, "2024-11-01", 2000);
      yield* moved(yens, "2025-01-15", 500);
      yield* moved(yens, "2025-01-15", -300);
      // Outside of the period.
      yield* moved(yens, "2025-02-01", 9999);

      const period = { from: CalendarDate.make("2024-10-01"), until: CalendarDate.make("2025-01-31") };
      assert.deepStrictEqual(yield* tableOf("income", period), [
        "October 2024 | JPY | 0 | ¥0 | ¥0 | ¥0 | ¥0",
        "October 2024 | USD | 1 | $10.00 | $0.00 | $0.30 | $9.70",
        "November 2024 | JPY | 0 | ¥0 | ¥0 | ¥0 | ¥0",
        "November 2024 | USD | 1 | $20.00 | $0.00 | $0.00 | $20.00",
        "December 2024 | JPY | 0 | ¥0 | ¥0 | ¥0 | ¥0",
        "December 2024 | USD | 0 | $0.00 | $0.00 | $0.00 | $0.00",
        "January 2025 | JPY | 2 | ¥800 | ¥300 | ¥0 | ¥500",
        "January 2025 | USD | 0 | $0.00 | $0.00 | $0.00 | $0.00",
      ]);
      assert.deepStrictEqual(yield* tableOf("gateways", period), [
        "Stripe | JPY | 2 | ¥800 | ¥300 | ¥0 | ¥500",
        "Stripe | USD | 2 | $30.00 | $0.00 | $0.30 | $29.70",
      ]);
      const turned = { from: period.until, until: period.from };
      assert.deepStrictEqual(yield* tableOf("gateways", turned), yield* tableOf("gateways", period));
      // 30 dollars are worth more than 500 yen at 150 yen for a dollar.
      assert.deepStrictEqual(yield* tableOf("top_customers", period), [
        "Ada Lovelace | customer0@example.com | USD | 2 | $30.00",
        "青木 愛子 | customer1@example.com | JPY | 2 | ¥500",
      ]);
    }),
  );

  test.effect("tell the income beside that of the time before, converted only for the total", () =>
    Effect.gen(function* () {
      const { id: ada } = yield* World.addCustomer();
      const { id: aiko } = yield* World.addCustomer("青木 愛子", { currency: yen });
      const [dollars, yens] = [yield* invoiced(ada, [line(1_000_000)]), yield* invoiced(aiko, [line(1_000_000)])];
      yield* moved(dollars, "2025-01-15", 1000);
      yield* moved(dollars, "2025-01-01", 200);
      // It is noon. Of the last day before counts what had come in by then.
      yield* moved(yens, "2025-01-14", 300, 0, "2025-01-14T11:59:00Z");
      yield* moved(yens, "2025-01-14", 900, 0, "2025-01-14T12:01:00Z");
      yield* moved(yens, "2024-12-10", 1500);
      yield* moved(dollars, "2024-12-15", 700, 0, "2024-12-15T12:01:00Z");
      yield* moved(dollars, "2024-12-31", 5000);
      yield* moved(dollars, "2024-01-02", 90);
      const income = yield* inquiry(Reports.income);
      const inYen = (value: number) => ({ amount: amount(value), currency: { code: yen, decimals: 0 } });
      assert.deepStrictEqual(income, {
        total: {
          today: { now: World.dollars(1000), before: World.dollars(200) },
          month: { now: World.dollars(2000), before: World.dollars(1000) },
          year: { now: World.dollars(2000), before: World.dollars(90) },
        },
        isConverted: true,
        currencies: [
          {
            today: { now: inYen(0), before: inYen(300) },
            month: { now: inYen(1200), before: inYen(1500) },
            year: { now: inYen(1200), before: inYen(0) },
          },
          {
            today: { now: World.dollars(1000), before: World.dollars(0) },
            month: { now: World.dollars(1200), before: World.dollars(0) },
            year: { now: World.dollars(1200), before: World.dollars(90) },
          },
        ],
      });
    }),
  );

  test.effect("sort what is unpaid by how late it is", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const due = (dueOn: string, total: number) => invoiced(id, [line(total)], { dueOn: CalendarDate.make(dueOn) });
      yield* due("2025-01-15", 1);
      yield* due("2025-01-14", 10);
      yield* due("2024-12-16", 20);
      yield* due("2024-12-15", 300);
      yield* due("2024-10-16", 4000);
      assert.deepStrictEqual(yield* tableOf("aging"), [
        "Not due | USD | 1 | $0.01",
        "1–30 days | USD | 2 | $0.30",
        "31–60 days | USD | 1 | $3.00",
        "61–90 days | USD | 0 | $0.00",
        "Over 90 days | USD | 1 | $40.00",
      ]);
      World.isWith(yield* inquiry(Reports.overview), { overdueInvoices: 4, activeCustomers: 1, activeServices: 0 });
    }),
  );

  test.effect("say on which amount each tax was charged", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const paidOn = CalendarDate.make("2025-01-10");
      const policy = {
        tax1: { name: { en: "GST" }, rate: Rate.Rate.make(5000) },
        tax2: { name: { en: "PST" }, rate: Rate.Rate.make(10_000) },
        compound: false,
        inclusive: false,
        perLine: false,
        reverseCharge: false,
      };
      yield* invoiced(id, [line(1000), line(400, false)], { paidOn, policy: { ...policy, compound: true } });
      yield* invoiced(id, [line(1150)], { paidOn, policy: { ...policy, inclusive: true } });
      yield* invoiced(id, [line(700, false)], { paidOn, policy });
      yield* invoiced(id, [line(9999)], { policy });
      assert.deepStrictEqual(yield* tableOf("taxes"), [
        "January 2025 | GST | 5% | USD | 2 | $20.00 | $1.00",
        "January 2025 | PST | 10% | USD | 2 | $20.50 | $2.05",
      ]);
    }),
  );

  test.effect("count what corrects an invoice on its own day, and leave the months before as they were", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const policy = { ...untaxed, tax1: { name: { en: "VAT" }, rate: Rate.Rate.make(20_000) } };
      const paidOn = CalendarDate.make("2025-01-10");
      const paid = yield* invoiced(id, [line(1000), line(500, false)], { paidOn, policy });
      const unpaid = yield* invoiced(id, [line(3000)], { policy });
      const credit = (invoiceId: InvoiceId, value: number) =>
        World.onAccount(
          id,
          Effect.gen(function* () {
            const invoice = yield* Ledger.invoiceOf(invoiceId);
            const item = yield* known(Effect.succeed(invoice.items[0]));
            yield* Corrections.credit(invoice, [{ item, amount: amount(value) }], "Mistake", "withdrawn");
            yield* Ledger.settle(yield* Ledger.again(invoice), "InvoiceReduced");
          }),
        );
      yield* World.setDay("2025-02-03");
      yield* credit(paid, 250);
      // Nobody has paid this one, so there is no tax to take back.
      yield* credit(unpaid, 100);
      yield* World.setDay("2025-03-05");
      yield* World.onAccount(
        id,
        Effect.gen(function* () {
          const invoice = yield* Ledger.invoiceOf(paid);
          yield* Corrections.debit(
            invoice,
            [{ ...line(100), kind: "manual", description: "Travel" }],
            "Forgotten",
            CalendarDate.make("2025-03-19"),
          );
          yield* Ledger.reopen(yield* Ledger.again(invoice), CalendarDate.make("2025-03-19"));
        }),
      );
      const period = { from: CalendarDate.make("2025-01-01"), until: CalendarDate.make("2025-03-31") };
      const months = [
        "January 2025 | VAT | 20% | USD | 1 | $10.00 | $2.00",
        "February 2025 | VAT | 20% | USD | 1 | -$2.50 | -$0.50",
        "March 2025 | VAT | 20% | USD | 1 | $1.00 | $0.20",
      ];
      assert.deepStrictEqual(yield* tableOf("taxes", period), months);
      const january = { from: period.from, until: CalendarDate.make("2025-01-31") };
      assert.deepStrictEqual(yield* tableOf("taxes", january), months.slice(0, 1));
      // What was taken back of the one that is unpaid is not owed any more: 36 less 1.20 dollars, and 1.20 of the
      // other.
      const ages = yield* tableOf("aging");
      assert.deepStrictEqual(ages.slice(0, 1), ["Not due | USD | 1 | $1.20"]);
      assert.deepStrictEqual(ages.slice(2, 3), ["31–60 days | USD | 1 | $34.80"]);
    }),
  );

  test.effect("take back from a product what a credit note takes back of its price", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ada");
      yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
      const { read } = yield* Database;
      const { id: invoiceId } = yield* known(read.query.invoices.findFirst());
      yield* World.setDay("2025-01-16");
      yield* World.onAccount(
        id,
        Effect.gen(function* () {
          const invoice = yield* Ledger.invoiceOf(invoiceId);
          yield* Corrections.creditAmount(invoice, amount(400), "Goodwill");
          yield* Ledger.settle(yield* Ledger.again(invoice), "InvoiceReduced");
        }),
      );
      const [row = ""] = yield* tableOf("products");
      assert.match(row, /\| \$6\.00$/);
    }),
  );

  test.effect("know one tax by all the names that it had", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const paidOn = CalendarDate.make("2025-01-10");
      const named = (name: Translated) => ({
        paidOn,
        policy: { ...untaxed, tax1: { name, rate: Rate.Rate.make(19_000) } },
      });
      yield* invoiced(id, [line(1000)], named({ en: "VAT", de: "MwSt." }));
      yield* invoiced(id, [line(1000)], named({ en: "VAT", de: "USt.", ja: "付加価値税" }));
      assert.deepStrictEqual(yield* tableOf("taxes"), ["January 2025 | VAT | 19% | USD | 2 | $20.00 | $3.80"]);
      assert.include(yield* fileOf("taxes", { language: "de", timeZone: null }), "USt.;19%;USD;2;20,00;3,80");
    }),
  );

  test.effect("say what was charged for each country, and who owes the tax themselves", () =>
    Effect.gen(function* () {
      const paidOn = CalendarDate.make("2025-01-10");
      const { id: ada } = yield* World.addCustomer();
      const { id: grace } = yield* World.addCustomer("Grace");
      const vat = (rate: number) => ({ ...untaxed, tax1: { name: { en: "VAT" }, rate: Rate.Rate.make(rate) } });
      const reversed = { ...untaxed, tax1: { name: { en: "Reverse charge" }, rate: Rate.zero }, reverseCharge: true };
      yield* invoiced(ada, [line(1000)], { paidOn, policy: vat(20_000), buyer: buyerIn("AT") });
      yield* invoiced(grace, [line(2000), line(700, false)], { paidOn, policy: vat(20_000), buyer: buyerIn("AT") });
      yield* invoiced(grace, [line(1000)], { paidOn, policy: vat(10_000), buyer: buyerIn("AT") });
      yield* invoiced(ada, [line(1000)], { paidOn, policy: vat(21_000), buyer: buyerIn("ES") });
      yield* invoiced(ada, [line(500)], { paidOn, buyer: buyerIn("US") });
      yield* invoiced(ada, [line(1000)], { policy: vat(21_000), buyer: buyerIn("ES") });
      yield* invoiced(ada, [line(3000)], {
        paidOn,
        policy: reversed,
        buyer: buyerIn("AT", "ATU 123 456 78", "Ada OG"),
      });
      yield* invoiced(ada, [line(1000)], { paidOn, policy: reversed, buyer: buyerIn("AT", "atu12345678", "Ada GmbH") });
      yield* invoiced(grace, [line(50)], { paidOn, policy: reversed, buyer: buyerIn("FR", "FR00123456789") });
      assert.deepStrictEqual(yield* tableOf("tax_by_country"), [
        "Austria | 20% | USD | 2 | $30.00 | $6.00",
        "Austria | 10% | USD | 1 | $10.00 | $1.00",
        "Spain | 21% | USD | 1 | $10.00 | $2.10",
      ]);
      assert.deepStrictEqual(yield* tableOf("reverse_charge"), [
        "Ada GmbH | ATU12345678 | Austria | USD | 2 | $40.00",
        "Ada | FR00123456789 | France | USD | 1 | $0.50",
      ]);
      const later = { from: CalendarDate.make("2025-01-11"), until: CalendarDate.make("2025-01-31") };
      assert.deepStrictEqual(yield* tableOf("tax_by_country", later), []);
    }),
  );

  test.effect("count on what a customer pays after the discount of the group", () =>
    Effect.gen(function* () {
      const { id: groupId } = yield* World.addGroup("Friends", { discount: Rate.Rate.make(50_000) });
      const { id } = yield* World.addCustomer("Ada", { groupId });
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      yield* World.running(id, product, { domains: [World.cartDomain("example.com")] });
      assert.deepStrictEqual(yield* tableOf("recurring"), [
        "Product | Plan 1 | USD | 1 | $5.00",
        "Domain | .com | USD | 1 | $0.50",
      ]);
    }),
  );

  test.effect("answer every question about a business that is running", () =>
    Effect.gen(function* () {
      yield* World.setRules({ affiliates: true });
      const { id } = yield* World.addCustomer("Ada");
      const product = yield* World.addProduct({ prices: { quarterly: 3000 } });
      const service = yield* World.running(id, product, { domains: [World.cartDomain("example.com")] }, "quarterly");
      yield* World.onAccount(id, Ledger.grant(amount(500), { _tag: "Adjusted", note: "" }));
      yield* operation(
        Effect.gen(function* () {
          const writer = yield* Writer;
          yield* writer.insert(tables.cancelRequests).values({
            serviceId: service.id,
            askedBy: "customer",
            endsOn: CalendarDate.make("2025-02-15"),
            reason: "Too slow",
          });
          const department = yield* known(
            first(
              writer
                .insert(tables.departments)
                .values({ name: { de: "Hilfe" } })
                .returning(),
            ),
          );
          const opened = DateTime.makeUnsafe("2025-01-10T00:00:00Z");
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
          yield* writer.insert(tables.ticketReplies).values([
            { ticketId: ticket.id, author: "staff", internal: true, message: "Hm", createdAt: opened },
            {
              ticketId: ticket.id,
              author: "staff",
              message: "Done",
              isUseful: true,
              createdAt: DateTime.add(opened, { minutes: 90 }),
            },
          ]);
        }),
      );
      const period = { from: CalendarDate.make("2024-12-01"), until: CalendarDate.make("2099-12-31") };
      for (const name of ReportName.literals) {
        const { rows } = yield* inquiry(Reports.view(name, name === "income" || name === "customers" ? {} : period));
        for (const row of rows) assert.strictEqual(row.length, Struct.keys(reports[name].columns).length, name);
      }
      assert.deepStrictEqual(yield* tableOf("recurring"), [
        "Product | Plan 1 | USD | 1 | $10.00",
        "Domain | .com | USD | 1 | $1.00",
      ]);
      assert.deepStrictEqual(yield* tableOf("products", period), ["Plan 1 | USD | 1 | 1 | $30.00 | $30.00"]);
      assert.deepStrictEqual(yield* tableOf("servers"), ["One | cPanel & WHM | 1 | 0 | 0 |  | $10.00 |  | "]);
      yield* operation(
        Effect.flatMap(Writer, (writer) =>
          writer.update(tables.servers).set({ monthlyCost: Amount.Amount.make(2500) }),
        ),
      );
      assert.deepStrictEqual(yield* tableOf("servers"), [
        "One | cPanel & WHM | 1 | 0 | 0 |  | $10.00 | $25.00 | -$15.00",
      ]);
      assert.deepStrictEqual(yield* tableOf("support", period), ["Hilfe | 1 | 1 | 1.5 | 100%"]);
      assert.deepStrictEqual(yield* tableOf("credit"), ["Ada | customer0@example.com | USD | $5.00"]);
    }),
  );

  test.effect("are files that a spreadsheet opens as they are meant, and that do nothing in it", () =>
    Effect.gen(function* () {
      const names = ["=cmd()", "＝1+1", '-1; "two"', "Ümit"];
      yield* Effect.forEach(names, (name, index) =>
        Effect.flatMap(World.addCustomer(name), ({ id }) =>
          World.onAccount(id, Ledger.grant(amount(123_456 - index), { _tag: "Adjusted", note: "" })),
        ),
      );
      assert.strictEqual(
        yield* fileOf("credit", reader),
        "\uFEFFCustomer,Email,Currency,Credit\r\n" +
          "'=cmd(),customer0@example.com,USD,1234.56\r\n" +
          "'＝1+1,customer1@example.com,USD,1234.55\r\n" +
          '"\'-1; ""two""",customer2@example.com,USD,1234.54\r\n' +
          "Ümit,customer3@example.com,USD,1234.53\r\n",
      );
      const german = yield* fileOf("credit", { language: "de", timeZone: null });
      assert.isTrue(String.includes("'=cmd();customer0@example.com;USD;1234,56\r\n")(german), german);
    }),
  );

  test.effect("count tickets by their tags, and what is done goes by what the status means", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const desk = yield* addDepartment("Desk");
      const parked = yield* addStatus("Parked", "done");
      const tagged = (tags: ReadonlyArray<string>, status: TicketStatusId) =>
        Effect.gen(function* () {
          const ticket = yield* open(id, desk);
          yield* operation(
            Writer.use((writer) =>
              writer
                .update(tables.tickets)
                .set({ status, tags: Array.map(tags, (tag) => Tag.make(tag)) })
                .where(eq(tables.tickets.id, ticket.id)),
            ),
          );
        });
      yield* tagged(["urgent"], "open");
      yield* tagged(["urgent", "spam"], parked);
      yield* tagged([], "closed");
      assert.deepStrictEqual(yield* tableOf("tags"), ["urgent | 2 | 1", "spam | 1 | 0"]);
      const [desks] = yield* tableOf("support");
      assert.match(desks ?? "", /^Desk \| 3 \| 1/);
    }),
  );

  test.effect("tell who answered how much, low scores with the answer before them, suspensions and credit given", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ada");
      const desk = yield* addDepartment("Desk");
      const grace = yield* addAdmin("Grace", [desk]);
      const alan = yield* addAdmin("Alan", [desk]);
      const ticket = yield* open(id, desk);
      yield* answer(grace, ticket.id, { message: "Have you tried to restart it?" });
      yield* answer(grace, ticket.id, { message: "Only for us.", internal: true });
      yield* answer(alan, ticket.id, { message: "Fixed." });
      yield* answer(grace, (yield* open(id, desk)).id, { message: "Done." });
      yield* operation(
        Writer.use((writer) =>
          Effect.gen(function* () {
            yield* writer
              .insert(tables.ticketOpinions)
              .values({ ticketId: ticket.id, comment: "Slow", createdAt: yield* DateTime.now });
            yield* writer.insert(tables.ticketScores).values([
              { ticketId: ticket.id, adminId: grace, score: 1 },
              { ticketId: ticket.id, adminId: alan, score: 5 },
            ]);
          }),
        ),
      );
      const service = yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
      yield* Provisioning.suspend({ customerId: id, id: service.id }, { _tag: "Staff", note: "Spam" });
      yield* World.onAccount(id, Ledger.grant(amount(500), { _tag: "Adjusted", note: "Goodwill" }));

      assert.deepStrictEqual(yield* tableOf("answers"), [
        "January 2025 | Grace | 2 | 2",
        "January 2025 | Alan | 1 | 1",
      ]);
      assert.deepStrictEqual(yield* tableOf("low_scores"), [
        `Jan 15, 2025 | ${ticket.number} | Grace | 1 | Slow | Have you tried to restart it?`,
      ]);
      // The log says since when, by the clock of the database, as the credit says when it was given.
      const [suspended, ...more] = yield* tableOf("suspended");
      assert.match(suspended ?? "", /^\w+ \d+, \d{4} \| Ada \| Plan 1 \| example\.com \| Spam$/u);
      assert.isEmpty(more);
      const always = { from: CalendarDate.make("2024-12-01"), until: CalendarDate.make("2099-12-31") };
      const [given, ...others] = yield* tableOf("credit_given", always);
      assert.match(given ?? "", /^\w+ \d+, \d{4} \| Ada \| Goodwill \| USD \| \$5\.00$/u);
      assert.isEmpty(others);
    }),
  );

  test.effect("show the beginning of a long table, and have all of it in the file", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const service = yield* World.running(id, product);
      yield* operation(
        Writer.use((writer) =>
          writer.insert(tables.cancelRequests).values(
            Array.makeBy(1200, (index) => ({
              serviceId: service.id,
              askedBy: "customer" as const,
              endsOn: CalendarDate.make("2025-01-10"),
              reason: `No. ${index}`,
              done: true,
              createdAt: DateTime.makeUnsafe("2025-01-10T00:00:00Z"),
            })),
          ),
        ),
      );
      const { isComplete, rows } = yield* inquiry(Reports.view("cancellations", {}));
      assert.deepStrictEqual({ isComplete, shown: rows.length }, { isComplete: false, shown: 500 });
      const file = yield* fileOf("cancellations", reader);
      assert.strictEqual(String.split(file, "\r\n").length, 1 + 1200 + 1);
      assert.isTrue(String.includes("No. 1199\r\n")(file));
    }),
  );
});
