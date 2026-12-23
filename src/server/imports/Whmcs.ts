/**
 * Reads what a WHMCS knows through its API and writes it down as the files of an import, which can be read, corrected
 * and taken over like any others. Nothing is changed there.
 *
 * It follows the public reference of that API and nothing else. What an answer lacks is missing in the files, where the
 * check of the import finds it. What the API does not tell, or what wsctl has no place for, is counted.
 */
import {
  Array,
  BigDecimal,
  Effect,
  Match,
  Option,
  Predicate,
  Record,
  Redacted,
  Result,
  Schema,
  Stream,
  String,
} from "effect";
import { HttpClientRequest } from "effect/http";

import { ImportFile, type ImportPlan } from "#domain/Imports";

import { exchange, Http, json } from "../modules/Http.ts";
import { isRefusal, refused, unreachable } from "../modules/ModuleError.ts";
import { fileOf, type Lines } from "./Reading.ts";

/** How somebody gets in: with a pair of API credentials, and with a key if the addresses that may ask are limited. */
export interface Access {
  /** Where the installation is, such as `https://billing.example.com`. */
  readonly address: URL;
  readonly identifier: string;
  readonly secret: Redacted.Redacted;
  readonly accessKey: Option.Option<Redacted.Redacted>;
}

type Entry = Readonly<Record<string, unknown>>;

/**
 * What somebody has to know of besides the files:
 * - `drafts`: invoices that were never issued, which are not brought
 * - `attachments`: files of tickets, which are not brought
 * - `fields`: values of custom fields, which are not brought
 * - `options`: configurable options of services, which are not brought
 * - `extras`: what domains have besides the name, such as the protection of their owner, which is not brought
 * - `people`: people who sign in to an account beside its owner, who are not brought
 * - `passwords`: accounts of which no password came
 * - `marked`: texts that were written as HTML, such as `R&amp;D`, and are plain ones in the files
 */
export const Told = Schema.Literals([
  "drafts",
  "attachments",
  "fields",
  "options",
  "extras",
  "people",
  "passwords",
  "marked",
]);
export type Told = typeof Told.Type;

const isEntry = Predicate.isObject;

/** What an answer says, whether it is written as a text, a number or a yes. */
const text = (entry: Entry, name: string): string =>
  Match.value(entry[name]).pipe(
    Match.when(Match.string, (said) => said),
    Match.when(Match.number, (number) => `${number}`),
    Match.when(true, () => "yes"),
    Match.orElse(() => ""),
  );

const isYes = (entry: Entry, name: string): boolean => Array.contains(["yes", "on", "1", "true"], text(entry, name));
const yes = (is: boolean): string => (is ? "yes" : "");

/** An ID of nothing is zero there. */
const idIn = (entry: Entry, name: string): string => {
  const id = text(entry, name);
  return id === "0" ? "" : id;
};

/** The day of a day or of a moment. One that never was is written with zeros. */
const dayIn = (entry: Entry, name: string): string => {
  const day = String.slice(0, 10)(text(entry, name));
  return String.startsWith("0000")(day) ? "" : day;
};

/** Some answers have a name such as `domains[domain][0][id]` where others have one thing in another. */
const nested = (parts: ReadonlyArray<readonly [path: ReadonlyArray<string>, value: unknown]>): Entry =>
  Record.map(
    Array.groupBy(parts, ([[name = ""]]) => name),
    (own) => {
      const deeper = Array.filter(own, ([path]) => path.length > 1);
      return Array.isReadonlyArrayEmpty(deeper)
        ? Array.headNonEmpty(own)[1]
        : nested(Array.map(deeper, ([path, value]) => [Array.drop(path, 1), value] as const));
    },
  );

const unfolded = (answer: Entry): Entry =>
  nested(
    Array.map(Record.toEntries(answer), ([name, value]) => [
      String.split(/\]\[|\[/)(String.replace(/\]$/, "")(name)),
      value,
    ]),
  );

