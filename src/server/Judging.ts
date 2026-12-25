/** What staff want to know of an order before they accept it: who ordered it, how it was paid, and what the internet says of its names. */
import { and, between, count, desc, eq, gt, inArray, isNotNull, lt, ne, sql } from "drizzle-orm";
import { Array, DateTime, Effect, HashMap, Option, pipe, Predicate, Struct } from "effect";
import type { IpNetwork } from "effect/net";

import * as Amount from "#domain/Amount";
import { freeMailboxAt } from "#domain/FreeMail";
import type { CustomerId, InvoiceId, OrderId } from "#domain/Ids";
import type { Currency } from "#domain/Money";
import { isWithin, networkOfVisitor } from "#domain/Network";
import type { NameInOrder, OrderChecks } from "#domain/Orders";
import type { CountryCode, Email } from "#domain/Text";
import type { InvoiceStatus } from "#domain/Vocabulary";

import { beyond } from "./database/Changes.ts";
import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { isFrom, naming } from "./database/Search.ts";
import * as Hosted from "./Hosted.ts";
import * as Ledger from "./Ledger.ts";
import { asked, inquiry, known } from "./Operation.ts";
import * as Payments from "./Payments.ts";
import { ofInvoice, ofName } from "./Reference.ts";
import * as Registration from "./Registration.ts";
import { permitted } from "./Staff.ts";

/** What has to be known of an order to judge it. */
interface Judged {
  readonly id: OrderId;
  readonly createdAt: DateTime.Utc;
  readonly ip: string | null;
  readonly invoice: { readonly id: InvoiceId; readonly status: InvoiceStatus } | null;
  readonly customer: {
    readonly id: CustomerId;
    readonly address: { readonly country: CountryCode } | null;
    readonly createdAt: DateTime.Utc;
    readonly email: Email | null;
    readonly money: Currency;
  };
}

/** So much is shown of what is alike. More of it says nothing more. */
const most = 10;

/** What others did from the same address within a day of the order. That the customer orders from it again is nothing unusual. */
const fromSameAddress = Effect.fnUntraced(function* ({ createdAt, customer }: Judged, network: IpNetwork.IpNetwork) {
  const { read } = yield* Database;
  const { activities } = tables;
  const begin = DateTime.subtract(createdAt, { days: 1 });
  const end = DateTime.add(createdAt, { days: 1 });
  const orders = yield* read.query.orders.findMany({
    where: {
      customerId: { ne: customer.id },
      createdAt: { gte: begin, lte: end },
      RAW: ({ ip }) => isFrom(ip, network),
    },
    columns: { id: true, number: true, customerId: true },
    with: { customer: ofName },
    orderBy: { id: "desc" },
    limit: most,
  });
  const opened = yield* read
    .select({ customerId: activities.customerId, ip: activities.ip })
    .from(activities)
    .where(
      and(
        between(activities.createdAt, begin, end),
        eq(sql`${activities.activity} ->> '_tag'`, "AccountCreated"),
        // Staff open accounts for many customers from one place.
        ne(activities.actor, "admin"),
      ),
    );
  const others = pipe(
    opened,
    Array.filter(({ ip }) => isWithin([network], ip)),
    Array.map(Struct.get("customerId")),
    Array.filter(Predicate.isNotNull),
    Array.filter((other) => other !== customer.id && !Array.some(orders, ({ customerId }) => customerId === other)),
  );
  const customers = yield* read.query.customers.findMany({
    ...ofName,
    where: { id: { in: others } },
    orderBy: { id: "desc" },
    limit: most,
  });
  return { orders: Array.map(orders, Struct.omit(["customerId"])), customers };
});

/** How often the payment of an invoice failed, and where the card is from that paid it. One from elsewhere counts more. */
const inPayment = Effect.fnUntraced(function* ({ customer }: Judged, invoiceId: InvoiceId) {
  const { read } = yield* Database;
  const { activities, allocations, transactions } = tables;
  const { activity } = activities;
  const failures = yield* read.$count(
    activities,
    and(
      eq(activities.customerId, customer.id),
      inArray(sql`${activity} ->> '_tag'`, ["ChargeFailed", "PaymentFailed"]),
      naming(activities.names, [invoiceId]),
    ),
  );
  const [paid] = yield* (
    read
      .select({ card: transactions.cardCountry })
      .from(allocations)
      .innerJoin(transactions, eq(transactions.id, allocations.transactionId))
      .where(and(eq(allocations.invoiceId, invoiceId), isNotNull(transactions.cardCountry)))
      // Of several cards, one from elsewhere counts more.
      .orderBy(...(customer.address === null ? [] : [eq(transactions.cardCountry, customer.address.country)]))
      .limit(1)
  );
  return { failures, card: paid?.card ?? null };
});

/** Where the customer gets mails, and whether somebody reads them there. */
const mailboxOf = Effect.fnUntraced(function* (address: Email) {
  const { read } = yield* Database;
  const reader = yield* read.query.users.findFirst({
    where: { email: address, verifiedAt: { isNotNull: true } },
    columns: { id: true },
  });
  return { address, isConfirmed: reader !== undefined, freeAt: freeMailboxAt(address) };
});

/** What the customer had ordered before, and how much of that was paid back. */
const before = Effect.fnUntraced(function* ({ customer, id }: Judged) {
  const { read } = yield* Database;
  const { invoices, orders } = tables;
  const [found] = yield* read
    .select({ count: count(), refunded: count(sql`case when ${eq(invoices.status, "refunded")} then 1 end`) })
    .from(orders)
    .leftJoin(invoices, eq(invoices.id, orders.invoiceId))
    .where(and(eq(orders.customerId, customer.id), lt(orders.id, id)));
  return found ?? { count: 0, refunded: 0 };
});

