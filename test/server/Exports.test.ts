import { assert, layer } from "@effect/vitest";
import { Array, Effect, Exit, Schema, Stream, String } from "effect";

import { Activity } from "#domain/Activity";
import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import { columnsIn, ExportContents, ExportInput, ExportKind } from "#domain/Exports";
import type { ExportId } from "#domain/Ids";
import * as Rate from "#domain/Rate";
import * as Billables from "#server/Billables";
import * as Billing from "#server/Billing";
import { Database } from "#server/database/Database";
import * as Exports from "#server/Exports";
import * as Invoices from "#server/Invoices";
import * as Ledger from "#server/Ledger";
import { inquiry, operation } from "#server/Operation";
import * as Quotes from "#server/Quotes";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const decode = Schema.decodeUnknownExit(ExportInput);

const fileOf = (id: ExportId, language: "en" | "de" = "en") =>
  inquiry(
    Effect.gen(function* () {
      const { content, name } = yield* Exports.file(id, { language, timeZone: null });
      // The mark at the beginning is a part of it.
      return { name, text: new TextDecoder("utf-8", { ignoreBOM: true }).decode(yield* Stream.mkUint8Array(content)) };
    }),
  );

const keep = (input: typeof ExportInput.Encoded) =>
  Effect.flatMap(Schema.decodeEffect(ExportInput)(input), (decoded) => operation(Exports.add(decoded)));

/** The rows of the file of an export with some columns and filters. */
const rowsOf = (kind: ExportKind) =>
  Effect.fnUntraced(function* (columns: ReadonlyArray<string>, filters: (typeof ExportInput.Encoded)["filters"] = []) {
    const { text } = yield* fileOf(yield* keep({ name: "Some", kind, columns, filters }));
    return Array.drop(Array.dropRight(String.split(text, "\r\n"), 1), 1);
  });

const namesOf = (filters: (typeof ExportInput.Encoded)["filters"]) => rowsOf("customers")(["customer"], filters);

const isTaken = (columns: ReadonlyArray<string>, filters: ReadonlyArray<object> = []) =>
  Exit.isSuccess(decode({ name: "Some", kind: "domains", columns, filters }));

/** Customers with names from several scripts, one of whom would like to run something in a spreadsheet. */
const customers = Effect.gen(function* () {
  const named = [
    { name: "Jürgen Weiß", company: "Bäckerei Weiß", status: "active", credit: 1250 },
    { name: "山田 太郎", company: "株式会社山田", status: "active", credit: 0 },
    { name: "=HYPERLINK(1)", company: "50% & more_", status: "closed", credit: 99 },
  ] as const;
  return yield* Effect.forEach(named, ({ company, credit, name, status }) =>
    Effect.tap(World.addCustomer(name, { company, status, language: "de" }), ({ id }) =>
      credit === 0
        ? Effect.void
        : World.onAccount(id, Ledger.grant(Amount.Amount.make(credit), { _tag: "Adjusted", note: "" })),
    ),
  );
});