/** The entries of a list, such as those of `clients`, which are in its `client`. An empty list is an empty text. */
const listIn = (answer: Entry, name: string): ReadonlyArray<Entry> => {
  const list = answer[name];
  const [inner] = isEntry(list) ? Record.values(list) : [];
  const held = Array.isArray(list) ? list : inner;
  const entries = Array.isArray(held) ? held : isEntry(held) ? Record.values(held) : [];
  return Array.filter(entries, isEntry);
};

const Answer = Schema.Record(Schema.String, Schema.Unknown);

/** Asks for one thing. */
const asking = ({ accessKey, address, identifier, secret }: Access) =>
  Effect.fnUntraced(function* (action: string, given: Readonly<Record<string, string>> = {}) {
    const { verifying } = yield* Http;
    const url = new URL("includes/api.php", String.endsWith("/")(address.href) ? address : new URL(`${address.href}/`));
    const request = HttpClientRequest.post(url).pipe(
      HttpClientRequest.bodyUrlParams({
        ...given,
        identifier,
        secret: Redacted.value(secret),
        ...Option.match(accessKey, { onNone: () => ({}), onSome: (key) => ({ accesskey: Redacted.value(key) }) }),
        action,
        responsetype: "json",
      }),
    );
    const answer = unfolded(yield* Effect.flatMap(exchange(verifying, request), json(Answer)));
    if (text(answer, "result") === "success") return answer;
    return yield* refused(`${action}: ${text(answer, "message") || "It did not say why."}`);
  });

type Ask = ReturnType<typeof asking>;

const atOnce = 250;

/**
 * All entries of a list that comes in parts, which can be smaller than was asked for. What is written there meanwhile
 * moves the parts, so in the end they are counted.
 */
const listed = Effect.fnUntraced(function* (
  ask: Ask,
  action: string,
  name: string,
  given: Readonly<Record<string, string>> = {},
) {
  const part = Effect.fnUntraced(function* (start: number) {
    const answer = yield* ask(action, { ...given, limitstart: `${start}`, limitnum: `${atOnce}` });
    const entries = listIn(answer, name);
    const next = start + entries.length;
    const total = Number(text(answer, "totalresults") || Number.NaN);
    if (!Number.isSafeInteger(total)) return yield* unreachable(`${action} does not say how many there are.`);
    if (next < total && Array.isReadonlyArrayEmpty(entries)) {
      return yield* unreachable(`${action} says that there are ${total} and gives ${next}.`);
    }
    return [[{ entries, total }], next < total ? Option.some(next) : Option.none()] as const;
  });
  const parts = yield* Stream.runCollect(Stream.paginate(0, part));
  const own = new Map(
    Array.flatMap(parts, ({ entries }) => Array.map(entries, (entry) => [text(entry, "id"), entry] as const)),
  );
  return Array.some(parts, ({ total }) => total !== own.size)
    ? yield* unreachable(`What ${action} lists has changed meanwhile. Try again when nobody works there.`)
    : Array.fromIterable(own.values());
});

const cycles: Readonly<Record<string, string>> = {
  "One Time": "onetime",
  "Free Account": "free",
  "Semi-Annually": "semiannually",
};
const cycleOf = (entry: Entry): string => {
  const cycle = text(entry, "billingcycle");
  return cycles[cycle] ?? String.toLowerCase(cycle);
};

/** Their names of a status are those of wsctl but for how they are written, such as `Transferred Away`. */
const worded = (name: string): string => String.replaceAll(/[\s-]+/g, "_")(String.toLowerCase(name));

const languages: Readonly<Record<string, string>> = {
  english: "en",
  german: "de",
  french: "fr",
  japanese: "ja",
  "portuguese-br": "pt-BR",
  chinese: "zh-Hans",
};

/** A number with the code of its country has a full stop behind that code. */
const phoneIn = (entry: Entry): string => {
  const whole = text(entry, "phonenumberformatted");
  return String.startsWith("+")(whole) ? String.replace(".", "")(whole) : text(entry, "phonenumber");
};

const personIn = (entry: Entry): string =>
  text(entry, "fullname") || String.trim(`${text(entry, "firstname")} ${text(entry, "lastname")}`);