/** What the customer owes besides the order, beginning with what is due first. */
const owedBy = Effect.fnUntraced(function* ({ customer, invoice }: Judged) {
  const { read } = yield* Database;
  const found = yield* read.query.invoices.findMany({
    ...ofInvoice,
    columns: { ...ofInvoice.columns, credit: true, paid: true, payable: true, dueOn: true },
    where: { customerId: customer.id, status: "unpaid", ...(invoice === null ? {} : { id: { ne: invoice.id } }) },
    orderBy: { dueOn: "asc", id: "asc" },
    limit: most,
  });
  return Array.map(found, ({ credit, dueOn, paid, payable, ...own }) => ({
    invoice: own,
    balance: { amount: Ledger.balanceOf({ credit, paid, payable }), currency: customer.money },
    dueOn,
  }));
});

/** What there is to know of an order and its customer. Each may be a reason to look closer, and none is one to refuse it. */
export const checksOf = Effect.fn("Judging.checksOf")(function* (order: Judged) {
  const { read } = yield* Database;
  const { createdAt, customer, id, invoice, ip } = order;
  const frauds = yield* read.query.orders.findMany({
    where: { customerId: customer.id, status: "fraud", id: { ne: id } },
    columns: { id: true, number: true },
    orderBy: { id: "desc" },
    limit: most,
  });
  const visitor = ip === null ? Option.none() : networkOfVisitor(ip);
  const { card, failures } = invoice === null ? { card: null, failures: 0 } : yield* inPayment(order, invoice.id);
  return {
    country: { customer: customer.address?.country ?? null, card },
    email: customer.email === null ? null : yield* mailboxOf(customer.email),
    account: {
      openedAt: customer.createdAt,
      isNew: DateTime.isLessThan(createdAt, DateTime.add(customer.createdAt, { days: 1 })),
    },
    earlier: yield* before(order),
    failedPayments: failures,
    sameAddress: Option.isNone(visitor) ? null : yield* fromSameAddress(order, visitor.value),
    frauds,
    ...((yield* permitted)("billing") ? { owed: yield* owedBy(order) } : {}),
  } satisfies OrderChecks;
});

/** What was paid for an order, and how much of that can go back to where it came from. */
export const paymentOf = Effect.fn("Judging.paymentOf")(function* ({ customer, invoice }: Judged) {
  if (invoice?.status !== "paid") return null;
  const { read } = yield* Database;
  const { paidOn, ...held } = yield* known(
    read.query.invoices.findFirst({
      where: { id: invoice.id },
      columns: { credit: true, paid: true, paidOn: true },
    }),
  );
  const amount = Ledger.heldBy(held);
  if (amount <= 0 || paidOn === null) return null;
  const { allocations, transactions } = tables;
  const [last] = yield* read
    .select({ gateway: transactions.gateway, method: transactions.method })
    .from(allocations)
    .innerJoin(transactions, eq(transactions.id, allocations.transactionId))
    .where(and(eq(allocations.invoiceId, invoice.id), gt(allocations.amount, Amount.zero)))
    .orderBy(desc(transactions.id))
    .limit(1);
  // A provider whose settings are wrong pays nothing back, and the order is worth a look all the same.
  const parts = yield* Payments.returnable(invoice, amount).pipe(
    Effect.catchTag("ModuleError", () => Effect.succeed([])),
  );
  return {
    amount: { amount, currency: customer.money },
    paidOn,
    paidBy: last ?? null,
    returnable: { amount: Amount.sumAll(Array.map(parts, Struct.get("amount"))), currency: customer.money },
  };
});

/** Asks a few at a time, as name servers and registries limit how often they are asked. */
const politely = { concurrency: 8 };

/** What registries and name servers say now of the names in an order. */
export const namesIn = Effect.fn("Judging.namesIn")(function* (id: OrderId) {
  const { read } = yield* Database;
  const { domains, services } = yield* inquiry(
    asked(
      read.query.orders.findFirst({
        where: { id },
        columns: { id: true },
        with: { services: { columns: { domain: true } }, domains: { columns: { name: true, status: true } } },
      }),
    ),
  );
  yield* beyond;
  const servers = yield* Effect.orDie(read.query.servers.findMany({ columns: { hostname: true, ip: true } }));
  const here = yield* Effect.forEach(
    servers,
    ({ hostname, ip }) =>
      ip === ""
        ? Effect.map(
            Hosted.addressesOf(hostname),
            Option.getOrElse(() => []),
          )
        : Effect.succeed([ip]),
    politely,
  );
  const wanted = Array.map(
    Array.filter(domains, ({ status }) => status === "pending"),
    Struct.get("name"),
  );
  const states = HashMap.fromIterable(
    Array.map(yield* Registration.stateOf(wanted), ({ name, status }) => [name, status] as const),
  );
  const names = Array.dedupe([
    ...Array.map(domains, Struct.get("name")),
    ...Array.filter(Array.map(services, Struct.get("domain")), Predicate.isNotNull),
  ]);
  return yield* Effect.forEach(
    names,
    (name) =>
      Effect.map(Hosted.addressesOf(name), (found): NameInOrder => ({
        name,
        registry: Option.getOrNull(HashMap.get(states, name)),
        leading: Hosted.leadingOf(found, Array.flatten(here)),
      })),
    politely,
  );
});
