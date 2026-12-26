import { inflateSync } from "node:zlib";

import { NodeServices } from "@effect/platform-node";
import { assert, describe, it, layer, vi } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, Layer, Number, Option, Predicate, Record, Redacted, Ref, Schema, String, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { FieldInput } from "#domain/CustomFields";
import type { InvoiceId, ServiceId } from "#domain/Ids";
import * as Rate from "#domain/Rate";
import { CountryCode, CurrencyCode } from "#domain/Text";
import { Actor } from "#server/Actor";
import * as Billing from "#server/Billing";
import * as CustomFields from "#server/CustomFields";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import {
  correctionPdf,
  enclosures,
  invoicePdf,
  invoicesInFile,
  invoicesPdf,
  ownInvoicePdf,
  ownQuotePdf,
  quotePdf,
  receiptPdf,
  ticketPdf,
} from "#server/documents/Documents";
import * as Fonts from "#server/documents/Fonts";
import { type Block, paginate } from "#server/documents/Pages";
import { Printer } from "#server/documents/Printer";
import type { Printable, Sheet, Table } from "#server/documents/Sheet";
import * as Thread from "#server/documents/Thread";
import { type Line, typeset, wrap } from "#server/documents/Typesetting";
import * as Invoices from "#server/Invoices";
import { Enclosures } from "#server/mail/Enclosures";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import * as Payments from "#server/Payments";
import * as Quotes from "#server/Quotes";
import * as Transactions from "#server/Transactions";

import * as Desk from "../support/desk.ts";
import { addressIn } from "../support/places.ts";
import * as World from "../support/world.ts";

const address = (code: string) => ({
  country: CountryCode.make(code),
  area: "",
  locality: "Town",
  district: "",
  postcode: "12345",
  sortingCode: "",
  lines: ["1 Street"],
});

const printedBy = <E, R>(pdf: Effect.Effect<{ readonly content: Uint8Array }, E, R>) =>
  Effect.flatMap(inquiry(pdf), ({ content }) =>
    Effect.orDie(Schema.decodeEffect(World.Printed)(new TextDecoder().decode(content))),
  );

const sheetOf = <E, R>(pdf: Effect.Effect<{ readonly content: Uint8Array }, E, R>) =>
  Effect.map(printedBy(pdf), ({ sheets }) => sheets[0]);

const line = (description: string, amount: number, taxable = true) => ({
  kind: "manual" as const,
  description,
  amount: Amount.Amount.make(amount),
  taxable,
});

/** A line that bills a service. */
const subscribed = (serviceId: ServiceId) => ({ ...line("Server", 1000), kind: "service" as const, serviceId });

/** Answers as they are sent: texts may be secrets. */
const typed = (values: Readonly<Record<string, string | boolean>>) =>
  Record.map(values, (value) => (Predicate.isString(value) ? Redacted.make(value) : value));

/** What an invoice says of the first custom field of its customer, and in its first line. */
const saidBy = (invoiceId: InvoiceId) =>
  Effect.map(sheetOf(invoicePdf(invoiceId)), (sheet) => [factsOf(sheet)["Kostenstelle"], sheet.items?.rows[0]?.[0]]);

/** A customer who writes German with three services of a product, and answers to custom fields that invoices print and to some that they do not. */
const asked = Effect.gen(function* () {
  const productId = yield* World.addProduct({ prices: { monthly: 1000 } });
  const customers = { _tag: "Customers" } as const;
  const printed = (key: string, name: string, values: Partial<FieldInput> = {}) =>
    World.addField(customers, key, { name: { en: key, de: name }, onInvoice: true, ...values });
  yield* printed("cost_centre", "Kostenstelle");
  yield* printed("legal_form", "Rechtsform", {
    shape: { _tag: "Choice", choices: [{ value: "limited", text: { en: "Limited company", de: "GmbH" } }] },
  });
  yield* printed("seat", "Sitz", { shape: { _tag: "Country" } });
  yield* printed("resells", "Wiederverkauf", { shape: { _tag: "Tick" } });
  yield* printed("exempt", "Befreit", { shape: { _tag: "Tick" } });
  yield* printed("remark", "Vermerk", { shape: { _tag: "Lines", pattern: null } });
  yield* World.addField(customers, "birthday");
  yield* World.addField(customers, "panel_password", { shape: { _tag: "Password", pattern: null } });
  yield* World.addField({ _tag: "Product", productId }, "system", { name: { en: "System" }, onInvoice: true });
  yield* World.addField({ _tag: "Product", productId }, "root_password", {
    shape: { _tag: "Password", pattern: null },
  });

  const { id } = yield* World.addCustomer("Ada", { address: address("DE"), language: "de" });
  const service = Effect.map(World.running(id, productId), Struct.get("id"));
  const services = yield* Effect.all([service, service, service]);
  /** Answers for the customer and, if a system is among it, for some of the services. */
  const answers = (
    { system, ...own }: Readonly<Record<string, string | boolean>>,
    those: ReadonlyArray<ServiceId> = services,
  ) =>
    World.onAccount(
      id,
      Effect.gen(function* () {
        yield* CustomFields.answer({ _tag: "Customer", customerId: id }, typed(own), "staff");
        if (system === undefined) return;
        const answered = typed({ system, root_password: "hunter2" });
        yield* Effect.forEach(
          those,
          (serviceId) => CustomFields.answer({ _tag: "Service", serviceId, productId }, answered, "staff"),
          { discard: true },
        );
      }),
    );
  yield* answers({
    cost_centre: "4711",
    legal_form: "limited",
    seat: "AT",
    resells: true,
    exempt: false,
    remark: "Bitte\nzweifach",
    birthday: "1815-12-10",
    panel_password: "hunter2",
    system: "Debian",
  });
  const [one, two, three] = services;
  yield* answers({ system: "Ubuntu" }, [three]);
  return { id, one, two, three, answers };
});

