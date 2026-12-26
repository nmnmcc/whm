/** What comes from another system: that all of it comes or nothing, once, and as it was. */
import { NodeHttpServer } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { hashSync } from "bcryptjs";
import { eq } from "drizzle-orm";
import { Array, DateTime, Effect, Layer, Order, Record, Redacted, Ref, Schema, Stream, String, Struct } from "effect";
import { HttpEffect } from "effect/http";

import { ImportOrder } from "#domain/api/Imports";
import { CalendarDate } from "#domain/CalendarDate";
import { ExportInput } from "#domain/Exports";
import { type ImportFault, ImportFile, type ImportMode, ImportPlan, type ImportReport } from "#domain/Imports";
import type { Permission } from "#domain/Permission";
import type { Settings } from "#domain/Settings";
import { Email } from "#domain/Text";
import { Actor } from "#server/Actor";
import * as Books from "#server/Books";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { enclosures, invoicePdf } from "#server/documents/Documents";
import * as Erasure from "#server/Erasure";
import * as Exports from "#server/Exports";
import { Backend } from "#server/http/Backend";
import * as Imports from "#server/Imports";
import { refusedIn } from "#server/imports/Reading";
import * as Sample from "#server/imports/Sample";
import * as Journal from "#server/Journal";
import * as Merging from "#server/Merging";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import * as Reports from "#server/Reports";
import { Vault } from "#server/security/Vault";
import * as Staff from "#server/Staff";

import { jsonOf, origin } from "../support/calls.ts";
import { addAdmin, addDepartment, answerOf } from "../support/desk.ts";
import * as World from "../support/world.ts";

type Lines = ReadonlyArray<Readonly<Record<string, string>>>;
type Records = Readonly<Partial<Record<ImportFile, Lines>>>;

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);

const quoted = (cell: string): string => `"${String.replaceAll('"', '""')(cell)}"`;

/** Writes a file as another system or a spreadsheet would. */
const sheetOf = (lines: Lines): Uint8Array => {
  const columns = Array.dedupe(Array.flatMap(lines, Struct.keys));
  const rows = Array.map(lines, (line) => Array.map(columns, (column) => line[column] ?? ""));
  return bytes(
    Array.join(
      Array.map([columns, ...rows], (row) => Array.join(Array.map(row, quoted), ",")),
      "\r\n",
    ),
  );
};

const written = (records: Records): Imports.Files =>
  Record.fromEntries(
    Array.flatMap(ImportFile.literals, (file) => {
      const lines = records[file];
      return lines === undefined ? [] : [[file, sheetOf(lines)] as const];
    }),
  );

// oxlint-disable-next-line effecttsgo/schema-sync -- What tests write here is a plan.
const planOf = Schema.decodeSync(ImportPlan);
const plan = (values: Partial<typeof ImportPlan.Encoded> = {}) => planOf({ source: "old", ...values });

const inEarnest: ImportMode = { isTrial: false, isPartial: false };
const trial: ImportMode = { isTrial: true, isPartial: false };
const partly: ImportMode = { isTrial: false, isPartial: true };

const run = (records: Records, mode = inEarnest, values: Partial<typeof ImportPlan.Encoded> = {}) =>
  Imports.perform(written(records), plan(values), mode);

/** What became of each record, by its kind and its ID there. */
const outcomes = ({ entries }: ImportReport) =>
  Record.fromEntries(Array.map(entries, ({ id, kind, outcome }) => [`${kind} ${id}`, outcome] as const));

/** What is wrong, with where it is. */
const problems = ({ entries, faults }: ImportReport) =>
  Array.map(
    [...faults, ...Array.flatMap(entries, ({ problems: all }) => all)],
    ({ column, fault, file, line }): readonly [string, ImportFault["_tag"]] => [
      `${file}:${line} ${column ?? ""}`,
      fault._tag,
    ],
  );

const customer = {
  id: "7",
  email: "grace@navy.example",
  name: "Grace Hopper",
  company: "Navy",
  address1: "1 Harbour Road",
  city: "New York",
  area: "NY",
  postcode: "10001",
  country: "US",
  phone: "(212) 555-0100",
  registeredOn: "2019-03-01",
  credit: "5.00",
};