const addressIn = (entry: Entry) => ({
  address1: text(entry, "address1"),
  address2: text(entry, "address2"),
  city: text(entry, "city"),
  area: text(entry, "state"),
  postcode: text(entry, "postcode"),
  country: text(entry, "countrycode") || text(entry, "country"),
  phone: phoneIn(entry),
});

/** The one who signs in to an account. Before there were several, it was the account itself. */
const ownerIn = (client: Entry) => Array.findFirst(listIn(client, "users"), (user) => isYes(user, "is_owner"));

const customerOf = (listing: Entry, client: Entry, groups: ReadonlyMap<string, string>, passwordHash: string) => {
  const owner = Option.getOrElse(ownerIn(client), (): Entry => ({}));
  const language = String.toLowerCase(text(client, "language"));
  return {
    id: text(listing, "id"),
    email: text(client, "email"),
    name: personIn(client),
    company: text(client, "companyname"),
    ...addressIn(client),
    taxId: text(client, "tax_id"),
    currency: text(client, "currency_code"),
    language: languages[language] ?? "",
    group: groups.get(idIn(client, "groupid")) ?? "",
    status: worded(text(client, "status")),
    registeredOn: dayIn(listing, "datecreated"),
    ownerEmail: text(owner, "email"),
    ownerName: text(owner, "name"),
    passwordHash,
    verified: yes(isYes(client, "email_verified")),
    credit: text(client, "credit"),
    gateway: text(client, "defaultgateway"),
    taxExempt: yes(isYes(client, "taxexempt")),
    lateFeeExempt: yes(isYes(client, "latefeeoveride")),
    noticeExempt: yes(isYes(client, "overideduenotices")),
    chargeExempt: yes(isYes(client, "disableautocc")),
    staysActive: yes(isYes(client, "overrideautoclose")),
    separateInvoices: yes(isYes(client, "separateinvoices")),
    marketing: yes(isYes(client, "marketing_emails_opt_in")),
    notes: text(client, "notes"),
  };
};

const copied = {
  generalemails: "general",
  invoiceemails: "invoice",
  productemails: "product",
  domainemails: "domain",
  supportemails: "support",
};

const contactOf = (contact: Entry) => ({
  id: text(contact, "id"),
  customer: text(contact, "userid"),
  email: text(contact, "email"),
  name: personIn(contact),
  company: text(contact, "companyname"),
  ...addressIn(contact),
  copies: Array.join(
    Array.flatMap(Record.toEntries(copied), ([flag, kind]) => (isYes(contact, flag) ? [kind] : [])),
    " ",
  ),
});

/** Services and their add-ons have IDs of their own, which can be the same. */
const addonId = (id: string): string => `addon-${id}`;

const serviceOf = (service: Entry) => ({
  id: text(service, "id"),
  customer: text(service, "clientid"),
  product: text(service, "name"),
  quantity: text(service, "qty"),
  status: worded(text(service, "status")),
  domain: text(service, "domain"),
  username: text(service, "username"),
  password: text(service, "password"),
  server: text(service, "servername"),
  ip: text(service, "dedicatedip"),
  cycle: cycleOf(service),
  firstAmount: text(service, "firstpaymentamount"),
  recurringAmount: text(service, "recurringamount"),
  registeredOn: dayIn(service, "regdate"),
  paidUntil: dayIn(service, "nextduedate"),
  suspendedFor: text(service, "suspensionreason"),
  overdueExempt: yes(isYes(service, "overideautosuspend")),
  gateway: text(service, "paymentmethod"),
  subscription: text(service, "subscriptionid"),
  notes: text(service, "notes"),
});

const addonOf = (addon: Entry) => ({
  id: addonId(text(addon, "id")),
  customer: text(addon, "userid"),
  parent: text(addon, "serviceid"),
  name: text(addon, "name"),
  taxed: isYes(addon, "tax") ? "yes" : "no",
  quantity: text(addon, "qty"),
  status: worded(text(addon, "status")),
  cycle: cycleOf(addon),
  recurringAmount: text(addon, "recurring"),
  registeredOn: dayIn(addon, "regdate"),
  paidUntil: dayIn(addon, "nextduedate"),
  gateway: text(addon, "paymentmethod"),
  notes: text(addon, "notes"),
});