const rowsOf = (invoiceId: InvoiceId) =>
  Effect.map(sheetOf(invoicePdf(invoiceId)), ({ items }) => Array.map(items?.rows ?? [], Array.join(": ")));

/** The facts of a sheet by their names. */
const factsOf = ({ facts }: Pick<Sheet, "facts">) =>
  Record.fromEntries(Array.map(facts, ({ label, value }) => [label, value] as const));

const inEuro = String.replace(/\u00A0/g, " ");

const missing = <A, E extends object, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.map(Effect.flip(effect), (error) => World.isWith(error, { _tag: "NotFound" }));

/** The office is in Germany and adds 19 %. */
const office = Effect.gen(function* () {
  yield* World.setRules({
    taxes: true,
    companyName: "Beispiel GmbH",
    companyAddress: {
      country: "DE",
      area: "",
      locality: "Berlin",
      district: "",
      postcode: "10115",
      sortingCode: "",
      lines: ["Weg 1"],
    },
    companyTaxId: "DE123456789",
    timeZone: "Europe/Berlin",
  });
  yield* operation(
    Writer.use((writer) =>
      writer
        .insert(tables.taxRules)
        .values({ level: 1, name: { en: "VAT", de: "USt." }, rate: Rate.Rate.make(19_000) }),
    ),
  );
});

/** What is on the invoice of a customer in some country. */
const sheetFor = (code: string, language: "en" | "ja" | "zh-Hant", taxId: string) =>
  Effect.gen(function* () {
    const { id } = yield* World.addCustomer("Ada", { address: address(code), language, taxId });
    const invoice = yield* World.onAccount(id, Invoices.raise({ lines: [line("Work", 100)], due: World.begin }));
    return yield* sheetOf(invoicePdf(invoice.id));
  });

const world = Layer.provideMerge(enclosures, World.layer);