/** Everything that one customer of the other system had. */
const everything: Records = {
  customers: [
    { ...customer, passwordHash: hashSync("the old one", 4), verified: "yes", notes: "Likes to be called." },
    { id: "8", email: "ken@bell.example", name: "Ken", currency: "JPY", ownerEmail: "grace@navy.example" },
  ],
  contacts: [{ id: "1", customer: "7", email: "books@navy.example", name: "Books", copies: "invoice" }],
  services: [
    {
      id: "100",
      customer: "7",
      product: "Plan 1",
      status: "active",
      domain: "navy.example",
      username: "navy",
      password: "panel password",
      server: "One",
      cycle: "monthly",
      recurringAmount: "10.00",
      registeredOn: "2019-03-01",
      paidUntil: "2025-02-01",
    },
    {
      id: "a1",
      customer: "7",
      parent: "100",
      name: "More space",
      status: "active",
      cycle: "monthly",
      recurringAmount: "2.00",
      registeredOn: "2020-03-01",
      paidUntil: "2025-02-01",
    },
  ],
  domains: [
    {
      id: "3",
      customer: "7",
      name: "navy-yard.com",
      registrar: "namesilo",
      status: "active",
      recurringAmount: "12.00",
      registeredOn: "2019-03-01",
      expiresOn: "2025-03-01",
    },
  ],
  invoices: [
    {
      id: "50",
      customer: "7",
      number: "A-50",
      status: "paid",
      issuedOn: "2024-12-18",
      dueOn: "2025-01-01",
      paidOn: "2024-12-20",
      total: "11.90",
      tax1Name: "VAT",
      tax1Rate: "19",
      tax1: "1.90",
    },
    {
      id: "51",
      customer: "7",
      number: "A-51",
      status: "unpaid",
      issuedOn: "2025-01-14",
      dueOn: "2025-02-01",
      total: "12.00",
    },
    { id: "52", customer: "7", number: "A-52", status: "refunded", issuedOn: "2024-06-01", total: "8.00" },
    { id: "53", customer: "7", status: "cancelled", issuedOn: "2024-07-01", total: "9.00" },
  ],
  lines: [
    { invoice: "50", description: "Hosting", amount: "10.00", taxed: "yes" },
    { invoice: "51", description: "Hosting in February", amount: "10.00", service: "100" },
    { invoice: "51", description: "More space in February", amount: "2.00", service: "a1" },
    { invoice: "52", description: "Setup", amount: "8.00" },
    { invoice: "53", description: "Never wanted", amount: "9.00" },
  ],
  payments: [
    {
      id: "900",
      customer: "7",
      invoice: "50",
      gateway: "stripe",
      reference: "ch_1",
      paidOn: "2024-12-20",
      amount: "11.90",
      fee: "0.60",
    },
    { id: "901", customer: "7", invoice: "52", gateway: "Cheque", paidOn: "2024-06-02", amount: "8.00" },
    { id: "902", customer: "7", gateway: "Cheque", paidOn: "2024-06-20", amount: "-8.00", refundOf: "901" },
  ],
  tickets: [
    {
      id: "600",
      customer: "7",
      number: "123456",
      department: "Support",
      subject: "It is slow",
      status: "Answered",
      service: "100",
    },
    {
      id: "601",
      guestName: "Someone",
      guestEmail: "someone@web.example",
      department: "Support",
      subject: "Hello",
      status: "Open",
    },
  ],
  messages: [
    { id: "t600", ticket: "600", author: "customer", writtenAt: "2025-01-10 09:00", message: "Very slow." },
    { id: "r1", ticket: "600", author: "staff", admin: "Alan", writtenAt: "2025-01-10 10:00", message: "Look now." },
    {
      id: "n1",
      ticket: "600",
      author: "staff",
      writtenAt: "2025-01-10 09:30",
      message: "The disk is full.",
      internal: "yes",
    },
    { id: "t601", ticket: "601", author: "guest", writtenAt: "2025-01-11 09:00", message: "Do you have wsctl?" },
  ],
};

/** What the operator has set up before. */
const setUp = Effect.gen(function* () {
  yield* World.addProduct({ prices: { monthly: 1000 } });
  yield* addDepartment("Support");
  yield* addAdmin("Alan");
});

/** How many rows each table has. */
const rows = Database.use(({ read }) =>
  Effect.all({
    customers: read.$count(tables.customers),
    users: read.$count(tables.users),
    services: read.$count(tables.services),
    domains: read.$count(tables.domains),
    invoices: read.$count(tables.invoices),
    payments: read.$count(tables.transactions),
    credit: read.$count(tables.creditEntries),
    tickets: read.$count(tables.tickets),
    messages: read.$count(tables.ticketReplies),
    origins: read.$count(tables.origins),
    imports: read.$count(tables.imports),
    activities: read.$count(tables.activities),
  }),
);

const same = (cents: number) => ({ there: World.dollars(cents), here: World.dollars(cents) });

/** Where the books of wsctl would put anything. */
const accounts: NonNullable<(typeof Settings.Encoded)["bookAccounts"]> = {
  receivable: "1400",
  credit: "1718",
  revenue: [{ rate: 19_000, account: "8400" }],
  untaxed: "8200",
  reverseCharge: "8338",
  tax: "1776",
  money: {},
  elsewhere: "1000",
  noted: "1590",
  fees: "4970",
  grants: "4900",
};

const textOf = <E>(content: Stream.Stream<Uint8Array, E>) =>
  Effect.map(Stream.mkUint8Array(content), (all) => new TextDecoder().decode(all));

const world = Layer.provideMerge(enclosures, World.layer);

/** A payment for the invoice that comes unpaid. */
const paidFor = (payment: string, amount: string, paidOn: string): Records => ({
  payments: [{ id: payment, customer: "7", invoice: "51", gateway: "Cheque", paidOn, amount }],
});

/** An invoice that was paid. */
const issued = (id: string, values: Readonly<Record<string, string>>) => ({
  id,
  customer: "7",
  number: `N-${id}`,
  status: "paid",
  issuedOn: "2024-03-01",
  paidOn: "2024-03-05",
  total: "10.00",
  ...values,
});

