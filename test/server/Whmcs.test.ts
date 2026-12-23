/** The other system answers here as its public reference says. No real one was ever asked. */
import { assert, layer } from "@effect/vitest";
import { hashSync } from "bcryptjs";
import { Array, Effect, Layer, Option, Record, Redacted, Schema } from "effect";

import { ImportPlan } from "#domain/Imports";
import { Database } from "#server/database/Database";
import * as Imports from "#server/Imports";
import * as Whmcs from "#server/imports/Whmcs";
import type { Http } from "#server/modules/Http";

import { addAdmin, addDepartment } from "../support/desk.ts";
import { json, type Received, simulate } from "../support/http.ts";
import * as World from "../support/world.ts";

type Entry = Readonly<Record<string, Schema.Json>>;

const access: Whmcs.Access = {
  address: new URL("https://billing.example.com/panel"),
  identifier: "identifier",
  secret: Redacted.make("a secret"),
  accessKey: Option.some(Redacted.make("a key")),
};

const never = "0000-00-00 00:00:00";

const client = {
  id: 1,
  firstname: "Grace",
  lastname: "Hopper",
  companyname: "Hopper &amp; Daughters",
  email: "grace@navy.example",
  status: "Active",
};

const details = {
  ...client,
  address1: "1 Harbour Road",
  address2: "",
  city: "New York",
  state: "New York",
  postcode: "10001",
  countrycode: "US",
  phonenumber: "2125550100",
  phonenumberformatted: "+1.2125550100",
  tax_id: "",
  currency_code: "USD",
  groupid: 0,
  notes: "",
  credit: "5.00",
  taxexempt: false,
  latefeeoveride: true,
  overideduenotices: false,
  separateinvoices: false,
  disableautocc: false,
  overrideautoclose: false,
  email_verified: true,
  language: "",
  defaultgateway: "",
  customfields: [{ id: 1, value: "blue" }],
  users: {
    user: [
      { id: 1, name: "Grace Hopper", email: "grace@navy.example", is_owner: true },
      { id: 2, name: "Alan", email: "alan@navy.example", is_owner: false },
    ],
  },
};

const service = {
  id: "1",
  qty: "1",
  clientid: "1",
  pid: "1",
  regdate: "2020-01-01",
  name: "Plan 1",
  groupname: "Shared",
  domain: "navy.example",
  dedicatedip: "",
  servername: "One",
  suspensionreason: "",
  firstpaymentamount: "10.00",
  recurringamount: "10.00",
  paymentmethod: "paypal",
  billingcycle: "Monthly",
  nextduedate: "2025-02-01",
  status: "Active",
  username: "navy",
  password: "panel&password",
  subscriptionid: "",
  overideautosuspend: 0,
  notes: "",
  customfields: { customfield: [] },
  configoptions: { configoption: [{ id: "1", option: "Space", type: "dropdown", value: "10 GB" }] },
};

const flat = (path: string, entries: ReadonlyArray<Entry>): Entry =>
  Record.fromEntries(
    Array.flatMap(entries, (entry, index) =>
      Array.map(Record.toEntries(entry), ([name, value]) => [`${path}[${index}][${name}]`, value] as const),
    ),
  );

const addons = flat("addons[addon]", [
  {
    id: 1,
    qty: 1,
    userid: 1,
    serviceid: 1,
    name: "More space",
    recurring: "2.00",
    billingcycle: "Monthly",
    tax: "",
    status: "Active",
    regdate: "2021-01-01",
    nextduedate: "2025-02-01",
    paymentmethod: "paypal",
    notes: "",
  },
]);

const domains = flat("domains[domain]", [
  {
    id: 1,
    userid: 1,
    regtype: "Register",
    domainname: "Navy-Yard.com",
    registrar: "namesilo",
    regperiod: 1,
    firstpaymentamount: "12.00",
    recurringamount: "12.00",
    paymentmethod: "paypal",
    regdate: "2020-03-01",
    expirydate: "2025-03-01",
    nextduedate: "2025-03-01",
    status: "Active",
    dnsmanagement: 1,
    emailforwarding: 0,
    idprotection: 1,
    donotrenew: 0,
    notes: "",
  },
]);

