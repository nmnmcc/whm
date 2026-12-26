import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, Number, Result, Schema, Stream, String } from "effect";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import { Refused } from "#domain/Errors";
import type { CustomerId, InvoiceId } from "#domain/Ids";
import * as Rate from "#domain/Rate";
import type { Settings } from "#domain/Settings";
import * as Tax from "#domain/Tax";
import { CountryCode, CurrencyCode } from "#domain/Text";
import * as Books from "#server/Books";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Invoices from "#server/Invoices";
import * as Journal from "#server/Journal";
import * as Ledger from "#server/Ledger";
import { first, inquiry, known, ofAccount, operation } from "#server/Operation";
import * as Payments from "#server/Payments";
import * as Transactions from "#server/Transactions";

import { addressIn } from "../support/places.ts";
import * as World from "../support/world.ts";

const euro = CurrencyCode.make("EUR");
const amount = (value: number) => Amount.Amount.make(value);
const reader = { language: "en", timeZone: null } as const;
const euros = (value: number) => ({ amount: amount(value), currency: { code: euro, decimals: 2 } });
const january = { from: CalendarDate.make("2025-01-01"), until: CalendarDate.make("2025-01-31") };

const accounts: NonNullable<(typeof Settings.Encoded)["bookAccounts"]> = {
  receivable: "1400",
  credit: "1718",
  revenue: [{ rate: 19_000, account: "8400" }],
  untaxed: "8200",
  reverseCharge: "8338",
  tax: "1776",
  money: {
    authorizenet: "1364",
    banktransfer: "1200",
    gocardless: "1362",
    mollie: "1363",
    paypal: "1361",
    stripe: "1360",
  },
  elsewhere: "1000",
  noted: "1590",
  fees: "4970",
  grants: "4900",
};

const books = World.setRules({
  bookAccounts: accounts,
  datev: { consultant: 29_098, client: 55_003, yearBegins: 1 },
});

const vat: Tax.Policy = {
  tax1: { name: { de: "USt." }, rate: Rate.Rate.make(19_000) },
  tax2: { name: {}, rate: Rate.zero },
  compound: false,
  inclusive: false,
  perLine: false,
  reverseCharge: false,
};

/** The same at another rate. */
const at = (rate: number): Tax.Policy => ({ ...vat, tax1: { ...vat.tax1, rate: Rate.Rate.make(rate) } });

const party = { name: "", company: "", taxId: "", country: CountryCode.make("DE"), address: [] };

const line = (value: number, taxable = true): Tax.Line => ({ amount: amount(value), taxable });

/** A customer who pays in euros, which the world has not yet. */
const customerInEuros = operation(
  Writer.use((writer) => writer.insert(tables.currencies).values({ code: euro, decimals: 2, rate: 1 })),
).pipe(Effect.andThen(World.addCustomer("Jürgen Weiß", { currency: euro })));

interface Issued {
  readonly id: InvoiceId;
  readonly number: string;
  readonly total: Amount.Amount;
}