const domainOf = (domain: Entry) => ({
  id: text(domain, "id"),
  customer: text(domain, "userid"),
  name: String.toLowerCase(text(domain, "domainname")),
  registrar: text(domain, "registrar"),
  status: worded(text(domain, "status")),
  years: text(domain, "regperiod"),
  firstAmount: text(domain, "firstpaymentamount"),
  recurringAmount: text(domain, "recurringamount"),
  registeredOn: dayIn(domain, "regdate"),
  expiresOn: dayIn(domain, "expirydate"),
  paidUntil: dayIn(domain, "nextduedate"),
  autoRenew: isYes(domain, "donotrenew") ? "no" : "yes",
  gateway: text(domain, "paymentmethod"),
  notes: text(domain, "notes"),
});

/** What an invoice asks for is not always its total there, from which something can have been taken already. */
const sumOf = (invoice: Entry, names: ReadonlyArray<string>): string =>
  BigDecimal.format(
    BigDecimal.sumAll(Array.flatMap(names, (name) => Option.toArray(BigDecimal.fromString(text(invoice, name))))),
  );

/** Where invoices have numbers of their own, one without a number is only a request for payment. Elsewhere its ID is its number. */
const invoiceOf = (invoice: Entry, areNumbered: boolean) => {
  const id = text(invoice, "id");
  const number = text(invoice, "invoicenum");
  const status = worded(text(invoice, "status"));
  const isOpen = Array.contains(["unpaid", "collections", "payment_pending"], status);
  const isRequest = areNumbered && isOpen && number === "";
  return {
    id,
    customer: text(invoice, "userid"),
    number: isRequest ? "" : number || id,
    proforma: isRequest ? id : "",
    status: isOpen ? "unpaid" : status,
    issuedOn: dayIn(invoice, "date"),
    dueOn: dayIn(invoice, "duedate"),
    paidOn: dayIn(invoice, "datepaid"),
    total: sumOf(invoice, ["subtotal", "tax", "tax2"]),
    tax1Rate: text(invoice, "taxrate"),
    tax1: text(invoice, "tax"),
    tax2Rate: text(invoice, "taxrate2"),
    tax2: text(invoice, "tax2"),
    credit: text(invoice, "credit"),
    gateway: text(invoice, "paymentmethod"),
    notes: text(invoice, "notes"),
  };
};

/** What a line of an invoice is for, if that is among what the customer has. */
interface Holding {
  readonly services: ReadonlySet<string>;
  readonly domains: ReadonlySet<string>;
}

const lineOf = (invoice: string, item: Entry, { domains, services }: Holding) => {
  const type = text(item, "type");
  const id = type === "Addon" ? addonId(text(item, "relid")) : text(item, "relid");
  return {
    invoice,
    description: text(item, "description") || "-",
    amount: text(item, "amount"),
    taxed: isYes(item, "taxed") ? "yes" : "no",
    service: Array.contains(["Hosting", "Addon"], type) && services.has(id) ? id : "",
    domain: String.startsWith("Domain")(type) && domains.has(id) ? id : "",
  };
};

const isNothing = (amount: string): boolean => Number(amount) === 0;

const paymentOf = (transaction: Entry) => {
  const [paid, returned] = [text(transaction, "amountin"), text(transaction, "amountout")];
  return {
    id: text(transaction, "id"),
    customer: text(transaction, "userid"),
    invoice: idIn(transaction, "invoiceid"),
    gateway: text(transaction, "gateway"),
    reference: text(transaction, "transid"),
    paidOn: dayIn(transaction, "date"),
    amount: isNothing(paid) ? `-${returned}` : paid,
    fee: text(transaction, "fees"),
    refundOf: idIn(transaction, "refundid"),
    note: text(transaction, "description"),
  };
};