const invoice = (id: number, values: Entry) => ({
  id,
  userid: 1,
  invoicenum: "",
  date: "2024-12-18",
  duedate: "2025-01-01",
  datepaid: never,
  subtotal: "10.00",
  credit: "0.00",
  tax: "0.00",
  tax2: "0.00",
  total: "10.00",
  taxrate: "0.000",
  taxrate2: "0.000",
  status: "Unpaid",
  paymentmethod: "paypal",
  notes: "",
  ...values,
});

const invoices = [
  invoice(1, {
    invoicenum: "2024-1",
    status: "Paid",
    datepaid: "2024-12-20 10:00:00",
    tax: "1.90",
    total: "11.90",
    taxrate: "19.000",
  }),
  invoice(2, { subtotal: "12.00", total: "12.00", date: "2025-01-14", duedate: "2025-02-01" }),
  invoice(3, { status: "Draft" }),
];

const items: Readonly<Record<string, ReadonlyArray<Entry>>> = {
  1: [{ id: 1, type: "Hosting", relid: 1, description: "Plan 1", amount: "10.00", taxed: 1 }],
  2: [
    { id: 2, type: "Hosting", relid: 1, description: "Plan 1", amount: "10.00", taxed: 0 },
    { id: 3, type: "Addon", relid: 1, description: "More space", amount: "2.00", taxed: 0 },
    { id: 4, type: "", relid: 0, description: "", amount: "0.00", taxed: 0 },
  ],
};

const transactions = [
  {
    id: "1",
    userid: "1",
    currency: "0",
    gateway: "paypal",
    date: "2024-12-20 10:00:00",
    description: "Invoice Payment",
    amountin: "11.90",
    fees: "0.60",
    amountout: "0.00",
    transid: "PAY-1",
    invoiceid: "1",
    refundid: "0",
  },
];

const ticket = {
  ticketid: "1",
  tid: "516757",
  deptid: "1",
  deptname: "Support",
  userid: "1",
  name: "Grace Hopper",
  email: "grace@navy.example",
  subject: "It is slow",
  status: "Customer-Reply",
  priority: "High",
  service: "S1",
  replies: {
    reply: [
      {
        replyid: "0",
        requestor_type: "Owner",
        date: "2025-01-10 09:00:00",
        message: "I wrote &lt;b&gt;.",
        attachments: [{ filename: "slow.png", index: 0 }],
        admin: "",
      },
      {
        replyid: "1",
        requestor_type: "Operator",
        date: "2025-01-10 10:00:00",
        message: "Use <b> & look.",
        attachments: [[]],
        admin: "Alan",
      },
    ],
  },
  notes: {
    note: [{ noteid: "1", date: "2025-01-10 09:30:00", message: "The disk.", attachments: [[]], admin: "Alan" }],
  },
};

/** More of them than come at once, which are fewer than are asked for. */
const contacts = Array.makeBy(251, (index) => ({
  id: index + 1,
  userid: 1,
  firstname: "Reader",
  lastname: `${index + 1}`,
  email: `reader${index + 1}@navy.example`,
  invoiceemails: index === 0,
  generalemails: false,
}));

const answers = (asked: URLSearchParams): Entry => {
  const part = (all: ReadonlyArray<Schema.Json>) => {
    const start = Number(asked.get("limitstart"));
    return all.slice(start, start + Math.min(100, Number(asked.get("limitnum"))));
  };
  const known: Readonly<Record<string, () => Entry>> = {
    GetClientGroups: () => ({ totalresults: 0, groups: "" }),
    GetClients: () => ({ totalresults: 1, clients: { client: [{ ...client, datecreated: "2020-01-01" }] } }),
    GetClientsDetails: () => ({ client: details }),
    GetClientPassword: () => ({ password: hashSync("the old one", 4) }),
    GetTransactions: () => ({ totalresults: 1, transactions: { transaction: transactions } }),
    GetContacts: () => ({ totalresults: contacts.length, contacts: { contact: part(contacts) } }),
    GetClientsProducts: () => ({ totalresults: "1", products: { product: [service] } }),
    GetClientsAddons: () => ({ totalresults: "1", ...addons }),
    GetClientsDomains: () => ({ totalresults: 1, ...domains }),
    GetInvoices: () => ({ totalresults: invoices.length, invoices: { invoice: part(invoices) } }),
    GetInvoice: () => ({ items: { item: items[asked.get("invoiceid") ?? ""] ?? [] }, transactions: "" }),
    GetTickets: () => ({ totalresults: 1, tickets: { ticket: [{ id: "1" }] } }),
    GetTicket: () => ticket,
  };
  const found = Record.get(known, asked.get("action") ?? "");
  return Option.match(found, {
    onNone: () => ({ result: "error", message: "It has no such function." }),
    onSome: (answer) => ({ result: "success", ...answer() }),
  });
};