layer(world, { buildPerTest: true })("The document of", (test) => {
  test.effect("an invoice keeps its language and names, and tells what was paid and is left", () =>
    Effect.gen(function* () {
      yield* office;
      const { id } = yield* World.addCustomer("Ada Lovelace", {
        company: "Analytical Engines",
        address: address("DE"),
        taxId: "DE 987654321",
        language: "de",
      });
      const invoice = yield* World.onAccount(
        id,
        Invoices.raise({
          lines: [line("Beratung", 10_000), line("Porto", 500, false)],
          due: World.begin,
          notes: "Danke!",
        }),
      );
      yield* World.pay(invoice, "pi_1", 2000);
      yield* operation(Writer.use((writer) => writer.update(tables.customers).set({ name: "Other", language: "en" })));

      const sheet = yield* sheetOf(invoicePdf(invoice.id));
      World.isWith(sheet, { language: "de", paper: "A4", title: "Rechnung", number: invoice.number });
      assert.deepStrictEqual(sheet.buyer, {
        name: "Analytical Engines",
        lines: ["Ada Lovelace", "1 Street", "12345 Town"],
      });
      World.isWith(factsOf(sheet), { "USt-IdNr.": "DE 987654321", Währung: "USD" });
      assert.deepStrictEqual(sheet.foot, ["Beispiel GmbH\nWeg 1\n10115 Berlin", "USt-IdNr.: DE123456789"]);
      assert.strictEqual(inEuro(sheet.mark), "Noch zu zahlen: 104,00 $");
      assert.deepStrictEqual(
        Array.map(sheet.sums, ({ isTotal, label, value }) => [inEuro(label), inEuro(value), isTotal]),
        [
          ["Nettobetrag", "105,00 $", false],
          ["USt. (19 % auf 100,00 $)", "19,00 $", false],
          ["Bruttobetrag", "124,00 $", true],
          ["Bezahlt", "-20,00 $", false],
          ["Noch zu zahlen", "104,00 $", true],
        ],
      );
      assert.strictEqual(sheet.further?.table.rows.length, 1);
      assert.strictEqual(sheet.notes?.text, "Danke!");
    }),
  );

  test.effect("an invoice follows the customs of the country that it goes to", () =>
    Effect.gen(function* () {
      yield* office;
      const american = yield* sheetFor("US", "en", "12-3456789");
      World.isWith(american, { paper: "LETTER" });
      assert.include(american.buyer.lines, "United States");
      World.isWith(factsOf(american), { "Tax ID": "12-3456789" });
      assert.include(american.seller.lines, "Germany");

      const japanese = yield* sheetFor("JP", "ja", "T1234567890123");
      World.isWith(japanese, { paper: "A4" });
      World.isWith(japanese.buyer, { name: "Ada　様" });
      World.isWith(factsOf(japanese), { 登録番号: "T1234567890123" });

      const brazilian = yield* sheetFor("BR", "en", "12.345.678/0001-95");
      World.isWith(factsOf(brazilian), { CNPJ: "12.345.678/0001-95" });
    }),
  );

  test.effect("an invoice names the country of a buyer of whom no more is known", () =>
    Effect.gen(function* () {
      yield* office;
      const { id } = yield* World.addCustomer("Ada", { address: { country: CountryCode.make("FR"), area: "" } });
      const invoice = yield* World.onAccount(id, Invoices.raise({ lines: [line("Work", 100)], due: World.begin }));
      const { buyer } = yield* sheetOf(invoicePdf(invoice.id));
      assert.deepStrictEqual(buyer, { name: "Ada", lines: ["France"] });
    }),
  );

  test.effect("a receipt says what a payment was for, what became credit, and what went back", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ada", { address: address("DE"), language: "de" });
      const { id: invoiceId, number } = yield* World.onAccount(
        id,
        Invoices.raise({ lines: [line("Work", 1000, false)], due: World.begin }),
      );
      const grace = Desk.asAdmin(yield* Desk.addAdmin("Grace"));
      const payment = yield* World.onAccount(
        id,
        Transactions.receive({
          paidOn: World.begin,
          gateway: "banktransfer",
          reference: "T-1",
          amount: Amount.Positive.make(1500),
          fee: Amount.zero,
          invoices: World.sharing([invoiceId]),
          asCredit: true,
          note: "",
          notify: false,
        }),
      ).pipe(grace);
      const receipt = yield* sheetOf(receiptPdf(payment));
      World.isWith(receipt, { title: "Zahlungsbestätigung", number: "T-1" });
      assert.strictEqual(factsOf(receipt)["Referenz"], "T-1");
      assert.deepStrictEqual(receipt.items?.rows, [
        [`Rechnung ${number}`, "10,00\u00a0$"],
        ["Dem Guthaben gutgeschrieben", "5,00\u00a0$"],
      ]);
      assert.deepStrictEqual(Array.map(receipt.sums, Struct.pick(["label", "value"])), [
        { label: "Gesamtbetrag", value: "15,00\u00a0$" },
      ]);

      yield* World.onAccount(
        id,
        Payments.refund(payment, {
          amount: Amount.Positive.make(200),
          way: { _tag: "External", reference: "back" },
          reason: "",
          notify: false,
        }),
      ).pipe(grace);
      const after = yield* sheetOf(receiptPdf(payment));
      assert.deepStrictEqual(Array.map(after.sums, Struct.get("value")), [
        "15,00\u00a0$",
        "-2,00\u00a0$",
        "13,00\u00a0$",
      ]);
      // What went back is no payment of a customer, and has none of its own.
      const [back] = (yield* inquiry(Transactions.list({ customerId: id, direction: "out" }))).entries;
      assert(back !== undefined);
      World.isWith(yield* Effect.flip(inquiry(receiptPdf(back.id))), { _tag: "NotFound" });
    }),
  );

  test.effect("an invoice in whose prices the taxes are contained begins with the total", () =>
    Effect.gen(function* () {
      yield* office;
      yield* World.setRules({ taxes: true, taxInclusive: true, companyAddress: addressIn("DE") });
      const { id } = yield* World.addCustomer("Ada", { address: address("GB") });
      const invoice = yield* World.onAccount(id, Invoices.raise({ lines: [line("Work", 1190)], due: World.begin }));
      const { sums } = yield* sheetOf(invoicePdf(invoice.id));
      assert.deepStrictEqual(Array.map(sums, Struct.get("label")), ["Total", "Includes VAT (19% on US$10.00)"]);
    }),
  );

  test.effect("an invoice tells lines that are alike in one, if it was to when it was issued", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const twice = line("Hosting", 1000);
      const bill = {
        lines: [twice, line("Help", 1000), twice, line("Hosting", 1000, false), line("Hosting", 900)],
        due: World.begin,
      };
      const invoice = yield* World.onAccount(id, Invoices.raise(bill));
      const grouped = ["2 × Hosting: US$20.00", "Help: US$10.00", "Hosting: US$10.00", "Hosting: US$9.00"];
      assert.deepStrictEqual(yield* rowsOf(invoice.id), grouped);
      const { lines } = yield* inquiry(ofAccount(id)(Billing.view(invoice.id)));
      assert.deepStrictEqual(Array.map(lines, Struct.get("amount")), [2000, 1000, 1000, 900]);

      yield* operation(Writer.use((writer) => writer.update(tables.customers).set({ separateLines: true })));
      assert.deepStrictEqual(yield* rowsOf(invoice.id), grouped);
      const separate = yield* World.onAccount(id, Invoices.raise(bill));
      assert.lengthOf(yield* rowsOf(separate.id), 5);
      yield* operation(Writer.use((writer) => writer.update(tables.customers).set({ separateLines: false })));
      yield* World.setRules({ groupLines: false });
      assert.lengthOf(yield* rowsOf((yield* World.onAccount(id, Invoices.raise(bill))).id), 5);
    }),
  );

  test.effect("an invoice prints the custom fields that it shall, as they were when it was issued", () =>
    Effect.gen(function* () {
      const { answers, id, one, three, two } = yield* asked;
      const bill = {
        lines: [subscribed(one), subscribed(two), subscribed(three), { ...subscribed(one), kind: "setup" as const }],
        due: World.begin,
      };
      const invoice = yield* World.onAccount(id, Invoices.raise(bill));
      const sheet = yield* sheetOf(invoicePdf(invoice.id));
      assert.deepStrictEqual(sheet.buyer.lines, ["1 Street", "12345 Town", "Deutschland"]);
      World.isWith(factsOf(sheet), {
        Kostenstelle: "4711",
        Rechtsform: "GmbH",
        Sitz: "Österreich",
        Wiederverkauf: "Ja",
        Vermerk: "Bitte\nzweifach",
      });
      const lines = ["2 × Server\nSystem: Debian", "Server\nSystem: Ubuntu", "Server"];
      assert.deepStrictEqual(
        Array.map(sheet.items?.rows ?? [], ([what]) => what),
        lines,
      );
      const { fields, lines: seen } = yield* inquiry(ofAccount(id)(Billing.view(invoice.id)));
      assert.lengthOf(fields, 5);
      assert.deepStrictEqual(seen[1]?.fields, [{ name: { en: "System" }, value: { _tag: "Written", text: "Ubuntu" } }]);

      // Neither other answers nor other texts of a choice change what was issued, nor what corrects it.
      yield* answers({ cost_centre: "0815", legal_form: "", system: "Windows" });
      yield* operation(Writer.use((writer) => writer.update(tables.fields).set({ name: { en: "Renamed" } })));
      assert.deepStrictEqual(yield* sheetOf(invoicePdf(invoice.id)), sheet);
      const [item] = (yield* World.invoiceNow(invoice.id)).items;
      const note = yield* operation(
        Billing.withOwnerOf(invoice.id)(
          Billing.credit(invoice.id, {
            lines: [{ id: (yield* known(Effect.succeed(item))).id, amount: Amount.NotZero.make(100) }],
            reason: "",
            time: null,
            notify: false,
          }),
        ),
      );
      const credited = yield* sheetOf(correctionPdf(note));
      assert.deepStrictEqual(credited.buyer, sheet.buyer);
      World.isWith(factsOf(credited), { Kostenstelle: "4711", Vermerk: "Bitte\nzweifach" });
      assert.deepStrictEqual(
        Array.map(credited.items?.rows ?? [], ([what]) => what),
        ["Server\nSystem: Debian"],
      );
      const later = yield* World.onAccount(id, Invoices.raise(bill));
      const { facts, items } = yield* sheetOf(invoicePdf(later.id));
      assert.deepStrictEqual(
        Array.map(
          Array.filter(facts, ({ label }) => label === "Renamed"),
          Struct.get("value"),
        ),
        ["0815", "Österreich", "Ja", "Bitte\nzweifach"],
      );
      assert.deepStrictEqual(
        Array.map(items?.rows ?? [], ([what]) => what),
        ["3 × Server\nRenamed: Windows", "Server"],
      );
    }),
  );

  test.effect("a draft and a proforma print custom fields too, and the invoice that they become prints them anew", () =>
    Effect.gen(function* () {
      const { answers, id, one } = yield* asked;
      const bill = { lines: [subscribed(one)], due: World.begin };
      const draft = yield* World.onAccount(id, Invoices.raise({ ...bill, draft: true }));
      assert.deepStrictEqual(yield* saidBy(draft.id), ["4711", "Server\nSystem: Debian"]);
      yield* World.setRules({ proformaNumbers: { format: "PF-{NUMBER}", restarts: "never" } });
      yield* answers({ cost_centre: "0815", system: "Arch" });
      yield* World.onAccount(id, Invoices.publish(draft.id, false));
      assert.deepStrictEqual(yield* saidBy(draft.id), ["0815", "Server\nSystem: Arch"]);
      yield* answers({ cost_centre: "42", system: "" });
      yield* World.pay(yield* World.invoiceNow(draft.id), "pi_1");
      World.isWith(yield* World.invoiceNow(draft.id), { status: "paid", isFinal: true });
      assert.deepStrictEqual(yield* saidBy(draft.id), ["42", "Server"]);
      yield* answers({ cost_centre: "", system: "Arch" });
      assert.deepStrictEqual(yield* saidBy(draft.id), ["42", "Server"]);
    }),
  );

  test.effect("an invoice is only for its customer, and only once it is issued", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const { id: other } = yield* World.addCustomer("Charles Babbage");
      const own = (customerId: typeof id, invoiceId: InvoiceId) =>
        inquiry(ofAccount(customerId)(ownInvoicePdf(invoiceId)));
      const bill = { lines: [line("Work", 100)], due: World.begin };
      const invoice = yield* World.onAccount(id, Invoices.raise(bill));
      const draft = yield* World.onAccount(id, Invoices.raise({ ...bill, draft: true }));
      assert.strictEqual((yield* own(id, invoice.id)).name, `Invoice-${invoice.number}.pdf`);
      yield* missing(own(other, invoice.id));
      yield* missing(own(id, draft.id));
      World.isWith(yield* sheetOf(invoicePdf(draft.id)), { number: "" });
    }),
  );

  test.effect("a quote is in the language of whoever it is for, and goes with the message about it", () =>
    Effect.gen(function* () {
      yield* office;
      const quote = yield* operation(
        Quotes.create({
          recipient: {
            _tag: "Prospect",
            currency: CurrencyCode.make("JPY"),
            prospect: {
              name: "青木 愛子",
              company: "青木商店",
              email: World.registrant.email,
              address: address("JP"),
              taxId: "",
              language: "ja",
            },
          },
          subject: "新しいウェブサイト",
          validUntil: CalendarDate.make("2025-02-14"),
          introduction: "ご提案いたします。",
          deposit: { share: Rate.Rate.make(30_000), restAfter: 14 },
          steps: [{ name: "Copy", begins: "Payment", takes: "2 days" }],
          notes: "",
          staffNotes: "値引き済み",
          lines: [
            {
              description: "デザイン",
              details: "三案まで",
              quantity: 3,
              unitPrice: Amount.Amount.make(10_000),
              discount: Rate.Rate.make(10_000),
              taxable: true,
            },
          ],
        }),
      );
      const sheet = yield* sheetOf(quotePdf(quote));
      World.isWith(sheet, {
        language: "ja",
        title: "見積書",
        subject: "新しいウェブサイト",
      });
      assert.strictEqual(sheet.further?.title, "スケジュール");
      assert.deepStrictEqual(sheet.further?.table.rows, [["Copy", "Payment", "2 days"]]);
      World.isWith(sheet.buyer, { name: "青木商店　御中" });
      assert.deepStrictEqual(sheet.items?.rows, [["デザイン\n三案まで", "3", "￥10,000", "10%", "￥27,000"]]);
      assert.strictEqual(sheet.introduction, "ご提案いたします。");
      assert.deepStrictEqual(sheet.schedule, {
        title: "お支払いの予定",
        rows: [
          { label: "前払い金 30%（承諾時）", value: "￥9,639" },
          { label: "残金（14 日後）", value: "￥22,491" },
        ],
      });

      const { id } = yield* World.addCustomer();
      yield* missing(inquiry(ofAccount(id)(ownQuotePdf(quote))));
      const enclosuresOf = yield* Enclosures;
      const enclosed = [
        yield* enclosuresOf({ _tag: "QuoteDelivered", quoteId: quote }),
        yield* enclosuresOf({ _tag: "QuoteAccepted", quoteId: quote }),
        yield* enclosuresOf({ _tag: "VerifyEmail", link: Redacted.make(""), until: World.soon }),
      ];
      assert.deepStrictEqual(Array.map(enclosed, Array.length), [1, 1, 0]);
      yield* World.setRules({ mailsCarryDocuments: false });
      assert.deepStrictEqual(yield* enclosuresOf({ _tag: "QuoteDelivered", quoteId: quote }), []);
    }),
  );

  test.effect("a quote that waits for its customer says where to accept it, and has room for a signature", () =>
    Effect.gen(function* () {
      yield* office;
      const { id } = yield* World.addCustomer("Ada");
      const quote = yield* operation(
        Quotes.create({
          recipient: { _tag: "Customer", id },
          subject: "Moving",
          validUntil: CalendarDate.make("2025-02-14"),
          introduction: "",
          deposit: null,
          steps: [],
          notes: "",
          staffNotes: "",
          lines: [
            {
              description: "Work",
              details: "",
              quantity: 1,
              unitPrice: Amount.Amount.make(10_000),
              discount: Rate.Rate.make(0),
              taxable: true,
            },
          ],
        }),
      );
      World.isWith(yield* sheetOf(quotePdf(quote)), { mark: "Draft", schedule: null, signing: null });
      yield* operation(Quotes.send(quote));
      const { acceptAt, mark, signing } = yield* sheetOf(quotePdf(quote));
      assert.strictEqual(mark, "");
      assert.deepStrictEqual(signing, { place: "Place, date", name: "Signature" });
      assert.include(acceptAt, quote);
    }),
  );

  test.effect("a quote of a cart has no room for a signature, as it does not say all that is ordered", () =>
    Effect.gen(function* () {
      yield* office;
      const { id } = yield* World.addCustomer("Ada");
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { id: owner } = yield* World.ownerOf(id);
      const quote = yield* Quotes.quoteOrder(id, {
        cart: { products: [World.cartProduct(plan)], domains: [], promotion: null },
        registrant: null,
        notes: "",
        referrer: null,
        recipient: World.registrant.email,
        note: "",
        days: 14,
        language: "en",
      }).pipe(Effect.provideService(Actor, { _tag: "User", id: owner, contactId: null, ip: "192.0.2.1" }));
      const { acceptAt, signing } = yield* sheetOf(quotePdf(quote));
      assert.isNull(signing);
      assert.include(acceptAt, quote);
    }),
  );

  test.effect("a credit note says what is left of its invoice, and an invoice that is paid says when", () =>
    Effect.gen(function* () {
      yield* office;
      const { id } = yield* World.addCustomer("Ada");
      const bill = { lines: [{ ...line("Work", 10_000), taxable: false }], due: World.begin };
      const invoice = yield* World.onAccount(id, Invoices.raise(bill));
      const [item] = (yield* World.invoiceNow(invoice.id)).items;
      const note = yield* operation(
        Billing.withOwnerOf(invoice.id)(
          Billing.credit(invoice.id, {
            lines: [{ id: (yield* known(Effect.succeed(item))).id, amount: Amount.NotZero.make(4_000) }],
            reason: "Two hours only",
            time: null,
            notify: false,
          }),
        ),
      );
      const sheet = yield* sheetOf(correctionPdf(note));
      World.isWith(factsOf(sheet), { Reason: "Two hours only" });
      assert.deepStrictEqual(sheet.further?.table.rows, [
        ["Total", "US$100.00"],
        [`Credit note ${sheet.number}`, "-US$40.00"],
      ]);
      assert.deepStrictEqual(sheet.further?.table.total, ["Balance due", "US$60.00"]);

      World.isWith(yield* sheetOf(invoicePdf(invoice.id)), { mark: "Balance due: US$60.00" });
      yield* World.pay(yield* World.invoiceNow(invoice.id), "pi_1");
      const paid = yield* sheetOf(invoicePdf(invoice.id));
      World.isWith(paid, { mark: "Paid on: 15 Jan 2025" });
      // There is nothing left to pay, so the account to pay to is not printed, and the total is what counts.
      assert.deepStrictEqual(Array.map(Array.filter(paid.sums, Struct.get("isTotal")), Struct.get("value")), [
        "US$100.00",
      ]);
    }),
  );

  test.effect("a ticket is what was said to each other, in the language of whoever asked", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ada Lovelace", { language: "de" });
      const admin = yield* Desk.addAdmin("Grace");
      const desk = yield* Desk.addDepartment("Desk");
      const ticket = yield* Desk.open(id, desk);
      yield* Desk.answer(admin, ticket.id, { internal: true, message: "They always ask that." });
      yield* Desk.answer(admin, ticket.id, { message: "See [the guide](https://example.com/guide)." });
      yield* World.setRules({ latestMessageFirst: true });
      const sheet = yield* sheetOf(ticketPdf(ticket.id).pipe(Desk.asAdmin(admin)));
      World.isWith(sheet, { language: "de", title: "Anfrage", number: ticket.number, items: null, notes: null });
      assert.deepStrictEqual(Array.map(sheet.talk, Struct.pick(["name", "text", "files"])), [
        { name: "Ada Lovelace", text: Desk.question.message, files: "" },
        { name: "Grace", text: "See the guide (https://example.com/guide).", files: "" },
      ]);
      // Who sees nothing of the ticket gets no document of it either.
      const elsewhere = yield* Desk.addDepartment("Sales");
      const alan = yield* Desk.addAdmin("Alan", [elsewhere]);
      yield* missing(inquiry(ticketPdf(ticket.id)).pipe(Desk.asAdmin(alan)));
    }),
  );

  test.effect("each of several invoices goes along with a reminder of them, if whoever sends it says so", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const raised = (description: string) =>
        Effect.map(
          World.onAccount(id, Invoices.raise({ lines: [line(description, 100)], due: World.begin })),
          Struct.get("id"),
        );
      const invoices = Array.make(yield* raised("Work"), yield* raised("More work"));
      yield* World.setRules({ mailsCarryDocuments: false });
      const enclosuresOf = yield* Enclosures;
      const reminder = { _tag: "PaymentReminder", invoices, payableId: null } as const;
      assert.lengthOf(yield* enclosuresOf({ ...reminder, isEnclosed: true }), 2);
      assert.deepStrictEqual(yield* enclosuresOf({ ...reminder, isEnclosed: false }), []);
    }),
  );

  test.effect("each invoice that some money has paid goes along with the mail about it", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const raised = Effect.map(
        World.onAccount(id, Invoices.raise({ lines: [line("Work", 100)], due: World.begin })),
        Struct.get("id"),
      );
      const invoices = World.sharing([yield* raised, yield* raised]);
      const transactionId = yield* World.onAccount(
        id,
        Transactions.receive({
          paidOn: World.begin,
          gateway: "Cash",
          reference: "",
          amount: Amount.Positive.make(150),
          fee: Amount.zero,
          note: "",
          invoices,
          asCredit: true,
          notify: true,
        }),
      );
      const enclosuresOf = yield* Enclosures;
      assert.lengthOf(yield* enclosuresOf({ _tag: "PaymentRecorded", transactionId }), 1);
    }),
  );

  test.effect("the operator looks as it was set up", () =>
    Effect.gen(function* () {
      yield* World.setRules({
        companyName: "Beispiel GmbH",
        documentPaper: "Letter",
        documentHeader: { en: "Since 1999", de: "Seit 1999" },
        documentFooter: { en: "Town court 12" },
        companyRegistration: "HRB 1234",
        bankAccount: "DE02120300000000202051",
        bankCode: "BYLADEM1001",
        documentFileName: "{{company}} {{date}}/{{number}}",
      });
      const { id } = yield* World.addCustomer("Ada", { address: address("DE"), language: "de" });
      const invoice = yield* World.onAccount(id, Invoices.raise({ lines: [line("Work", 100)], due: World.begin }));
      const sheet = yield* sheetOf(invoicePdf(invoice.id));
      World.isWith(sheet, {
        paper: "LETTER",
        header: "Seit 1999",
      });
      assert.deepStrictEqual(Array.takeRight(sheet.foot, 2), [
        "Handelsregister: HRB 1234\nTown court 12",
        `Zahlbar an\nBeispiel GmbH\nDE02 1203 0000 0000 2020 51\nBIC: BYLADEM1001\nReferenz: ${invoice.number}`,
      ]);
      const { name } = yield* inquiry(invoicePdf(invoice.id));
      assert.strictEqual(name, `Beispiel-GmbH-${sheet.day}-${sheet.number}.pdf`);
    }),
  );

  test.effect("many invoices is one file with those that are wanted", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ada");
      const raise = (due: CalendarDate) => World.onAccount(id, Invoices.raise({ lines: [line("Work", 100)], due }));
      const [first, second] = [yield* raise(World.begin), yield* raise(World.begin)];
      yield* operation(
        Writer.use((writer) =>
          writer.update(tables.invoices).set({ gateway: "banktransfer" }).where(eq(tables.invoices.id, second.id)),
        ),
      );
      const { sheets } = yield* printedBy(invoicesPdf({}));
      assert.deepStrictEqual(Array.map(sheets, Struct.get("number")), [first.number, second.number]);
      assert.strictEqual((yield* sheetOf(invoicesPdf({ gateway: "banktransfer" }))).number, second.number);
      assert.strictEqual(yield* inquiry(invoicesInFile({ status: "unpaid", from: World.begin })), 2);
      assert.strictEqual(yield* inquiry(invoicesInFile({ status: "paid" })), 0);
      yield* missing(inquiry(invoicesPdf({ gateway: "stripe" })));
    }),
  );
});

