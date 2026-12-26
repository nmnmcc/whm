import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import {
  Array,
  Context,
  Duration,
  Effect,
  FileSystem,
  Layer,
  Record,
  Redacted,
  Ref,
  Result,
  Schema,
  String,
  Struct,
} from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { TestClock } from "effect/testing";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import {
  Format,
  describe,
  type Description,
  grossOf,
  type Receiving,
  type Source,
  type Syntax,
  taxOf,
} from "#domain/Electronic";
import { Destination, Event, unconditional } from "#domain/Hooks";
import type { CustomerId, InvoiceId } from "#domain/Ids";
import { LeitwegId } from "#domain/LeitwegId";
import * as Rate from "#domain/Rate";
import { CountryCode, CurrencyCode } from "#domain/Text";
import * as Billing from "#server/Billing";
import * as CustomFields from "#server/CustomFields";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { cii } from "#server/documents/Cii";
import {
  correctionXml,
  enclosures,
  invoicePdf,
  invoiceXml,
  ownCorrectionXml,
  ownInvoiceXml,
} from "#server/documents/Documents";
import { Printer } from "#server/documents/Printer";
import * as Thread from "#server/documents/Thread";
import { ubl } from "#server/documents/Ubl";
import * as Failures from "#server/Failures";
import * as Hooks from "#server/hooks/Hooks";
import * as Invoices from "#server/Invoices";
import { Enclosures } from "#server/mail/Enclosures";
import * as Modules from "#server/Modules";
import { ModuleError } from "#server/modules/ModuleError";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import * as Peppol from "#server/Peppol";

import { placeIn, problems, sample, taxedAt } from "../support/einvoice.ts";
import * as World from "../support/world.ts";

const money = (amount: number) => Amount.Amount.make(amount);

/** Documents that differ from the sample where the rules differ. */
const unusual: ReadonlyArray<readonly [string, Source]> = [
  [
    "a reverse charge for a company in France, paid by card",
    {
      ...sample("peppol", "invoice"),
      policy: taxedAt(0, { reverseCharge: true }),
      taxName: "Autoliquidation",
      buyer: {
        ...sample("peppol", "invoice").buyer,
        name: "Société SA",
        taxId: "FR12345678901",
        address: { ...placeIn("FR"), city: "Paris", postcode: "75001" },
        peppolId: { scheme: "9957", value: "FR12345678901" },
        leitwegId: null,
        reference: "PO-7",
      },
      payment: { means: "card", account: null },
      lines: [{ description: "Server", amount: money(5000), taxable: true, attributes: [], period: null }],
      totals: { subtotal: money(5000), tax1: money(0), tax2: money(0), total: money(5000) },
    },
  ],
  [
    "prices that contain the tax, partly paid",
    {
      ...sample("xrechnung", "invoice"),
      policy: taxedAt(19, { inclusive: true }),
      lines: [
        { description: "A", amount: money(1000), taxable: true, attributes: [], period: null },
        { description: "B", amount: money(500), taxable: true, attributes: [], period: null },
      ],
      totals: { subtotal: money(1261), tax1: money(239), tax2: money(0), total: money(1500) },
      paid: money(500),
    },
  ],
  [
    "what is not subject to the tax, by an operator in the trade register",
    {
      ...sample("facturx", "invoice"),
      seller: { ...sample("facturx", "invoice").seller, registration: "HRB 12345" },
      policy: taxedAt(0),
      untaxed: { category: "O", reason: "Not taxable here" },
      lines: [{ description: "A", amount: money(1000), taxable: true, attributes: [], period: null }],
      totals: { subtotal: money(1000), tax1: money(0), tax2: money(0), total: money(1000) },
    },
  ],
  [
    "an exemption in a currency without decimals, transferred to an account that is no IBAN",
    {
      ...sample("facturx", "invoice"),
      currency: { code: CurrencyCode.make("JPY"), decimals: 0 },
      seller: {
        ...sample("facturx", "invoice").seller,
        address: { ...placeIn("JP"), city: "Tokyo", postcode: "100-0001" },
      },
      buyer: {
        ...sample("facturx", "invoice").buyer,
        address: { ...placeIn("JP"), city: "Osaka", postcode: "530-0001" },
      },
      payment: { means: null, account: { id: "1234567", bic: "", name: "Example Ltd" } },
      policy: taxedAt(0),
      lines: [{ description: "A", amount: money(1000), taxable: false, attributes: [], period: null }],
      totals: { subtotal: money(1000), tax1: money(0), tax2: money(0), total: money(1000) },
    },
  ],
];