const ticketOf = (ticket: Entry, services: ReadonlySet<string>) => {
  const customer = idIn(ticket, "userid");
  const [, service = ""] = /^S(\d+)$/.exec(text(ticket, "service")) ?? [];
  return {
    id: text(ticket, "ticketid"),
    customer,
    guestName: customer === "" ? text(ticket, "name") : "",
    guestEmail: customer === "" ? text(ticket, "email") : "",
    number: text(ticket, "tid"),
    department: text(ticket, "deptname"),
    subject: text(ticket, "subject"),
    status: text(ticket, "status"),
    priority: String.toLowerCase(text(ticket, "priority")),
    service: services.has(service) ? service : "",
  };
};

/** The first reply is the message with which the ticket was opened. Notes are only for the staff. */
const messagesOf = (ticket: Entry) => {
  const id = text(ticket, "ticketid");
  return [
    ...Array.map(listIn(ticket, "replies"), (reply) => ({
      id: `${id}-${text(reply, "replyid")}`,
      ticket: id,
      author: text(reply, "admin") === "" && text(reply, "requestor_type") !== "Operator" ? "customer" : "staff",
      admin: text(reply, "admin"),
      writtenAt: text(reply, "date"),
      message: text(reply, "message") || "-",
      internal: "",
    })),
    ...Array.map(listIn(ticket, "notes"), (note) => ({
      id: `${id}-note-${text(note, "noteid")}`,
      ticket: id,
      author: "staff",
      admin: text(note, "admin"),
      writtenAt: text(note, "date"),
      message: text(note, "message") || "-",
      internal: "yes",
    })),
  ];
};

const attachedTo = (message: Entry): number =>
  Array.filter(listIn(message, "attachments"), (file) => text(file, "filename") !== "").length;

const filledIn = (entry: Entry, name: string): number =>
  Array.filter(listIn(entry, name), (field) => text(field, "value") !== "").length;

const marks: Readonly<Record<string, string>> = {
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#34;": '"',
  "&#39;": "'",
  "&#039;": "'",
  "&amp;": "&",
};
const mark = new RegExp(Array.join(Record.keys(marks), "|"), "g");