const columns: Table["columns"] = [
  { title: "Description", kind: "text" },
  { title: "Amount", kind: "number" },
];

const sample: Sheet = {
  language: "en",
  paper: "A4",
  header: "",
  day: CalendarDate.make("2025-01-15"),
  title: "Invoice",
  number: "INV-1",
  heading: "Invoice INV-1",
  mark: "Balance due: $10.00",
  seller: { name: "Example Ltd", lines: ["1 Street"] },
  foot: ["Example Ltd\n1 Street", "Tax ID: 12"],
  buyer: { name: "Ada", lines: ["直接門骨"] },
  facts: [{ label: "Date", value: "15 Jan 2025" }],
  subject: "",
  introduction: "",
  items: { columns, rows: [["Hosting", "$10.00"]], total: null },
  sums: [{ label: "Total", value: "$10.00", isTotal: true }],
  schedule: null,
  further: null,
  notes: null,
  acceptAt: "",
  signing: null,
  talk: [],
};

const alone = (sheet: Sheet): Printable => ({
  stationery: { logo: null },
  sheets: [sheet],
  facturX: null,
});

/** A picture of one pixel. */
const pixel =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC";

const withRows = (rows: Table["rows"]): Sheet => ({ ...sample, items: { columns, rows, total: null } });

const pagesOf = (pdf: Uint8Array) =>
  Array.fromIterable(String.matchAll(/\/Type \/Page\b/g)(new TextDecoder("latin1").decode(pdf))).length;