const documents: ReadonlyArray<readonly [string, Source]> = [
  ...Array.flatMap(Format.literals, (format) =>
    Array.map(
      ["invoice", "credit_note", "debit_note"] as const,
      (kind) => [`${format} ${kind}`, sample(format, kind)] as const,
    ),
  ),
  ...unusual,
];

const documentOf = (description: Description, syntax: Syntax) => ({
  ...description,
  syntax,
  xml: syntax === "ubl" ? ubl(description) : cii(description),
});

/** What is wrong with each of the documents, in both syntaxes. */
class Verdicts extends Context.Service<Verdicts, Record.ReadonlyRecord<string, ReadonlyArray<ReadonlyArray<string>>>>()(
  "test/server/Verdicts",
) {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const all = Array.flatMap(documents, ([name, source]) =>
        Array.map(["ubl", "cii"] as const, (syntax) => ({
          name,
          ...documentOf(Result.getOrThrow(describe(source)), syntax),
        })),
      );
      const found = Array.zip(all, yield* problems(all));
      return Record.map(
        Array.groupBy(found, ([{ name }]) => name),
        Array.map(([, broken]) => broken),
      );
    }),
  );
}

layer(Verdicts.layer.pipe(Layer.provide(NodeServices.layer)), { timeout: "120 seconds" })(
  "Electronic invoices",
  (it) => {
    for (const [name] of documents) {
      it.effect(`pass every schema and rule as ${name}`, () =>
        Effect.gen(function* () {
          const verdicts = yield* Verdicts;
          assert.deepStrictEqual(verdicts[name], [[], []]);
        }),
      );
    }
  },
);

/** The operator is in Germany, adds 19 %, exempts what it does not tax, and has all that e-invoices name. */
const office = (invoiceFormat: Receiving["format"] & string) =>
  Effect.gen(function* () {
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
      companyEmail: "rechnung@beispiel.example",
      invoiceContact: "Buchhaltung",
      invoicePhone: "+49 30 1234567",
      bankAccount: "DE02120300000000202051",
      bankCode: "BYLADEM1001",
      untaxedCategory: "E",
      untaxedReason: { de: "Steuerfrei nach § 4 Nr. 8 UStG" },
      peppolId: { scheme: "9930", value: "DE123456789" },
      invoiceFormat,
    });
    yield* operation(
      Writer.use((writer) =>
        writer
          .insert(tables.taxRules)
          .values({ level: 1, name: { en: "VAT", de: "USt." }, rate: Rate.Rate.make(19_000) }),
      ),
    );
  });

const town = {
  country: CountryCode.make("DE"),
  area: "",
  locality: "Musterhausen",
  district: "",
  postcode: "12345",
  sortingCode: "",
  lines: ["Rathausplatz 1"],
};

const asUsual: Receiving = { format: null, leitwegId: null, reference: "", peppolId: null };

/** A town that gave its Leitweg-ID. */
const publicBuyer = (receiving: Partial<Receiving> = {}) =>
  World.addCustomer("Erika Mustermann", {
    company: "Stadt Musterhausen",
    address: town,
    language: "de",
    receiving: { ...asUsual, leitwegId: LeitwegId.make("04011000-1234512345-06"), ...receiving },
  });