/** What is wrong with a file of customers of which nothing can be read. */
const faultsOf = (text: Uint8Array | string) =>
  Effect.map(
    Imports.perform({ customers: typeof text === "string" ? bytes(text) : text }, plan(), inEarnest),
    (report) => {
      assert.deepEqual(report.entries, []);
      return problems(report);
    },
  );

/** The invoices, or their lines, in a list for others. */
const exported = (kind: "invoices" | "lines", filters: (typeof ExportInput.Encoded)["filters"]) =>
  Effect.gen(function* () {
    const input = yield* Schema.decodeEffect(ExportInput)({
      name: "All",
      kind,
      columns: ["number", "past"],
      filters,
    });
    const made = yield* operation(Exports.add(input));
    const { content } = yield* inquiry(Exports.file(made, { language: "en", timeZone: null }));
    return yield* textOf(content);
  });

const ImportText = Schema.fromJsonString(ImportOrder);

/** The form that a program sends. */
const orderOf = Effect.fnUntraced(function* (isTrial: boolean) {
  const body = new FormData();
  body.set("input", yield* Schema.encodeEffect(ImportText)({ plan: plan(), isTrial, isPartial: false }));
  body.set("customers", new File([new Uint8Array(sheetOf([customer]))], "customers.csv", { type: "text/csv" }));
  return body;
});