/** The first two parts of everything that a pattern finds. */
const all = (pattern: RegExp, text: string) =>
  Array.map(Array.fromIterable(String.matchAll(pattern)(text)), ([, one = "", other = ""]) => [one, other] as const);

/** What somebody finds, copies or has read to them: each sign that is drawn, as the table of its font says it in text. */
const textIn = (pdf: Uint8Array) => {
  const unknown = "fffd";
  const file = Buffer.from(pdf).toString("latin1");
  const object = (id: string) =>
    Option.getOrThrow(String.match(new RegExp(`(?:^|\\n)${id} 0 obj\\n(.*?)\\nendobj`, "s"))(file))[1] ?? "";
  const stream = (id: string) => {
    const [, packed = ""] = Option.getOrThrow(String.match(/\nstream\n(.*)\nendstream/s)(object(id)));
    return inflateSync(Buffer.from(packed, "latin1")).toString("latin1");
  };
  const texts = Record.fromEntries(
    Array.map(all(/\/(F\d+) (\d+) 0 R/g, file), ([name, font]) => {
      const [[table] = [""]] = all(/\/ToUnicode (\d+) 0 R/g, object(font));
      const entries = Array.flatMap(all(/\[(.*)\]/g, stream(table)), ([some]) => all(/<([^>]*)>/g, some));
      // Programs differ in what they make of anything but digits here, so nothing else may be there.
      return [name, Array.map(entries, ([text]) => (/^(?:[\da-f]{4})+$/.test(text) ? text : unknown))] as const;
    }),
  );
  const drawn = Array.flatMap(all(/\/Contents (\d+) 0 R/g, file), ([contents]) =>
    Array.flatMap(all(/\/(F\d+) [\d.]+ Tf\n(.*) TJ/g, stream(contents)), ([font, glyphs]) =>
      Array.map(
        all(/([\da-f]{4})(?=[\da-f]*>)/g, glyphs),
        ([glyph]) => texts[font]?.[globalThis.Number(`0x${glyph}`)] ?? unknown,
      ),
    ),
  );
  return Buffer.from(Array.join(drawn, ""), "hex").swap16().toString("utf16le");
};