const line = (description: string, amount: number, taxable = true) => ({
  kind: "manual" as const,
  description,
  amount: Amount.Amount.make(amount),
  taxable,
});

const raise = (customerId: CustomerId) =>
  World.onAccount(
    customerId,
    Invoices.raise({
      lines: [line("Hosting", 1000), line("Domain", 1200), line("Gutschein", 500, false)],
      due: World.begin,
      owed: true,
    }),
  );

const electronicOf = (id: InvoiceId) => Effect.map(World.invoiceNow(id), ({ electronic }) => electronic);

const read = (file: { readonly content: Uint8Array }) => new TextDecoder().decode(file.content);

/** What breaks a rule in a description, in a syntax. */
const broken = (description: Description, syntax: Syntax) =>
  Effect.map(problems([documentOf(description, syntax)]), Array.flatten);

/** What would be printed for an invoice. */
const printed = (id: InvoiceId) =>
  Effect.flatMap(inquiry(invoicePdf(id)), (file) => Effect.orDie(Schema.decodeEffect(World.Printed)(read(file))));

const world = Layer.merge(Layer.provideMerge(enclosures, World.layer), NodeServices.layer);

layer(world, { buildPerTest: true, timeout: "120 seconds" })("An e-invoice", (it) => {
  it.effect("is kept with an invoice for an account that receives one, as its document says", () =>
    Effect.gen(function* () {
      yield* office("pdf");
      const { id: customerId } = yield* publicBuyer({ format: "xrechnung" });
      const { id } = yield* raise(customerId);
      const invoice = yield* World.invoiceNow(id);
      const description = yield* known(Effect.succeed(invoice.electronic ?? undefined));
      World.isWith(description, {
        format: "xrechnung",
        type: "380",
        number: invoice.number,
        buyerReference: "04011000-1234512345-06",
      });
      assert.strictEqual(grossOf(description), invoice.total);
      assert.strictEqual(taxOf(description), invoice.tax1);
      assert.deepStrictEqual(yield* broken(description, "ubl"), []);
      assert.deepStrictEqual(yield* broken(description, "cii"), []);

      const file = yield* inquiry(invoiceXml(id, "ubl"));
      World.isWith(file, { type: "application/xml" });
      assert.isTrue(String.endsWith(".xml")(file.name));
      assert.strictEqual(read(file), ubl(description));
      assert.strictEqual(read(yield* inquiry(ofAccount(customerId)(ownInvoiceXml(id, "cii")))), cii(description));
      const { id: stranger } = yield* World.addCustomer();
      const strange = yield* Effect.flip(inquiry(ofAccount(stranger)(ownInvoiceXml(id, "ubl"))));
      World.isWith(strange, { _tag: "NotFound" });
    }).pipe(Effect.scoped),
  );

  it.effect(
    "is kept for staff for an account that receives the PDF alone, if the rules allow one, and refuses nothing",
    () =>
      Effect.gen(function* () {
        yield* office("pdf");
        const { id: customerId } = yield* publicBuyer();
        const { id } = yield* raise(customerId);
        const description = yield* known(Effect.map(electronicOf(id), (found) => found ?? undefined));
        World.isWith(description, { format: "pdf", type: "380" });
        assert.deepStrictEqual(yield* broken(description, "ubl"), []);
        assert.strictEqual(read(yield* inquiry(invoiceXml(id, "ubl"))), ubl(description));
        assert.isNull((yield* printed(id)).facturX);
        // Without an address of its buyer, an invoice cannot have one, and is issued all the same.
        const { id: unknown } = yield* World.addCustomer("Ada");
        const { id: plain } = yield* raise(unknown);
        assert.isNull(yield* electronicOf(plain));
        World.isWith(yield* Effect.flip(inquiry(invoiceXml(plain, "ubl"))), { _tag: "NotFound" });
      }),
  );

  it.effect("names the custom fields that its invoice prints, in the note and as attributes of the lines", () =>
    Effect.gen(function* () {
      yield* office("xrechnung");
      const productId = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { id: customerId } = yield* publicBuyer();
      const { id: serviceId } = yield* World.running(customerId, productId);
      yield* World.addField({ _tag: "Customers" }, "office", { name: { en: "Office", de: "Amt" }, onInvoice: true });
      yield* World.addField({ _tag: "Product", productId }, "system", { onInvoice: true });
      yield* World.onAccount(
        customerId,
        Effect.gen(function* () {
          yield* CustomFields.answer({ _tag: "Customer", customerId }, { office: Redacted.make("Bauamt") }, "staff");
          const system = { system: Redacted.make("Debian") };
          yield* CustomFields.answer({ _tag: "Service", serviceId, productId }, system, "staff");
        }),
      );
      const { id } = yield* World.onAccount(
        customerId,
        Invoices.raise({
          lines: [{ ...line("Server", 1000), kind: "service", serviceId }, line("Anfahrt", 500)],
          due: World.begin,
          notes: "Danke!",
        }),
      );
      const description = yield* known(Effect.map(electronicOf(id), (found) => found ?? undefined));
      assert.strictEqual(description.note, "Danke!\nAmt: Bauamt");
      assert.deepStrictEqual(Array.map(description.lines, Struct.get("attributes")), [
        [{ name: "system", value: "Debian" }],
        [],
      ]);
      assert.deepStrictEqual(yield* broken(description, "ubl"), []);
      assert.deepStrictEqual(yield* broken(description, "cii"), []);
    }).pipe(Effect.scoped),
  );

  it.effect("refuses an invoice that would break a rule before it is issued", () =>
    Effect.gen(function* () {
      yield* office("xrechnung");
      const { id: customerId } = yield* World.addCustomer("Ada", { address: town });
      const refused = yield* Effect.flip(raise(customerId));
      World.isWith(refused, { _tag: "Refused", rule: "einvoice_buyer_reference" });
      const { read: reading } = yield* Database;
      assert.lengthOf(yield* reading.query.invoices.findMany({ where: { customerId } }), 0);
    }),
  );

  it.effect("follows its invoice to its credit notes and debit notes", () =>
    Effect.gen(function* () {
      yield* office("peppol");
      const { id: customerId } = yield* publicBuyer({ peppolId: { scheme: "0204", value: "04011000-1234512345-06" } });
      const { id } = yield* raise(customerId);
      const invoice = yield* World.invoiceNow(id);
      const [hosting] = invoice.items;
      const { id: itemId } = yield* known(Effect.succeed(hosting));
      const changed = Billing.withOwnerOf(id);
      yield* operation(
        changed(
          Billing.credit(id, {
            lines: [{ id: itemId, amount: Amount.NotZero.make(400) }],
            reason: "Nicht geliefert",
            time: null,
            notify: false,
          }),
        ),
      );
      yield* operation(
        changed(
          Billing.debit(id, {
            lines: [{ description: "Anfahrt", amount: Amount.Positive.make(300), taxable: true }],
            reason: "Vergessen",
            due: CalendarDate.make("2025-02-01"),
            notify: false,
          }),
        ),
      );
      const { read: reading } = yield* Database;
      const notes = yield* reading.query.corrections.findMany({ where: { invoiceId: id }, orderBy: { id: "asc" } });
      const described = yield* Effect.forEach(notes, ({ electronic }) =>
        known(Effect.succeed(electronic ?? undefined)),
      );
      assert.deepStrictEqual(
        Array.map(described, ({ dueOn, format, preceding, type }) => [format, type, dueOn, preceding?.number]),
        [
          ["peppol", "381", null, invoice.number],
          ["peppol", "383", "2025-02-01", invoice.number],
        ],
      );
      assert.deepStrictEqual(
        Array.map(Array.zip(notes, described), ([{ total }, description]) => grossOf(description) - total),
        [0, 0],
      );
      for (const description of described) {
        assert.deepStrictEqual(yield* broken(description, "ubl"), []);
      }
      // Each of them waits for an access point.
      assert.deepStrictEqual(
        Array.map(yield* deliveriesOf(id), ([kind, state]) => [kind, state]),
        [
          ["invoice", "waiting"],
          ["credit_note", "waiting"],
          ["debit_note", "waiting"],
        ],
      );
      const [first] = notes;
      const { id: noteId } = yield* known(Effect.succeed(first));
      assert.strictEqual(
        read(yield* inquiry(correctionXml(noteId, "ubl"))),
        ubl(yield* known(Effect.succeed(described[0]))),
      );
      const { id: stranger } = yield* World.addCustomer();
      World.isWith(yield* Effect.flip(inquiry(ofAccount(stranger)(ownCorrectionXml(noteId, "cii")))), {
        _tag: "NotFound",
      });
    }).pipe(Effect.scoped),
  );

  it.effect("goes with the mails about its document as the account receives it", () =>
    Effect.gen(function* () {
      yield* office("pdf");
      const enclosuresOf = yield* Enclosures;
      const filesFor = (receiving: Partial<Receiving>) =>
        Effect.gen(function* () {
          const { id: customerId } = yield* publicBuyer(receiving);
          const { id } = yield* raise(customerId);
          const files = yield* enclosuresOf({ _tag: "InvoiceCreated", invoiceId: id });
          // A mail that staff write about it has the same.
          const written = yield* enclosuresOf({
            _tag: "Custom",
            about: { _tag: "Invoice", id },
            draft: {},
            templateId: null,
            isMarketing: false,
          });
          assert.deepStrictEqual(written, files);
          return Array.map(files, ({ name, type }) => [String.slice(-4)(name), type]);
        });
      assert.deepStrictEqual(yield* filesFor({}), [[".pdf", "application/pdf"]]);
      assert.deepStrictEqual(yield* filesFor({ format: "facturx" }), [[".pdf", "application/pdf"]]);
      assert.deepStrictEqual(yield* filesFor({ format: "xrechnung" }), [
        [".pdf", "application/pdf"],
        [".xml", "application/xml"],
      ]);
      assert.deepStrictEqual(
        yield* filesFor({ format: "peppol", peppolId: { scheme: "0204", value: "04011000-1234512345-06" } }),
        [[".pdf", "application/pdf"]],
      );
    }),
  );

  it.effect("of Factur-X is carried by the PDF of its invoice, and only there", () =>
    Effect.gen(function* () {
      yield* office("facturx");
      const { id: customerId } = yield* publicBuyer();
      const { id } = yield* raise(customerId);
      const description = yield* known(Effect.map(electronicOf(id), (found) => found ?? undefined));
      assert.strictEqual((yield* printed(id)).facturX, cii(description));
      yield* World.setRules({ invoiceFormat: "pdf" });
      const { id: other } = yield* raise(customerId);
      assert.isNull((yield* printed(other)).facturX);
    }),
  );
});