layer(World.layer, { buildPerTest: true })("Exports", (test) => {
  test.effect("are tables that a spreadsheet of the reader opens as they are meant, and that do nothing in it", () =>
    Effect.gen(function* () {
      yield* customers;
      const id = yield* keep({
        name: "Customers with credit",
        kind: "customers",
        columns: ["credit", "customer", "company", "status", "language"],
        filters: [],
      });

      const { name, text } = yield* fileOf(id);
      assert.strictEqual(name, `Customers with credit ${World.begin}.csv`);
      // The columns are in the order in which they were chosen.
      assert.strictEqual(
        text,
        "\uFEFFCredit,Customer,Company,Status,Language\r\n" +
          "0.99,'=HYPERLINK(1),50% & more_,Closed,Deutsch\r\n" +
          "12.50,Jürgen Weiß,Bäckerei Weiß,Active,Deutsch\r\n" +
          "0.00,山田 太郎,株式会社山田,Active,Deutsch\r\n",
      );
      const german = yield* fileOf(id, "de");
      assert.include(german.text, "\uFEFFGuthaben;Kundenname;Firma;Status;Sprache\r\n");
      assert.include(german.text, "12,50;Jürgen Weiß;Bäckerei Weiß;Aktiv;Deutsch\r\n");
    }),
  );

  test.effect("have only the rows that pass every filter, each asked of what its column shows", () =>
    Effect.gen(function* () {
      yield* customers;

      assert.deepStrictEqual(yield* namesOf([{ column: "company", test: "contains", value: "WEISS" }]), []);
      assert.deepStrictEqual(yield* namesOf([{ column: "company", test: "contains", value: "weiß" }]), ["Jürgen Weiß"]);
      // Signs that mean anything to the database mean themselves.
      assert.deepStrictEqual(yield* namesOf([{ column: "company", test: "contains", value: "% & more_" }]), [
        "'=HYPERLINK(1)",
      ]);
      assert.deepStrictEqual(yield* namesOf([{ column: "status", test: "is", value: "active" }]), [
        "Jürgen Weiß",
        "山田 太郎",
      ]);
      // An amount is written in whole units, as the column shows it.
      assert.deepStrictEqual(yield* namesOf([{ column: "credit", test: "atLeast", value: 0.99 }]), [
        "'=HYPERLINK(1)",
        "Jürgen Weiß",
      ]);
      assert.deepStrictEqual(
        yield* namesOf([
          { column: "credit", test: "atLeast", value: 0.99 },
          { column: "status", test: "is", value: "active" },
        ]),
        ["Jürgen Weiß"],
      );
      assert.deepStrictEqual(yield* namesOf([{ column: "registeredOn", test: "until", value: "2000-01-01" }]), []);
    }),
  );

  test.effect("show their first rows before they are saved, and how many each of them has now", () =>
    Effect.gen(function* () {
      yield* Effect.forEach(Array.range(1, 8), (index) => World.addCustomer(`Customer ${index}`));
      const wanted = yield* Schema.decodeEffect(ExportContents)({
        kind: "customers",
        columns: ["customer"],
        filters: [],
      });
      const { count, rows } = yield* inquiry(Exports.preview(wanted));
      assert.strictEqual(count, 8);
      assert.deepStrictEqual(
        rows,
        Array.makeBy(6, (index) => [{ _tag: "Text", value: `Customer ${index + 1}` }]),
      );
      const [all, one] = yield* Effect.forEach(
        [[], [{ column: "customer", test: "contains", value: "Customer 3" }]] as const,
        (filters) => keep({ name: "Some", kind: "customers", columns: ["customer"], filters }),
      );
      const id = yield* keep({ name: "Domains", kind: "domains", columns: ["domain"], filters: [] });
      // The number of those with credit tells of money already.
      const rich = yield* keep({
        name: "With credit",
        kind: "customers",
        columns: ["customer"],
        filters: [{ column: "credit", test: "atLeast", value: 0 }],
      });
      yield* Desk.addAdmin("Ada");
      const figures = Desk.asAdmin(yield* Desk.addClerk("Kim", ["customers", "services"]))(inquiry(Exports.figures));
      assert.sameDeepMembers(yield* figures, [
        { id: all, count: 8 },
        { id: one, count: 1 },
        { id, count: 0 },
      ]);
      assert.deepInclude(yield* inquiry(Exports.figures), { id: rich, count: 8 });
    }),
  );

  test.effect("list each kind with all of its columns", () =>
    Effect.gen(function* () {
      yield* customers;
      const buyer = yield* World.addCustomer();
      const productId = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice } = yield* World.order(buyer.id, { products: [World.cartProduct(productId)] });
      yield* World.pay(invoice, "A-1");
      yield* Effect.forEach(
        ExportKind.literals,
        (kind) =>
          Effect.gen(function* () {
            const columns = Array.map(columnsIn(kind), ([column]) => column);
            const id = yield* keep({ name: kind, kind, columns, filters: [] });
            const { text } = yield* fileOf(id);
            const [titles] = String.split(text, "\r\n");
            assert.strictEqual(String.split(titles, ",").length, columns.length, kind);
          }),
        { discard: true },
      );
    }),
  );

  test.effect("of invoices mix nothing into a sum that is no invoice, and tell what is left to pay", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const write = Effect.fnUntraced(function* (amount: number, isPublished: boolean) {
        const line = { description: "Work", amount: Amount.Amount.make(amount), taxable: false };
        const written = Billing.write({ due: CalendarDate.make("2025-02-01"), notes: "", lines: [line] });
        const id = yield* World.onAccount(customerId, written);
        if (isPublished) yield* World.onAccount(customerId, Invoices.publish(id, false));
        return id;
      });
      yield* write(700, false);
      const id = yield* write(1000, true);
      yield* World.pay({ id, customerId }, "A-1", 300);
      const { lines } = yield* inquiry(Billing.staffView(id));
      yield* World.onAccount(
        customerId,
        Billing.credit(id, {
          lines: Array.map(lines, (line) => ({ id: line.id, amount: Amount.Positive.make(200) })),
          reason: "Not delivered",
          time: null,
          notify: false,
        }),
      );
      yield* World.setRules({ proformaNumbers: { format: "PF-{NUMBER}", restarts: "never" } });
      yield* write(500, true);

      const inFile = rowsOf("invoices");
      assert.deepStrictEqual(yield* inFile(["total"]), ["10.00"]);
      assert.deepStrictEqual(yield* inFile(["total", "adjusted", "paid", "balance"]), ["10.00,-2.00,3.00,5.00"]);
      assert.deepStrictEqual(yield* inFile(["number", "proforma", "status"]), ["INV-1,No,Unpaid"]);
      // A credit note takes away from the invoices, and the line says how much of it that was.
      assert.deepStrictEqual(yield* rowsOf("corrections")(["kind", "invoice", "reason", "total"]), [
        "Credit note,INV-1,Not delivered,-2.00",
      ]);
      assert.deepStrictEqual(yield* rowsOf("lines")(["number", "description", "amount", "credited"]), [
        "INV-1,Work,10.00,2.00",
      ]);
      const drafts = [{ column: "status", test: "is", value: "draft" }] as const;
      assert.deepStrictEqual(yield* inFile(["status", "total"], drafts), ["Draft,7.00"]);
      const proformas = [{ column: "proforma", test: "is", value: "true" }] as const;
      assert.deepStrictEqual(yield* inFile(["number", "proforma", "balance"], proformas), ["PF-1,Yes,5.00"]);
    }),
  );

  test.effect("have what customers pay for work and what quotes come to, as their pages say it", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ann");
      const item = { taxable: true, plan: { _tag: "Held" }, note: "" } as const;
      const rate = Amount.Amount.make(8005);
      yield* World.onAccount(
        id,
        Effect.andThen(
          Billables.add({ ...item, description: "Help", worth: { _tag: "Hours", hours: 1.25, rate } }),
          Billables.add({ ...item, description: "Move", worth: { _tag: "Fixed", amount: Amount.Amount.make(500) } }),
        ),
      );
      assert.deepStrictEqual(yield* rowsOf("billables")(["description", "hours", "invoice", "amount"]), [
        "Help,1.25,,100.06",
        "Move,,,5.00",
      ]);

      const line = {
        description: "Setup",
        details: "",
        quantity: 3,
        unitPrice: Amount.Amount.make(333),
        discount: Rate.Rate.make(Rate.whole / 10),
        taxable: true,
      };
      const values = {
        subject: "A new website",
        validUntil: CalendarDate.make("2025-02-01"),
        introduction: "",
        notes: "",
        staffNotes: "",
        deposit: null,
        steps: [],
        lines: [line],
      };
      yield* operation(Quotes.create({ ...values, recipient: { _tag: "Customer", id } }));
      // 9.99 less 1.00 of discount.
      assert.deepStrictEqual(yield* rowsOf("quotes")(["customer", "stage", "subtotal"]), ["Ann,Draft,8.99"]);

      const { id: buyer } = yield* World.addCustomer("Lena");
      yield* World.running(buyer, yield* World.addProduct({ prices: { monthly: 1000 } }));
      assert.deepStrictEqual(yield* rowsOf("orders")(["customer", "status", "total"]), ["Lena,Accepted,10.00"]);
    }),
  );

  test("take only columns and filters that the kind has", () => {
    assert.isTrue(isTaken(["domain", "registrar"], [{ column: "registrar", test: "is", value: "namesilo" }]));
    assert.isFalse(isTaken([]));
    assert.isFalse(isTaken(["domain", "domain"]));
    assert.isFalse(isTaken(["company"]));
    assert.isFalse(isTaken(["nothing"]));
    assert.isFalse(isTaken(["domain"], [{ column: "company", test: "contains", value: "a" }]));
    assert.isFalse(isTaken(["domain"], [{ column: "recurring", test: "contains", value: "a" }]));
    assert.isFalse(isTaken(["domain"], [{ column: "registrar", test: "is", value: "No Name" }]));
    assert.isFalse(isTaken(["domain"], [{ column: "expiresOn", test: "from", value: "soon" }]));
    assert.isFalse(isTaken(["domain"], Array.replicate({ column: "domain", test: "contains", value: "a" }, 6)));
  });

  test.effect("are kept, changed and removed in the log", () =>
    Effect.gen(function* () {
      const id = yield* keep({ name: "Domains", kind: "domains", columns: ["domain"], filters: [] });
      const changed = yield* Schema.decodeEffect(ExportInput)({
        name: "All domains",
        kind: "domains",
        columns: ["domain", "expiresOn"],
        filters: [],
      });
      yield* operation(Exports.edit(id, changed));
      assert.deepStrictEqual((yield* inquiry(Exports.get(id))).columns, ["domain", "expiresOn"]);
      yield* operation(Exports.remove(id));
      assert.isTrue(Exit.isFailure(yield* Effect.exit(inquiry(Exports.get(id)))));

      const { read } = yield* Database;
      const logged = Array.filter(
        Array.map(yield* read.query.activities.findMany(), ({ activity }) => activity),
        Schema.is(Activity),
      );
      assert.deepStrictEqual(
        Array.filter(logged, (activity) => "record" in activity && activity.record === "export"),
        [
          { _tag: "RecordSaved", record: "export", name: "Domains" },
          { _tag: "RecordSaved", record: "export", name: "All domains" },
          { _tag: "RecordDeleted", record: "export", name: "All domains" },
        ],
      );
    }),
  );
});