/** As `node --watch` has it, which asks threads to tell about their modules. */
const watched = Layer.effectDiscard(
  Effect.acquireRelease(
    Effect.sync(() => vi.stubEnv("WATCH_REPORT_DEPENDENCIES", "1")),
    () => Effect.sync(() => vi.unstubAllEnvs()),
  ),
);

const printer = Thread.layer.pipe(Layer.provide([NodeServices.layer, watched]));

layer(printer, { timeout: "60 seconds" })("The printer", (test) => {
  test.effect("makes the same file of the same sheet", () =>
    Effect.gen(function* () {
      const { print } = yield* Printer;
      const [one, other, changed] = yield* Effect.all([
        print(alone(sample)),
        print(alone(sample)),
        print(alone({ ...sample, number: "2" })),
      ]);
      assert.deepStrictEqual(one, other);
      assert.notDeepEqual(one, changed);
      assert.strictEqual(pagesOf(one), 1);
    }),
  );

  test.effect("writes what can be found and copied as it was given", () =>
    Effect.gen(function* () {
      const { print } = yield* Printer;
      // Some letters are drawn as one sign, and some characters take two units.
      const given = ["Eröffnet", "effizient", "Office", "𠮷野"];
      const text = textIn(yield* print(alone(withRows(Array.map(given, (each) => [each, "$1.00"])))));
      for (const each of given) assert.include(text, each);
    }),
  );

  test.effect("keeps no invoice waiting for what people have written to each other", () =>
    Effect.gen(function* () {
      const { print } = yield* Printer;
      const said = { name: "Eve", when: "15 Jan 2025", text: String.repeat(50_000)("a\u05d0"), files: "" };
      const printed = yield* Ref.make<ReadonlyArray<string>>([]);
      const noted = (name: string, sheet: Sheet) =>
        Effect.andThen(print(alone(sheet)), Ref.update(printed, Array.append(name)));
      const ticket = { ...sample, talk: [said, said] };
      yield* Effect.all([noted("ticket", ticket), noted("ticket", ticket), noted("invoice", sample)], {
        concurrency: "unbounded",
      });
      assert.deepStrictEqual(yield* Ref.get(printed), ["invoice", "ticket", "ticket"]);
    }),
  );

  test.effect("prints a long conversation on several pages", () =>
    Effect.gen(function* () {
      const { print } = yield* Printer;
      const said = { name: "Ada", when: "15 Jan 2025", text: String.repeat(12)("Still nothing.\n"), files: "log.txt" };
      const pages = (count: number) =>
        Effect.map(print(alone({ ...sample, items: null, sums: [], talk: Array.replicate(said, count) })), pagesOf);
      assert.strictEqual(yield* pages(1), 1);
      assert.isAbove(yield* pages(12), 2);
    }),
  );

  test.effect("prints long tables on several pages", () =>
    Effect.gen(function* () {
      const { print } = yield* Printer;
      const pdf = yield* print(
        alone(withRows(Array.makeBy(120, (index) => [`Line ${index}\n· with a detail`, "$1.00"]))),
      );
      assert.isAbove(pagesOf(pdf), 3);
    }),
  );

  test.effect("copes with everything that people write", () =>
    Effect.gen(function* () {
      const { print } = yield* Printer;
      const long = String.repeat(3000)("W");
      const strange = ["", " ", "\u0000\u202E\t", long, "😀👩‍👩‍👧", "กรุงเทพมหานคร", "שלום (עולם) 12", "\uD800", "\uE000"];
      yield* print(alone(withRows(Array.map(strange, (each) => [each, long]))));
      yield* print(
        alone({
          ...withRows([]),
          sums: [{ label: long, value: long, isTotal: true }],
          title: "",
          number: "",
          heading: long,
          mark: long,
          header: long,
          foot: Array.replicate(
            Array.join(
              Array.makeBy(50, () => long),
              "\n",
            ),
            3,
          ),
          buyer: { name: long, lines: strange },
          facts: [{ label: long, value: long }],
          schedule: { title: long, rows: [{ label: long, value: long }] },
          acceptAt: long,
          signing: { place: long, name: long },
          notes: { title: long, text: Array.join(strange, "\n") },
        }),
      );
    }),
  );

  test.effect("prints many sheets into one file, with one picture and each on its own paper", () =>
    Effect.gen(function* () {
      const { print } = yield* Printer;
      const logo = { picture: pixel, width: 40, height: 40 };
      const sheets = Array.makeBy(3, (index): Sheet => ({
        ...sample,
        number: `INV-${index}`,
        paper: index === 1 ? "LETTER" : "A4",
        foot: ["Town\nBank", "DE00 0000"],
      }));
      const pdf = yield* print({ stationery: { logo }, sheets, facturX: null });
      const text = new TextDecoder("latin1").decode(pdf);
      assert.strictEqual(pagesOf(pdf), 3);
      assert.lengthOf(Array.fromIterable(String.matchAll(/\/Subtype \/Image/g)(text)), 1);
      assert.lengthOf(Array.fromIterable(String.matchAll(/\/MediaBox \[0 0 612 792\]/g)(text)), 1);
    }),
  );
});