/** The access point of the operator, in use. */
const accessPoint = Modules.saveAccessPoint({
  name: "einvoicebe",
  enabled: true,
  settings: { apiKey: Redacted.make("api-1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d") },
});

const toTown = { scheme: "0204", value: "04011000-1234512345-06" } as const;

/** How the documents of an invoice went, each as its state and those before, the newest first. */
const deliveriesOf = (id: InvoiceId) =>
  Effect.map(inquiry(Peppol.deliveriesOf(id)), (found) =>
    Array.map(found, ({ kind, state, steps }) => [kind, state, Array.map(steps, Struct.get("state"))] as const),
  );

const handed = World.Outside.use(({ peppol }) => Ref.get(peppol));

/** A program that is told how deliveries go on. */
const listening = operation(
  Hooks.add({
    name: "Books",
    enabled: true,
    events: ["DeliveryChanged"],
    conditions: unconditional,
    withContact: false,
    language: "en",
    destination: Destination.make({ _tag: "Program", url: "https://books.example/events" }),
  }),
);

/** The states of deliveries that the program was told of, in the order of telling. */
const toldStates = World.Outside.use(({ told }) =>
  Effect.flatMap(Ref.get(told), (all) =>
    Effect.forEach(all, ({ body }) =>
      Effect.map(Schema.decodeEffect(Schema.fromJsonString(Schema.toCodecJson(Event)))(body), ({ activity }) =>
        activity._tag === "DeliveryChanged" ? activity.state : activity._tag,
      ),
    ),
  ),
);