layer(world, { buildPerTest: true })("An import", (it) => {
  it.effect("tries everything out without leaving anything, takes it over, and takes nothing over twice", () =>
    Effect.gen(function* () {
      yield* setUp;
      const before = yield* rows;
      const tried = yield* run(everything, trial);
      assert.deepEqual(problems(tried), []);
      assert.isFalse(tried.isDone);
      assert.deepEqual(yield* rows, before);

      const done = yield* run(everything);
      assert.deepEqual(problems(done), []);
      assert.isTrue(done.isDone);
      assert.deepEqual({ ...done, isDone: false, isTrial: true, id: null }, tried);
      assert.deepEqual(Array.dedupe(Record.values(outcomes(done))), ["added"]);
      assert.deepEqual(
        Array.filter(done.sums, ({ there }) => there.currency.code === "USD"),
        [
          { of: "invoiced", ...same(3190) },
          { of: "paid", ...same(1190) },
          { of: "open", ...same(1200) },
          { of: "credit", ...same(500) },
        ],
      );

      const after = yield* rows;
      const again = yield* run(everything);
      assert.isFalse(again.isDone);
      assert.deepEqual(Array.dedupe(Record.values(outcomes(again))), ["known"]);
      assert.deepEqual(again.sums, done.sums);
      assert.deepEqual(yield* rows, after);
    }),
  );

  it.effect("takes over an account that had closed there, and erases it on no day by itself", () =>
    Effect.gen(function* () {
      yield* setUp;
      const done = yield* run({ customers: [{ ...customer, status: "closed" }] });
      assert.deepEqual(problems(done), []);
      assert.isTrue(done.isDone);
      const { read } = yield* Database;
      const grace = yield* known(read.query.customers.findFirst({ where: { name: "Grace Hopper" } }));
      World.isWith(grace, { status: "closed", closing: { ...World.closed, cause: "other" } });
    }),
  );

  it.effect("brings everything as it was, and nobody is told", () =>
    Effect.gen(function* () {
      yield* setUp;
      const { calls, mails, waiting } = yield* World.Outside;
      assert.isTrue((yield* run(everything)).isDone);
      assert.deepEqual(yield* Ref.get(calls), []);
      assert.deepEqual(yield* Ref.get(mails), []);
      assert.deepEqual(yield* Ref.get(waiting), []);

      const { read } = yield* Database;
      const grace = yield* known(
        read.query.customers.findFirst({ where: { name: "Grace Hopper" }, with: { owner: true, contacts: true } }),
      );
      World.isWith(grace, { currency: "USD", company: "Navy", phone: "+12125550100", credit: 500 });
      World.isWith(grace.address ?? undefined, { country: "US", area: "NY", locality: "New York" });
      assert.deepEqual(DateTime.formatIsoDate(grace.createdAt), "2019-03-01");
      assert.deepEqual(grace.contacts[0]?.copies, ["invoice"]);
      const ken = yield* known(read.query.customers.findFirst({ where: { name: "Ken" } }));
      assert.strictEqual(ken.ownerId, grace.ownerId);

      const [first, second] = yield* read.query.services.findMany({ orderBy: { registeredOn: "asc" } });
      World.isWith(first, {
        username: "navy",
        cycle: "monthly",
        recurringAmount: 1000,
        nextDue: "2025-02-01",
        anchorDay: 1,
      });
      World.isWith(second, {
        parentId: first?.id,
        domain: "navy.example",
        custom: { name: { en: "More space" }, taxable: true },
      });
      const secret = yield* known(Effect.succeed(first?.password ?? undefined));
      assert.strictEqual(Redacted.value(yield* (yield* Vault).open("service", secret)), "panel password");

      const [refunded, paid, unpaid, ...others] = yield* read.query.invoices.findMany({
        where: { number: { isNotNull: true } },
        with: { items: { orderBy: { id: "asc" } }, allocations: true },
        orderBy: { issuedOn: "asc" },
      });
      assert.deepEqual(others, []);
      World.isWith(refunded, { number: "A-52", status: "refunded", total: 800, paid: 0, paidOn: "2024-06-02" });
      assert.deepEqual(
        Array.sort(Array.map(refunded?.allocations ?? [], Struct.get("amount")), Order.Number),
        [-800, 800],
      );
      World.isWith(paid, {
        number: "A-50",
        status: "paid",
        subtotal: 1000,
        tax1: 190,
        paid: 1190,
        paidOn: "2024-12-20",
      });
      World.isWith(unpaid, {
        number: "A-51",
        status: "unpaid",
        past: "open",
        dueOn: "2025-02-01",
        dueAsIssued: "2025-02-01",
      });
      World.isWith(unpaid?.items[0], {
        kind: "service",
        serviceId: first?.id,
        periodStart: "2025-02-01",
        periodEnd: "2025-03-01",
      });

      const [slow, hello] = yield* read.query.tickets.findMany({
        with: { replies: { orderBy: { createdAt: "asc" } } },
        orderBy: { createdAt: "asc" },
      });
      World.isWith(slow, { number: "123456", customerId: grace.id, serviceId: first?.id, priority: "medium" });
      assert.deepEqual(
        Array.map(slow?.replies ?? [], ({ author, internal }) => [author, internal]),
        [
          ["customer", false],
          ["staff", true],
          ["staff", false],
        ],
      );
      assert.strictEqual(DateTime.formatIso(DateTime.makeUnsafe(slow?.lastReplyAt ?? 0)), "2025-01-10T10:00:00.000Z");
      World.isWith(hello, { customerId: null, guestEmail: "someone@web.example" });
      assert.isNotNull(hello?.accessKey);

      const [done] = yield* Imports.list;
      World.isWith(done, { source: "old", admin: null });
      const { entries } = yield* Imports.origins({ kind: "services" });
      assert.deepEqual(
        Array.map(entries, ({ id, record }) => [id, record]),
        [
          ["a1", second?.id],
          ["100", first?.id],
        ],
      );
      assert.deepEqual(
        Array.map((yield* Imports.origins({ record: grace.id })).entries, ({ id }) => id),
        ["7"],
      );
    }),
  );

  it.effect("goes on with what came: the old password, the next invoice and the day it is paid until", () =>
    Effect.gen(function* () {
      yield* setUp;
      yield* run(everything);
      const { read } = yield* Database;
      const guest = Effect.provideService(Actor, { _tag: "Guest", ip: "192.0.2.7" });
      const signIn = (password: string) =>
        World.entered("customer", {
          email: Email.make("grace@navy.example"),
          password: Redacted.make(password),
        }).pipe(guest);
      assert.strictEqual(yield* answerOf(signIn("another one")), "credentials_wrong");
      yield* signIn("the old one");
      const user = yield* known(read.query.users.findFirst({ where: { email: Email.make("grace@navy.example") } }));
      assert.match(user.passwordHash ?? "", /^\$argon2id\$/);

      const grace = yield* known(read.query.customers.findFirst({ where: { name: "Grace Hopper" } }));
      yield* World.liveThrough("2025-01-25");
      const [bill, ...more] = yield* World.unpaid(grace.id);
      assert.deepEqual(more, []);
      World.isWith(bill, { number: "A-51" });
      const invoice = yield* known(Effect.succeed(bill));
      yield* World.pay(invoice, "in time");
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "paid", past: "open" });
      const services = yield* read.query.services.findMany();
      assert.deepEqual(
        Array.map(services, ({ nextDue }): string | null => nextDue),
        ["2025-03-01", "2025-03-01"],
      );
      // The next one is of wsctl, with a number of its own, for both services and the domain.
      yield* World.liveThrough("2025-02-20");
      const next = yield* World.unpaid(grace.id);
      assert.deepEqual(
        Array.map(next, ({ total }): number => total),
        [2400],
      );
      assert.isTrue(
        Array.every(next, ({ number, past }) => past === null && number !== null && !String.startsWith("A-")(number)),
      );
    }),
  );

  it.effect("takes over nothing if one record is wrong, and all the others if it may", () =>
    Effect.gen(function* () {
      yield* setUp;
      const records: Records = {
        customers: [customer, { id: "8", email: "nobody", name: "Ken", credit: "3.00" }],
        services: [
          { id: "1", customer: "8", name: "Work", status: "active", cycle: "onetime", registeredOn: "2024-01-01" },
          { id: "2", customer: "9", name: "Work", status: "active", cycle: "onetime", registeredOn: "2024-01-01" },
        ],
        invoices: [{ id: "1", customer: "8", number: "1", status: "paid", issuedOn: "2024-01-01", total: "3.00" }],
        lines: [{ invoice: "1", description: "Work", amount: "3.00" }],
      };
      const before = yield* rows;
      const refused = yield* run(records);
      assert.isFalse(refused.isDone);
      assert.deepEqual(yield* rows, before);
      assert.deepEqual(problems(refused), [
        ["customers:3 email", "Field"],
        ["services:2 customer", "Dependent"],
        ["services:3 customer", "NoRecord"],
        ["invoices:2 customer", "Dependent"],
      ]);
      const partial = yield* run(records, partly);
      assert.isTrue(partial.isDone);
      assert.deepEqual(outcomes(partial), {
        "customers 7": "added",
        "customers 8": "refused",
        "services 1": "refused",
        "services 2": "refused",
        "invoices 1": "refused",
      });
      // What was left out shows in what it comes to, but for a line that cannot be read.
      assert.deepEqual(
        Array.map(partial.sums, ({ here, of, there }) => [of, there.amount, here.amount]),
        [
          ["invoiced", 300, 0],
          ["paid", 0, 0],
          ["open", 0, 0],
          ["credit", 500, 500],
        ],
      );
      // What was refused goes on from files of its own, once it is right.
      const files = yield* refusedIn(written(records), plan(), partial, ({ column }) => `See ${column}`);
      assert.deepEqual(Record.keys(files), ["customers", "services", "invoices", "lines"]);
      const text = new TextDecoder().decode(files["customers"]);
      assert.include(text, "See email");
      const corrected = {
        ...files,
        customers: bytes(String.replace("nobody", "ken@bell.example")(text)),
        services: undefined,
      };
      const { services: _, ...rest } = corrected;
      const later = yield* Imports.perform(rest, plan(), inEarnest);
      assert.deepEqual(problems(later), []);
      assert.deepEqual(outcomes(later), { "customers 8": "added", "invoices 1": "added" });
    }),
  );

  it.effect("gives an account to somebody who is here only if the address is theirs", () =>
    Effect.gen(function* () {
      yield* setUp;
      const signedUp = yield* World.addCustomer("Mallory", {
        email: Email.make("grace@navy.example"),
        isProven: false,
      });
      yield* World.addCustomer("Ken Thompson", { email: Email.make("ken@bell.example") });
      const mine = { ...customer, id: "1", email: "office@navy.example", ownerEmail: "grace@navy.example" };
      assert.deepEqual(problems(yield* run({ customers: [mine] })), [["customers:2 ownerEmail", "Taken"]]);
      assert.deepEqual(problems(yield* run({ customers: [{ ...mine, email: "ken@bell.example", ownerEmail: "" }] })), [
        ["customers:2 email", "Taken"],
      ]);

      const his = { ...mine, id: "2", email: "labs@bell.example", ownerEmail: "ken@bell.example" };
      const done = yield* run({ customers: [{ ...his, passwordHash: hashSync("the old one", 4) }] });
      assert.isTrue(done.isDone);
      // The password that he has here stays his.
      assert.deepEqual(done.entries[0]?.remarks, [{ _tag: "LeftOut", column: "passwordHash" }]);
      const owners = yield* Database.use(({ read }) =>
        read.query.customers.findMany({ columns: { id: true, ownerId: true } }),
      );
      const both = Array.filter(owners, ({ id }) => id !== signedUp.id);
      assert.strictEqual(both.length, 2);
      assert.strictEqual(Array.dedupe(Array.map(both, Struct.get("ownerId"))).length, 1);
    }),
  );

  it.effect("books what was paid there meanwhile for an invoice that came unpaid", () =>
    Effect.gen(function* () {
      yield* setUp;
      yield* run(everything);
      const { read } = yield* Database;
      const { id } = yield* known(read.query.invoices.findFirst({ where: { number: "A-51" } }));
      yield* run(paidFor("903", "5.00", "2025-01-15"));
      World.isWith(yield* World.invoiceNow(id), { status: "unpaid", paid: 500 });
      const wrong = yield* run({
        payments: [{ id: "905", customer: "8", invoice: "51", paidOn: "2025-01-15", amount: "7" }],
      });
      assert.deepEqual(problems(wrong), [["payments:2 invoice", "OfAnother"]]);
      yield* run(paidFor("904", "7.00", "2025-01-16"));
      World.isWith(yield* World.invoiceNow(id), { status: "paid", paid: 1200, paidOn: "2025-01-16", past: "settled" });
      const services = yield* read.query.services.findMany();
      assert.deepEqual(
        Array.map(services, ({ nextDue }): string | null => nextDue),
        ["2025-03-01", "2025-03-01"],
      );
      assert.isFalse((yield* run(paidFor("904", "7.00", "2025-01-16"))).isDone);
    }),
  );

  it.effect("sees what does not add up, and what nobody explains", () =>
    Effect.gen(function* () {
      yield* setUp;
      const vat = { tax1Name: "VAT", tax1Rate: "19", tax1: "1.60" };
      const wrong = yield* run({
        customers: [customer],
        invoices: [
          issued("1", {}),
          issued("2", vat),
          issued("3", { status: "unpaid", credit: "10.00" }),
          issued("4", { number: "" }),
          issued("5", { number: "N-1" }),
          issued("6", { total: "ten" }),
        ],
        lines: [
          { invoice: "1", description: "Work", amount: "9.00" },
          { invoice: "2", description: "Work", amount: "8.40", taxed: "no" },
          { invoice: "99", description: "Work", amount: "1.00" },
        ],
      });
      assert.deepEqual(problems(wrong), [
        ["invoices:2 total", "Sum"],
        ["invoices:3 tax1", "Sum"],
        ["invoices:4 status", "Settled"],
        ["invoices:5 number", "Field"],
        ["invoices:6 number", "Twice"],
        ["invoices:7 total", "Field"],
        ["lines:4 invoice", "NoRecord"],
      ]);

      const right = yield* run({
        customers: [{ ...customer, credit: "" }],
        invoices: [
          issued("1", vat),
          issued("2", { ...vat, credit: "4.00" }),
          issued("3", {}),
          issued("4", { status: "unpaid", number: "", proforma: "P-4" }),
        ],
        lines: [
          // The first contains its tax, and to the second it is added.
          { invoice: "1", description: "Work", amount: "10.00", taxed: "yes" },
          { invoice: "2", description: "Work", amount: "8.40", taxed: "yes" },
          { invoice: "4", description: "Work", amount: "10.00" },
        ],
        payments: [
          { id: "1", customer: "7", invoice: "1", paidOn: "2024-03-05", amount: "12.00" },
          { id: "2", customer: "7", invoice: "2", paidOn: "2024-03-05", amount: "6.00" },
        ],
      });
      assert.deepEqual(problems(right), []);
      const invoices = yield* Database.use(({ read }) => read.query.invoices.findMany({ orderBy: { number: "asc" } }));
      World.isWith(invoices[0], { subtotal: 840, tax1: 160, total: 1000, paid: 1000, taxInclusive: true });
      World.isWith(invoices[1], { subtotal: 840, tax1: 160, total: 1000, paid: 600, credit: 400, taxInclusive: false });
      World.isWith(invoices[2], { total: 1000, paid: 0, credit: 1000, status: "paid" });
      World.isWith(invoices[3], { proforma: "P-4", total: 1000, paid: 0, status: "unpaid" });
      assert.deepEqual(
        Array.flatMap(right.entries, ({ id, kind, remarks }) =>
          Array.map(remarks, (remark) => [`${kind} ${id}`, remark]),
        ),
        [
          ["invoices 3", { _tag: "NoLines" }],
          ["invoices 3", { _tag: "Unexplained", amount: World.dollars(1000) }],
          ["payments 1", { _tag: "Unallotted", amount: World.dollars(200) }],
        ],
      );
    }),
  );

  it.effect("reads files as spreadsheets and other systems write them", () =>
    Effect.gen(function* () {
      yield* setUp;
      const customers = bytes(
        '\uFEFFID;E-Mail;Full Name;Guthaben;Registered On;Kind\r\n7;grace@navy.example;"Grace\r\nHopper";1.234,50;01.03.2019;x\r\n\r\n8;ken@bell.example;Ken;5;1/4/2019;x\r\n',
      );
      const services = bytes(
        'id,customer,product,status,cycle,registeredOn,paidUntil,recurringAmount\n1,8,Basic 5 GB,Live,monthly,2019-04-01,1.2.2025,"10,00"',
      );
      const how = plan({
        days: "dmy",
        decimal: ",",
        columns: { customers: { email: "E-Mail", name: "Full Name", credit: "Guthaben" } },
        values: { services: { product: { "Basic 5 GB": "Plan 1" }, status: { Live: "active" } } },
      });
      const wrong = yield* Imports.perform({ customers, services }, how, inEarnest);
      assert.deepEqual(problems(wrong), [["customers:2 name", "Field"]]);
      assert.deepEqual(wrong.ignored, [{ file: "customers", column: "Kind" }]);

      const oneLine = bytes(
        String.replace("Grace\r\nHopper", "Grace")(new TextDecoder("utf-8", { ignoreBOM: true }).decode(customers)),
      );
      const done = yield* Imports.perform({ customers: oneLine, services }, how, inEarnest);
      assert.deepEqual(problems(done), []);
      assert.deepEqual(
        Array.map(done.entries, ({ line }) => line),
        [2, 4, 2],
      );
      const { read } = yield* Database;
      const [grace, ken] = yield* read.query.customers.findMany({ orderBy: { id: "asc" } });
      World.isWith(grace, { name: "Grace", credit: 123_450 });
      assert.strictEqual(DateTime.formatIsoDate(DateTime.makeUnsafe(ken?.createdAt ?? 0)), "2019-04-01");
      World.isWith(yield* read.query.services.findFirst(), { status: "active", recurringAmount: 1000 });
    }),
  );

  it.effect("names only registrars and payment providers that the database knows", () =>
    Effect.gen(function* () {
      yield* setUp;
      // As if their plugins were there and `wsctl migrate` had not run since.
      yield* operation(
        Writer.use((writer) =>
          Effect.andThen(
            writer.delete(tables.registrars).where(eq(tables.registrars.name, "namecheap")),
            writer.delete(tables.gateways).where(eq(tables.gateways.name, "mollie")),
          ),
        ),
      );
      const customers = [{ ...customer, gateway: "Mollie" }];
      const domains = Array.map(everything.domains ?? [], (domain) => ({ ...domain, registrar: "Namecheap" }));
      const tried = yield* run({ customers, domains }, trial);
      assert.deepEqual(problems(tried), [["domains:2 registrar", "Unassigned"]]);
      const done = yield* run({ customers, domains }, inEarnest, {
        values: { domains: { registrar: { Namecheap: "namesilo" } } },
      });
      assert.deepEqual(problems(done), []);
      assert.deepEqual(done.entries[0]?.remarks, [{ _tag: "LeftOut", column: "gateway" }]);
    }),
  );

  it.effect("says each name and word once that means nothing here, and what could be meant", () =>
    Effect.gen(function* () {
      yield* setUp;
      const service = { customer: "7", status: "running", cycle: "monthly", registeredOn: "2024-01-01" };
      const tried = yield* run(
        {
          customers: [{ ...customer, country: "Freedonia", gateway: "Cheque" }],
          services: [
            { ...service, id: "1", product: "Basic 5 GB" },
            { ...service, id: "2", product: " Basic 5 GB ", status: "active" },
            { ...service, id: "3", product: "Plan 1", cycle: "", username: "u" },
          ],
          domains: [{ ...everything.domains?.[0], name: "navy.nowhere", registrar: "Elsewhere", recurringAmount: "-" }],
        },
        trial,
      );
      // An extension that is not sold here, an amount and what is missing cannot be named in the plan.
      assert.sameDeepMembers(Array.fromIterable(tried.unassigned), [
        { file: "customers", column: "country", value: "Freedonia" },
        { file: "services", column: "status", value: "running" },
      ]);
      const next = yield* run(
        {
          customers: [{ ...customer, gateway: "Cheque" }],
          services: [
            { ...service, id: "1", status: "active", product: "Basic 5 GB" },
            { ...service, id: "2", status: "active", product: " Basic 5 GB " },
          ],
        },
        trial,
      );
      assert.sameDeepMembers(Array.fromIterable(next.unassigned), [
        { file: "customers", column: "gateway", value: "Cheque" },
        { file: "services", column: "product", value: "Basic 5 GB" },
      ]);

      const names = yield* inquiry(Imports.names);
      assert.include(names.product, "Plan 1");
      assert.include(names.gateway, "banktransfer");
      assert.include(names.currency, "USD");
    }),
  );

  it.effect("takes a word for itself that every object has", () =>
    Effect.gen(function* () {
      yield* setUp;
      const [service = {}] = everything.services ?? [];
      const done = yield* run({
        customers: [{ ...customer, company: "constructor" }],
        services: [{ ...service, username: "toString" }],
      });
      assert.deepEqual(problems(done), []);
      World.isWith(yield* Database.use(({ read }) => read.query.services.findFirst()), { username: "toString" });
    }),
  );

  it.effect("reads yen from a system that writes decimals for every currency", () =>
    Effect.gen(function* () {
      yield* setUp;
      const customers = [{ ...customer, currency: "JPY", credit: "500.00" }];
      const wrong = yield* run({ customers, invoices: [issued("1", { total: "1000.50" })] });
      assert.deepEqual(problems(wrong), [["invoices:2 total", "Field"]]);
      const done = yield* run({ customers, invoices: [issued("1", { total: "1,000.00", status: "unpaid" })] });
      assert.deepEqual(problems(done), []);
      World.isWith(yield* Database.use(({ read }) => read.query.invoices.findFirst()), { total: 1000 });
      const [owner] = yield* Database.use(({ read }) => read.query.customers.findMany({ orderBy: { id: "desc" } }));
      World.isWith(owner, { currency: "JPY", credit: 500 });
    }),
  );

  it.effect("looks at no record as long as a file cannot be read", () =>
    Effect.gen(function* () {
      assert.deepEqual(yield* faultsOf(new Uint8Array([0x69, 0x64, 0xfc])), [["customers:1 ", "NotUtf8"]]);
      assert.deepEqual(yield* faultsOf("i\0d\0"), [["customers:1 ", "NotUtf8"]]);
      assert.deepEqual(yield* faultsOf('id,email,name\n1,"a@b.example,Ada\n'), [["customers:2 ", "Unreadable"]]);
      assert.deepEqual(yield* faultsOf("id,email,name\n1,a@b.example,Ada,more"), [["customers:2 ", "Unreadable"]]);
      assert.deepEqual(yield* faultsOf("id,email\n1,a@b.example"), [["customers:1 name", "NoColumn"]]);
      assert.deepEqual(yield* faultsOf("id,email,name,Name\n1,a@b.example,Ada,Ada"), [
        ["customers:1 name", "TwoColumns"],
      ]);
      assert.deepEqual(yield* faultsOf(""), [["customers:1 ", "Unreadable"]]);
    }),
  );

  it.effect("does not bring back who was erased, and finds who was merged", () =>
    Effect.gen(function* () {
      yield* setUp;
      const twin = { ...customer, id: "9", email: "twin@navy.example" };
      const lone = { ...customer, id: "10", email: "lone@navy.example" };
      yield* run({
        customers: [
          { ...twin, credit: "" },
          { ...lone, credit: "" },
        ],
      });
      const { read } = yield* Database;
      const idOf = (email: string) =>
        Effect.map(known(read.query.customers.findFirst({ where: { email: Email.make(email) } })), ({ id }) => id);
      const remaining = yield* World.addCustomer("Grace Hopper");
      yield* operation(Merging.merge(yield* idOf("twin@navy.example"), remaining.id));
      yield* World.onAccount(yield* idOf("lone@navy.example"), Erasure.erase(true));

      const work = { name: "Work", status: "active", cycle: "onetime", registeredOn: "2024-01-01" };
      const after = yield* rows;
      const report = yield* run(
        {
          customers: [twin, lone],
          services: [
            { ...work, id: "1", customer: "9" },
            { ...work, id: "2", customer: "10" },
          ],
        },
        partly,
      );
      assert.deepEqual(problems(report), [["services:3 customer", "Gone"]]);
      World.isWith(yield* read.query.services.findFirst(), { customerId: remaining.id });
      assert.strictEqual((yield* rows).customers, after.customers);
    }),
  );

  it.effect("keeps what was before out of the books of wsctl, and in the account of the customer", () =>
    Effect.gen(function* () {
      yield* setUp;
      yield* run(everything);
      const { read } = yield* Database;
      const { id } = yield* known(read.query.customers.findFirst({ where: { name: "Grace Hopper" } }));
      yield* World.setRules({ bookAccounts: accounts });
      const span = { from: CalendarDate.make("2024-01-01"), until: CalendarDate.make("2099-12-31") };
      const statement = yield* inquiry(ofAccount(id)(Books.statement(span)));
      // She owes the open invoice, and has credit.
      assert.strictEqual(statement.closing.amount, 1200 - 500);
      const journal = yield* inquiry(
        Effect.flatMap(Journal.journal(span, { language: "en", timeZone: null }), ({ content }) => textOf(content)),
      );
      assert.strictEqual(String.split("\r\n")(String.trimEnd(journal)).length, 1);
      for (const name of ["income", "taxes", "products", "gateways", "credit_given"] as const) {
        const { rows: found } = yield* inquiry(Reports.view(name, name === "income" ? {} : span));
        const sums = Array.flatMap(Array.flatten(found), (cell) => (cell._tag === "Money" ? [cell.value.amount] : []));
        assert.isTrue(
          Array.every(sums, (amount) => amount === 0),
          name,
        );
      }
      for (const kind of ["invoices", "lines"] as const) {
        assert.notInclude(yield* exported(kind, []), "A-50");
        assert.include(yield* exported(kind, [{ column: "past", test: "is", value: "true" }]), "A-50");
      }

      const paid = yield* known(read.query.invoices.findFirst({ where: { number: "A-50" } }));
      const { content } = yield* inquiry(invoicePdf(paid.id));
      const { sheets } = yield* Schema.decodeEffect(World.Printed)(new TextDecoder().decode(content));
      assert.strictEqual(sheets[0].introduction, "This is a copy of an invoice that our earlier system issued.");
      assert.isTrue(
        Array.some(
          sheets[0].sums,
          ({ label, value }) => String.startsWith("VAT")(label) && String.endsWith("1.90")(value),
        ),
      );
    }),
  );

  it.effect("goes on with the numbers behind those that came", () =>
    Effect.gen(function* () {
      yield* setUp;
      const report = yield* run({
        customers: [customer],
        invoices: [
          { id: "1", customer: "7", number: "INV-4711", status: "paid", issuedOn: "2024-03-01", total: "10.00" },
        ],
      });
      assert.deepEqual(report.numbers, [{ document: "invoice", next: 4712, written: "INV-4712" }]);
    }),
  );

  it.effect("takes the sample over as it is written", () =>
    Effect.gen(function* () {
      yield* World.addProduct({ prices: { monthly: 1000 }, values: { name: { en: "Starter" } } });
      yield* addDepartment("Support");
      const report = yield* Imports.perform(yield* Sample.files, plan(Sample.plan), trial);
      assert.deepEqual(problems(report), []);
      assert.deepEqual(report.ignored, []);
      assert.isTrue(Array.every(report.entries, ({ outcome }) => outcome === "added"));
    }),
  );
});