/** Counts every sign as one wide. */
const widthOf = (runs: Line) =>
  Number.sumAll(Array.map(runs, ({ text: run }) => Array.length(Array.fromIterable(run))));
const writtenOf = (runs: Line) => Array.join(Array.map(runs, Struct.get("text")), "");

layer(NodeServices.layer)("Text", (test) => {
  test.effect("is broken into lines by the rules of its language, and loses nothing", () =>
    Effect.gen(function* () {
      const set = typeset(yield* Effect.flatMap(Fonts.find, Fonts.read));
      const samples = [
        {
          language: "en",
          given: "A word-for-word translation of a Donaudampfschifffahrtsgesellschaft (Ltd.), done.",
        },
        {
          language: "ja",
          given: "「ウェブホスティング」のご利用、ありがとうございます。次回のお支払いは１０日です！",
        },
        {
          language: "zh-Hans",
          given: "网络主机（专业版），包含“自动备份”与证书。费用：￥100，含税……谢谢！",
        },
      ] as const;
      for (const { given, language } of samples) {
        for (const width of [1, 5, 8, 13, 40]) {
          const lines = Array.map(wrap(set(given, language), width, widthOf), writtenOf);
          const withoutSpaces = String.replace(/\s/g, "");
          assert.strictEqual(withoutSpaces(Array.join(lines, "")), withoutSpaces(given));
          for (const each of lines) assert.isAtMost(Array.fromIterable(each).length, width, each);
          if (width >= 8) {
            for (const each of lines) assert.notMatch(each, /^[、。，）」”：！…ー]/u);
            for (const each of lines) assert.notMatch(each, /[（「“]$/u);
          }
        }
      }
    }),
  );

  test.effect(
    "is broken in the time that its length takes, whatever it consists of",
    () =>
      Effect.gen(function* () {
        const set = typeset(yield* Effect.flatMap(Fonts.find, Fonts.read));
        for (const unit of ["a\u05d0", "漢字", "words "]) {
          const text = String.repeat(100_000 / unit.length)(unit);
          assert.isNotEmpty(wrap(set(text, "en"), 80, widthOf));
        }
      }),
    15_000,
  );
});

const block = (height: number): Block => ({ height, draw: () => undefined });

describe("Pages", () => {
  it("hold what fits, and begin with the head of the table that they continue", () => {
    const head = block(2);
    const rows = Array.makeBy(10, () => block(3));
    const placed = paginate([{ blocks: [block(4)] }, { blocks: [head, ...rows], head, isHeaded: true }], 10);
    for (const { block: each, top } of placed) assert.isAtMost(top + each.height, 10);
    const drawn = Array.filter(placed, ({ block: each }) => each !== head);
    assert.deepStrictEqual(Array.map(Array.drop(drawn, 1), Struct.get("block")), rows);
    for (const { block: each, page, top } of placed) {
      if (top === 0 && page > 0) assert.strictEqual(each, head);
    }
  });
});