/** An invoice of the 15th of January with its own taxes. */
const taxedInvoice = (
  customerId: CustomerId,
  lines: ReadonlyArray<Tax.Line>,
  policy: Tax.Policy,
  buyer: Partial<typeof party> = {},
) =>
  operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const totals = Tax.compute(policy, lines);
      const { id } = yield* known(
        first(
          writer
            .insert(tables.invoices)
            .values({
              customerId,
              owed: true,
              status: "draft",
              issuedOn: World.begin,
              dueOn: World.begin,
              language: "de",
              seller: party,
              buyer: { ...party, ...buyer },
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
      const number = `INV-${yield* writer.$count(tables.invoices)}`;
      yield* writer
        .update(tables.invoices)
        .set({ status: "unpaid", number, dueAsIssued: World.begin })
        .where(eq(tables.invoices.id, id));
      return { id, number, total: totals.total } satisfies Issued;
    }),
  );

/** Pays all of an invoice through Stripe, which keeps a fee. */
const paidByStripe = (customerId: CustomerId, { id, number, total }: Issued, fee: number) =>
  World.onAccount(
    customerId,
    Effect.flatMap(Ledger.invoiceOf(id), (invoice) =>
      Ledger.receive(invoice, { gateway: "stripe", reference: `pi_${number}`, amount: total, fee: amount(fee) }),
    ),
  );

const textOf = <E>(content: Stream.Stream<Uint8Array, E>, encoding: string) =>
  Effect.map(Stream.mkUint8Array(content), (bytes) => new TextDecoder(encoding, { ignoreBOM: true }).decode(bytes));

const journalOf = (filter: typeof january) =>
  inquiry(Effect.flatMap(Journal.journal(filter, reader), ({ content }) => textOf(content, "utf-8")));

const datevOf = (filter: typeof january) =>
  inquiry(Effect.flatMap(Journal.datev(filter), ({ content }) => textOf(content, "windows-1252")));

/** The rule by which something was refused. */
const ruleOf = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.map(Effect.flip(effect), (error) => (Schema.is(Refused)(error) ? error.rule : error._tag));

/** What each account has after the postings of a journal, debits being positive. */
const balancesOf = (journal: string) => {
  const balances = new Map<string, number>();
  const rows = Array.drop(Array.dropRight(String.split(journal, "\r\n"), 1), 1);
  for (const row of rows) {
    const [, , , debit = "", credit = "", value] = String.split(row, ",");
    const cents = Math.round(globalThis.Number(value) * 100);
    balances.set(debit, (balances.get(debit) ?? 0) + cents);
    balances.set(credit, (balances.get(credit) ?? 0) - cents);
  }
  return balances;
};

layer(World.layer, { buildPerTest: true })("The books", (test) => {
  test.effect("are a journal in which each invoice and payment moves money between the accounts of Setup", () =>
    Effect.gen(function* () {
      yield* books;
      const { id } = yield* customerInEuros;
      yield* paidByStripe(id, yield* taxedInvoice(id, [line(10_000), line(1000, false)], vat), 300);

      assert.strictEqual(
        yield* journalOf(january),
        "\uFEFFDate,Document,Description,Debit account,Credit account,Amount,Currency\r\n" +
          "2025-01-15,INV-1,Invoice INV-1,1400,8400,100.00,EUR\r\n" +
          "2025-01-15,INV-1,Invoice INV-1,1400,1776,19.00,EUR\r\n" +
          "2025-01-15,INV-1,Invoice INV-1,1400,8200,10.00,EUR\r\n" +
          "2025-01-15,pi_INV-1,Payment for invoice INV-1,1360,1400,129.00,EUR\r\n" +
          "2025-01-15,pi_INV-1,Fee for payment pi_INV-1,4970,1360,3.00,EUR\r\n",
      );
    }),
  );

  test.effect("take back a payment that a dispute lost, and keep what the payment provider kept for it as a fee", () =>
    Effect.gen(function* () {
      yield* books;
      const { id } = yield* customerInEuros;
      yield* paidByStripe(id, yield* taxedInvoice(id, [line(10_000)], vat), 300);
      yield* World.setDay("2025-01-20");
      yield* World.tell({
        _tag: "Disputed",
        payment: "pi_INV-1",
        reference: "du_1",
        amount: euros(11_900),
        reason: "fraudulent",
        state: "lost",
        dueBy: null,
        fee: euros(1500),
        takesBack: true,
      });

      assert.strictEqual(
        yield* journalOf(january),
        "\uFEFFDate,Document,Description,Debit account,Credit account,Amount,Currency\r\n" +
          "2025-01-15,INV-1,Invoice INV-1,1400,8400,100.00,EUR\r\n" +
          "2025-01-15,INV-1,Invoice INV-1,1400,1776,19.00,EUR\r\n" +
          "2025-01-15,pi_INV-1,Payment for invoice INV-1,1360,1400,119.00,EUR\r\n" +
          "2025-01-15,pi_INV-1,Fee for payment pi_INV-1,4970,1360,3.00,EUR\r\n" +
          "2025-01-20,pi_INV-1,Payment for invoice INV-1 reversed,1400,1360,119.00,EUR\r\n" +
          "2025-01-20,pi_INV-1,Fee for payment pi_INV-1,4970,1360,15.00,EUR\r\n",
      );
    }),
  );

  test.effect("are a batch for DATEV, whose revenue accounts take the tax out by themselves", () =>
    Effect.gen(function* () {
      yield* books;
      const { id } = yield* customerInEuros;
      yield* paidByStripe(id, yield* taxedInvoice(id, [line(10_000), line(1000, false)], vat), 300);
      // DATEV has no rate of the day on which dollars were paid.
      const other = yield* World.addCustomer("Ada");
      yield* paidByStripe(other.id, yield* taxedInvoice(other.id, [line(5000, false)], vat), 0);
      // Nor can its revenue accounts take two taxes out.
      const twice = { ...vat, tax2: { name: { de: "Kirchensteuer" }, rate: Rate.Rate.make(1000) } };
      yield* taxedInvoice(id, [line(2000)], twice);

      const [header, titles = "", ...rows] = String.split(yield* datevOf(january), "\r\n");
      assert.isTrue(String.startsWith('"EXTF";700;21;"Buchungsstapel";13;20250115')(header), header);
      assert.isTrue(
        String.endsWith(
          ';;"";"";"";29098;55003;20250101;4;20250101;20250131;"wsctl 20250101 20250131";"";1;0;0;"EUR";;"";;;"";;;"";""',
        )(header),
        header,
      );
      assert.strictEqual(String.split(titles, ";").length, 125);
      assert.isTrue(String.startsWith("Umsatz (ohne Soll/Haben-Kz);Soll/Haben-Kennzeichen;WKZ Umsatz;")(titles));
      const given = Array.map(Array.filter(rows, String.isNonEmpty), (row) => {
        const fields = String.split(row, ";");
        assert.strictEqual(fields.length, 125);
        return Array.join(Array.take(fields, 14), ";");
      });
      assert.deepStrictEqual(given, [
        '119,00;"S";"";;;"";1400;8400;"";1501;"INV-1";"";;"Rechnung INV-1"',
        '10,00;"S";"";;;"";1400;8200;"";1501;"INV-1";"";;"Rechnung INV-1"',
        '129,00;"S";"";;;"";1360;1400;"";1501;"pi_INV-1";"";;"Zahlung zu Rechnung INV-1"',
        '3,00;"S";"";;;"";4970;1360;"";1501;"pi_INV-1";"";;"Gebühr für Zahlung pi_INV-1"',
      ]);

      // Whoever takes the file reads what is to be booked by hand.
      const dollars = (value: number) => ({ amount: amount(value), currency: { code: World.usd, decimals: 2 } });
      const { batch } = yield* inquiry(Journal.view(january));
      assert.deepStrictEqual(batch, {
        documents: 1,
        total: amount(12_900),
        omissions: 3,
        omitted: [
          { day: World.begin, kind: "Invoiced", document: "INV-2", amount: dollars(5000), reason: "currency" },
          { day: World.begin, kind: "Paid", document: "pi_INV-2", amount: dollars(5000), reason: "currency" },
          { day: World.begin, kind: "Invoiced", document: "INV-3", amount: euros(2400), reason: "two_taxes" },
        ],
      });
    }),
  );

  test.effect("keep the taxes of other countries apart, and tell DATEV where they are owed", () =>
    Effect.gen(function* () {
      const [belgium, greece, netherlands] = [CountryCode.make("BE"), CountryCode.make("GR"), CountryCode.make("NL")];
      yield* World.setRules({
        companyAddress: addressIn("DE"),
        bookAccounts: {
          ...accounts,
          revenue: [
            { rate: 21_000, account: "8320" },
            { rate: 21_000, country: "BE", account: "8321" },
            { rate: 24_000, country: "GR", account: "8324" },
          ],
        },
        datev: { consultant: 29_098, client: 55_003, yearBegins: 1 },
      });
      const { id } = yield* customerInEuros;
      yield* taxedInvoice(id, [line(10_000)], at(21_000), { country: belgium });
      yield* taxedInvoice(id, [line(10_000)], at(21_000), { country: netherlands });
      yield* taxedInvoice(id, [line(10_000)], at(24_000), { country: greece });
      const owed = { ...at(0), reverseCharge: true };
      yield* taxedInvoice(id, [line(10_000)], owed, { country: belgium, taxId: "BE 0123.456.749" });

      const [, titles = "", ...rows] = String.split(yield* datevOf(january), "\r\n");
      const wanted = [
        "Umsatz (ohne Soll/Haben-Kz)",
        "Gegenkonto (ohne BU-Schlüssel)",
        "EU-Land u. UStID (Bestimmung)",
        "EU-Steuersatz (Bestimmung)",
      ];
      const told = Array.map(Array.filter(rows, String.isNonEmpty), (row) =>
        Array.filterMap(Array.zip(String.split(titles, ";"), String.split(row, ";")), ([title, field]) =>
          Array.contains(wanted, title) ? Result.succeed(field) : Result.failVoid,
        ),
      );
      assert.deepStrictEqual(told, [
        ["121,00", "8321", '"BE"', "21,00"],
        ["121,00", "8320", '""', ""],
        ["124,00", "8324", '"EL"', "24,00"],
        ["100,00", "8338", '"BE0123456749"', ""],
      ]);
    }),
  );

  test.effect("say what is missing before they can be made", () =>
    Effect.gen(function* () {
      const { id } = yield* customerInEuros;
      assert.strictEqual(yield* ruleOf(journalOf(january)), "books_not_set_up");

      yield* World.setRules({ bookAccounts: accounts });
      assert.strictEqual(yield* ruleOf(datevOf(january)), "datev_not_set_up");

      yield* World.setRules({ bookAccounts: accounts, datev: { consultant: 29_098, client: 55_003, yearBegins: 7 } });
      const summer = { from: CalendarDate.make("2025-06-01"), until: CalendarDate.make("2025-07-31") };
      assert.strictEqual(yield* ruleOf(datevOf(summer)), "datev_span_in_two_years");
      assert.deepStrictEqual(yield* inquiry(Journal.view(summer)), {
        span: summer,
        isSetUp: true,
        datev: "two_years",
        batch: null,
      });

      yield* taxedInvoice(id, [line(10_000)], { ...vat, tax1: { name: {}, rate: Rate.Rate.make(7000) } });
      World.isWith(yield* Effect.flip(journalOf(january)), {
        rule: "books_rate_without_account",
        detail: "7%, INV-1",
      });
    }),
  );

  test.effect("leave on the accounts of customers what their statements say, and balance", () =>
    Effect.gen(function* () {
      yield* books;
      const { id } = yield* World.addCustomer();
      const every = { from: CalendarDate.make("2000-01-01"), until: CalendarDate.make("2099-12-31") };
      const work = (value: number) =>
        World.onAccount(
          id,
          Invoices.raise({
            lines: [{ kind: "manual", description: "Work", amount: amount(value), taxable: false }],
            due: World.begin,
          }),
        );
      const noted = { paidOn: World.begin, gateway: "Bank", fee: Amount.zero, note: "" };
      // Credit pays new invoices by itself, and these are paid with money.
      const firstOfTwo = yield* work(2500);
      const secondOfTwo = yield* work(3000);
      const overpaid = yield* work(10_000);
      yield* World.pay(overpaid, "pi_1", 12_000);
      const withdrawn = yield* work(4000);
      yield* World.pay(withdrawn, "pi_2", 1000);
      yield* World.onAccount(
        id,
        Effect.flatMap(Ledger.invoiceOf(withdrawn.id), (invoice) => Invoices.withdraw(invoice, "withdrawn", "Mistake")),
      );
      yield* World.onAccount(
        id,
        Transactions.receive({
          ...noted,
          amount: Amount.Positive.make(6000),
          reference: "t1",
          invoices: World.sharing([firstOfTwo.id, secondOfTwo.id]),
          asCredit: true,
          notify: false,
        }),
      );
      yield* World.onAccount(
        id,
        Transactions.receive({
          ...noted,
          amount: Amount.Positive.make(700),
          reference: "t2",
          invoices: [],
          asCredit: false,
          notify: false,
        }),
      );
      yield* World.onAccount(
        id,
        Transactions.payOut({
          ...noted,
          amount: Amount.Positive.make(300),
          reference: "t3",
          fromCredit: true,
          notify: false,
        }),
      );
      const { read } = yield* Database;
      const payment = yield* known(read.query.transactions.findFirst({ where: { reference: "pi_1" } }));
      yield* Payments.refund(payment.id, {
        amount: Amount.Positive.make(500),
        way: { _tag: "Credit" },
        reason: "Goodwill",
        notify: false,
      });
      yield* World.onAccount(id, Ledger.grant(amount(700), { _tag: "Adjusted", note: "" }));

      const balances = balancesOf(yield* journalOf(every));
      const statement = yield* inquiry(ofAccount(id)(Books.statement(every)));
      assert.strictEqual(
        (balances.get(accounts.receivable) ?? 0) + (balances.get(accounts.credit) ?? 0),
        statement.closing.amount,
      );
      assert.strictEqual(balances.get(accounts.credit), -(yield* World.creditOf(id)));
      assert.strictEqual(balances.get(accounts.noted), -700);
      assert.strictEqual(Number.sumAll(balances.values()), 0);
    }),
  );
});