/** Lets time pass, after which the access point is asked again about what is on its way. */
const later = Effect.gen(function* () {
  yield* TestClock.adjust(Duration.hours(1));
  yield* Peppol.orderLooks;
  yield* World.work;
});

layer(world, { buildPerTest: true, timeout: "120 seconds" })("A delivery through Peppol", (it) => {
  it.effect("hands each document to the access point once, and follows it until it has arrived", () =>
    Effect.gen(function* () {
      yield* office("peppol");
      yield* accessPoint;
      yield* listening;
      const { id: customerId } = yield* publicBuyer({ format: "peppol", peppolId: toTown });
      const { id } = yield* raise(customerId);
      assert.deepStrictEqual(yield* deliveriesOf(id), [["invoice", "waiting", ["waiting"]]]);
      assert.include(yield* World.waiting, "deliver");
      yield* World.work;

      const description = yield* known(Effect.map(electronicOf(id), (found) => found ?? undefined));
      const [document] = yield* handed;
      World.isWith(document, {
        reference: "doc-1",
        ubl: ubl(description),
        route: { sender: { scheme: "9930", value: "DE123456789" }, receiver: toTown },
      });
      assert.deepStrictEqual(yield* deliveriesOf(id), [["invoice", "transit", ["transit", "waiting"]]]);

      yield* later;
      assert.deepStrictEqual(yield* deliveriesOf(id), [["invoice", "transit", ["transit", "waiting"]]]);
      yield* World.progressAt("doc-1", { state: "delivered" });
      yield* later;
      yield* later;
      assert.deepStrictEqual(yield* deliveriesOf(id), [["invoice", "delivered", ["delivered", "transit", "waiting"]]]);
      assert.deepStrictEqual(yield* toldStates, ["transit", "delivered"]);
      assert.strictEqual(yield* World.mailsOf("StaffDelivery"), 1);
      const calls = yield* World.Outside.use(({ calls: all }) => Ref.get(all));
      assert.deepStrictEqual(
        Array.filter(calls, (call) => !String.startsWith("check")(call)),
        ["upload", "send doc-1", "progress doc-1", "progress doc-1"],
      );
    }),
  );

  it.effect("that failed is given up, and sends the same document again when staff have it done again", () =>
    Effect.gen(function* () {
      yield* office("peppol");
      yield* accessPoint;
      const { id: customerId } = yield* publicBuyer({ format: "peppol", peppolId: toTown });
      const { id } = yield* raise(customerId);
      yield* World.work;
      yield* World.progressAt("doc-1", { state: "failed", detail: "Receiver unknown" });
      yield* later;
      assert.deepStrictEqual(yield* deliveriesOf(id), [["invoice", "failed", ["failed", "transit", "waiting"]]]);
      assert.strictEqual(yield* World.mailsOf("StaffDelivery"), 1);
      const [failure] = yield* World.failures;
      const given = yield* known(Effect.succeed(failure));
      World.isWith(given.job, { _tag: "Deliver" });
      World.isWith(given.trouble, { _tag: "Rule", rule: "einvoice_undelivered" });
      const [step] = yield* inquiry(Peppol.deliveriesOf(id));
      World.isWith(step?.steps[0], { state: "failed", detail: "Receiver unknown" });

      yield* operation(Failures.retry(given.id));
      yield* World.work;
      assert.deepStrictEqual(yield* deliveriesOf(id), [
        ["invoice", "transit", ["transit", "failed", "transit", "waiting"]],
      ]);
      assert.lengthOf(yield* handed, 1);
    }),
  );

  it.effect("waits for an access point, and fails in its words when it refuses the document", () =>
    Effect.gen(function* () {
      yield* office("peppol");
      const { id: customerId } = yield* publicBuyer({ format: "peppol", peppolId: toTown });
      const { id } = yield* raise(customerId);
      yield* World.work;
      assert.deepStrictEqual(yield* deliveriesOf(id), [["invoice", "waiting", ["waiting"]]]);
      const [waiting] = yield* World.failures;
      World.isWith(waiting?.trouble, { _tag: "Rule", rule: "einvoice_no_access_point" });

      yield* accessPoint;
      yield* World.Outside.use(({ trouble }) =>
        Ref.set(trouble, new ModuleError({ reason: "Refused", detail: "Document UBL is not valid" })),
      );
      yield* operation(Failures.retry(yield* known(Effect.succeed(waiting?.id))));
      yield* World.work;
      const [delivery] = yield* inquiry(Peppol.deliveriesOf(id));
      World.isWith(delivery, { state: "failed" });
      World.isWith(delivery?.steps[0], { state: "failed", detail: "Document UBL is not valid" });
      assert.lengthOf(yield* handed, 0);
    }),
  );
});