const askedIn = ({ body }: Received) => new URLSearchParams(body);
const honest = (received: Received) => json(answers(askedIn(received)));

/** Reads all of it from a system that is played. */
const readFrom = (http: Layer.Layer<Http>) =>
  Effect.flatMap(Layer.build(http), (services) => Effect.provideContext(Whmcs.read(access), services));

layer(World.layer)("The reader of WHMCS", (it) => {
  it.effect("reads all of it into files that can be taken over as they are", () =>
    Effect.gen(function* () {
      yield* World.addProduct({ prices: { monthly: 1000 } });
      yield* addDepartment("Support");
      yield* addAdmin("Alan");
      const { http, received } = yield* simulate(honest);
      const { files, plan, told } = yield* readFrom(http);

      for (const request of yield* received) {
        assert.strictEqual(request.url.href, "https://billing.example.com/panel/includes/api.php");
        assert.isTrue(request.isVerified);
        const asked = askedIn(request);
        assert.match(asked.get("action") ?? "", /^Get/);
        assert.deepEqual(
          [asked.get("identifier"), asked.get("secret"), asked.get("accesskey")],
          ["identifier", "a secret", "a key"],
        );
      }
      assert.deepEqual(told, {
        drafts: 1,
        attachments: 1,
        fields: 1,
        options: 1,
        extras: 2,
        people: 1,
        passwords: 0,
        marked: 2,
      });

      const report = yield* Imports.perform(files, yield* Schema.decodeEffect(ImportPlan)(plan), {
        isTrial: false,
        isPartial: false,
      });
      assert.deepEqual([...report.faults, ...Array.flatMap(report.entries, ({ problems }) => problems)], []);
      assert.isTrue(report.isDone);
      for (const { here, there } of report.sums) assert.deepEqual(here, there);

      const { read } = yield* Database;
      const grace = yield* read.query.customers.findFirst({
        where: { name: "Grace Hopper" },
        with: { contacts: true },
      });
      World.isWith(grace, { company: "Hopper & Daughters", phone: "+12125550100", lateFeeExempt: true, credit: 500 });
      World.isWith(grace?.address ?? undefined, { area: "NY", lines: ["1 Harbour Road"] });
      assert.strictEqual(grace?.contacts.length, contacts.length);
      const services = yield* read.query.services.findMany({ orderBy: { registeredOn: "asc" } });
      World.isWith(services[1], { parentId: services[0]?.id, recurringAmount: 200 });
      const [paid, open] = yield* read.query.invoices.findMany({ with: { items: true }, orderBy: { issuedOn: "asc" } });
      World.isWith(paid, { number: "2024-1", status: "paid", total: 1190, tax1: 190, paidOn: "2024-12-20" });
      // It has no number, though others have one: it is only a request for payment.
      World.isWith(open, { number: "2", proforma: "2", isFinal: false, status: "unpaid", total: 1200 });
      const [asked] = yield* read.query.tickets.findMany({ with: { replies: { orderBy: { createdAt: "asc" } } } });
      World.isWith(asked, { number: "516757", priority: "high", serviceId: services[0]?.id });
      assert.deepEqual(
        Array.map(asked?.replies ?? [], ({ internal, message }) => [message, internal]),
        [
          ["I wrote <b>.", false],
          ["The disk.", true],
          ["Use <b> & look.", false],
        ],
      );
    }),
  );

  it.effect("says that it was not let in, and never repeats the secret", () =>
    Effect.gen(function* () {
      const { http } = yield* simulate(() => json({ result: "error", message: "Authentication Failed" }, 403));
      const error = yield* Effect.flip(readFrom(http));
      World.isWith(error, { reason: "Refused", detail: "GetClientGroups: Authentication Failed" });
    }),
  );

  it.effect("does not go on with a list from which something is missing", () =>
    Effect.gen(function* () {
      const { http } = yield* simulate((request) =>
        askedIn(request).get("action") === "GetClients"
          ? json({ result: "success", totalresults: 2, clients: { client: [client] } })
          : honest(request),
      );
      const error = yield* Effect.flip(readFrom(http));
      World.isWith(error, { reason: "Unreachable" });
    }),
  );
});