const served = Backend.layer.pipe(Layer.provide(NodeHttpServer.layerHttpServices), Layer.provideMerge(World.layer));

layer(served, { buildPerTest: true })("An import over HTTP", (it) => {
  it.effect("is for whoever may do everything, and answers with the report", () =>
    Effect.gen(function* () {
      yield* setUp;
      const { answer } = yield* Backend;
      const handle = HttpEffect.toWebHandler(answer);
      const context = yield* Effect.context();
      const ask = (path: string, key: Redacted.Redacted, request: RequestInit = {}) =>
        Effect.promise(() =>
          handle(
            new Request(new URL(path, origin), {
              ...request,
              headers: { authorization: `Bearer ${Redacted.value(key)}` },
            }),
            context,
          ),
        );
      const id = yield* addAdmin("Ada");
      const keyOf = (permission: Permission) =>
        Effect.map(
          operation(Staff.addKey(id, { description: "Moving", permissions: [permission], networks: [], days: null })),
          ({ key }) => key,
        );
      const upload = (key: Redacted.Redacted, isTrial: boolean) =>
        Effect.flatMap(orderOf(isTrial), (body) => ask("/api/staff/imports", key, { method: "POST", body }));

      assert.strictEqual((yield* upload(yield* keyOf("customers.change"), false)).status, 403);
      const key = yield* keyOf("all");
      const tried = yield* upload(key, true);
      assert.strictEqual(tried.status, 200);
      assert.include(yield* jsonOf(tried), { source: "old", isTrial: true, isDone: false, id: null });
      assert.include(yield* jsonOf(yield* upload(key, false)), { isDone: true });
      const list = yield* ask("/api/staff/imports", key);
      assert.lengthOf(yield* Effect.promise(() => list.json()), 1);
      const origins = yield* jsonOf(yield* ask("/api/staff/imports/origins?kind=customers", key));
      assert.lengthOf(Array.ensure(origins["entries"]), 1);
    }),
  );
});