/** A text in which every such sign is written as HTML wants it was written as HTML. Any other is what it says. */
const isMarked = (written: string): boolean =>
  !/[<>"]/.test(written) &&
  Option.isSome(String.search(mark)(written)) &&
  !String.includes("&")(String.replaceAll(mark, "")(written));

const unmarked = (written: string): string =>
  // oxlint-disable-next-line effecttsgo/prefer-effect-string -- Effect's own does not ask a function.
  isMarked(written) ? written.replace(mark, (sign) => marks[sign] ?? sign) : written;

/** What stands there for a status that is called otherwise here. */
const values = { tickets: { status: { "Customer-Reply": "customer_reply" } } } satisfies ImportPlan["values"];

const count = (entries: ReadonlyArray<Entry>, of: (entry: Entry) => number): number =>
  Array.reduce(entries, 0, (sum, entry) => sum + of(entry));

/** So many questions are asked at a time, as people work there meanwhile. */
const politely = { concurrency: 4 };

/** Reads everything. It takes as long as the other side needs for a question for each account, invoice and ticket. */
export const read = Effect.fn("Whmcs.read")(function* (access: Access) {
  const ask = asking(access);
  const groups = new Map(
    Array.map(
      listIn(yield* ask("GetClientGroups"), "groups"),
      (group) => [text(group, "id"), text(group, "groupname")] as const,
    ),
  );
  const clients = yield* listed(ask, "GetClients", "clients");
  const accounts = yield* Effect.forEach(
    clients,
    Effect.fnUntraced(function* (listing) {
      const clientid = text(listing, "id");
      const said = yield* ask("GetClientsDetails", { clientid });
      const client = isEntry(said["client"]) ? said["client"] : said;
      const passwordHash = yield* ask("GetClientPassword", { userid: clientid }).pipe(
        Effect.map((answer) => text(answer, "password")),
        // Without the password, its owner asks for a new one.
        Effect.catchIf(isRefusal, () => Effect.succeed("")),
      );
      const transactions = listIn(yield* ask("GetTransactions", { clientid }), "transactions");
      return { client, transactions, row: customerOf(listing, client, groups, passwordHash) };
    }),
    politely,
  );
  const contacts = yield* listed(ask, "GetContacts", "contacts");
  const services = yield* listed(ask, "GetClientsProducts", "products");
  const addons = yield* listed(ask, "GetClientsAddons", "addons");
  const domains = yield* listed(ask, "GetClientsDomains", "domains");
  const [issued, drafts] = Array.partition(yield* listed(ask, "GetInvoices", "invoices"), (invoice) =>
    text(invoice, "status") === "Draft" ? Result.fail(invoice) : Result.succeed(invoice),
  );
  const invoices = yield* Effect.forEach(
    issued,
    (invoice) => Effect.map(ask("GetInvoice", { invoiceid: text(invoice, "id") }), (whole) => ({ invoice, whole })),
    politely,
  );
  const tickets = yield* Effect.forEach(
    yield* listed(ask, "GetTickets", "tickets", { ignore_dept_assignments: "true" }),
    (ticket) => ask("GetTicket", { ticketid: text(ticket, "id"), repliessort: "ASC" }),
    politely,
  );

  const serviceRows = [...Array.map(services, serviceOf), ...Array.map(addons, addonOf)];
  const holding = {
    services: new Set(Array.map(serviceRows, ({ id }) => id)),
    domains: new Set(Array.map(domains, (domain) => text(domain, "id"))),
  };
  const areNumbered = Array.some(issued, (invoice) => text(invoice, "invoicenum") !== "");
  const lines: Readonly<Record<ImportFile, Lines>> = {
    customers: Array.map(accounts, ({ row }) => row),
    contacts: Array.map(contacts, contactOf),
    services: serviceRows,
    domains: Array.map(domains, domainOf),
    invoices: Array.map(invoices, ({ invoice }) => invoiceOf(invoice, areNumbered)),
    lines: Array.flatMap(invoices, ({ invoice, whole }) =>
      Array.map(listIn(whole, "items"), (item) => lineOf(text(invoice, "id"), item, holding)),
    ),
    payments: Array.flatMap(accounts, ({ transactions }) =>
      Array.filter(Array.map(transactions, paymentOf), ({ amount }) => !isNothing(amount)),
    ),
    tickets: Array.map(tickets, (ticket) => ticketOf(ticket, holding.services)),
    messages: Array.flatMap(tickets, messagesOf),
  };
  const messages = Array.flatMap(tickets, (ticket) => [...listIn(ticket, "replies"), ...listIn(ticket, "notes")]);
  const told: Readonly<Record<Told, number>> = {
    drafts: drafts.length,
    attachments: count(messages, attachedTo),
    fields: count([...Array.map(accounts, ({ client }) => client), ...services], (entry) =>
      filledIn(entry, "customfields"),
    ),
    options: count(services, (service) => filledIn(service, "configoptions")),
    extras: count(
      domains,
      (domain) =>
        Array.filter(["dnsmanagement", "emailforwarding", "idprotection"], (extra) => isYes(domain, extra)).length,
    ),
    people: count(
      Array.map(accounts, ({ client }) => client),
      (client) => Array.filter(listIn(client, "users"), (user) => !isYes(user, "is_owner")).length,
    ),
    passwords: Array.filter(accounts, ({ row }) => row.passwordHash === "").length,
    marked: Array.filter(Array.flatMap(Record.values(lines), Array.flatMap(Record.values)), isMarked).length,
  };
  const plan = { source: "whmcs", values } satisfies typeof ImportPlan.Encoded;
  const files = yield* Effect.forEach(
    Array.filter(ImportFile.literals, (file) => Array.isReadonlyArrayNonEmpty(lines[file])),
    (file) => Effect.map(fileOf(file, Array.map(lines[file], Record.map(unmarked))), (bytes) => [file, bytes] as const),
  );
  return { files: Record.fromEntries(files), plan, told };
});