const printer = Thread.layer.pipe(Layer.provideMerge(NodeServices.layer));

layer(printer, { timeout: "120 seconds" })("A Factur-X", (it) => {
  it.effect("is a PDF/A-3 that carries its invoice as veraPDF wants it", () =>
    Effect.gen(function* () {
      const { print } = yield* Printer;
      const description = Result.getOrThrow(describe(sample("facturx", "invoice")));
      const facturX = cii(description);
      const pdf = yield* print({
        stationery: { logo: null },
        sheets: [
          {
            language: "de",
            paper: "A4",
            day: CalendarDate.make("2026-12-01"),
            header: "",
            title: "Rechnung",
            number: description.number,
            heading: `Rechnung ${description.number}`,
            mark: "Noch zu zahlen: 100,00 €",
            seller: { name: "Beispiel GmbH", lines: ["Weg 1", "10115 Berlin"] },
            buyer: { name: "Stadt Musterhausen", lines: ["Rathausplatz 1", "12345 Musterhausen"] },
            foot: ["Beispiel GmbH\nWeg 1\n10115 Berlin"],
            facts: [{ label: "Währung", value: "EUR" }],
            subject: "",
            introduction: "",
            items: { columns: [{ title: "Beschreibung", kind: "text" }], rows: [["Hosting"]], total: null },
            sums: [{ label: "Bruttobetrag", value: "100,00 €", isTotal: true }],
            schedule: null,
            further: null,
            notes: null,
            acceptAt: "",
            signing: null,
            talk: [],
          },
        ],
        facturX,
      });
      const text = new TextDecoder("latin1").decode(pdf);
      assert.include(text, "/AFRelationship /Alternative");
      assert.include(text, "(factur-x.xml)");
      assert.include(text, "<fx:ConformanceLevel>EN 16931</fx:ConformanceLevel>");
      const fs = yield* FileSystem.FileSystem;
      const file = yield* fs.makeTempFileScoped({ suffix: ".pdf" });
      yield* fs.writeFile(file, pdf);
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
      const report = yield* spawner.string(ChildProcess.make("verapdf", ["--flavour", "3a", "--format", "text", file]));
      assert.match(report, /^PASS /u);
    }).pipe(Effect.scoped),
  );
});
