/** What staff want to know of an order before they accept it: what is unusual about it, and what the internet says of its names. */
import { and, between, eq, inArray, ne, sql } from "drizzle-orm";
import { Array, DateTime, Effect, HashMap, Option, pipe, Predicate, Struct } from "effect";
import type { IpNetwork } from "effect/net";

import { freeMailboxAt } from "#domain/FreeMail";
import type { CustomerId, InvoiceId, OrderId } from "#domain/Ids";
import { isWithin, networkOfVisitor } from "#domain/Network";
import type { NameInOrder, Signal } from "#domain/Orders";
import type { CountryCode, Email } from "#domain/Text";

import { beyond } from "./database/Changes.ts";
import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { isFrom } from "./database/Search.ts";
import * as Hosted from "./Hosted.ts";
import * as Ledger from "./Ledger.ts";
import { asked, inquiry } from "./Operation.ts";
import { ofName } from "./Reference.ts";
import * as Registration from "./Registration.ts";

/** What has to be known of an order to judge it. */
interface Judged {
  readonly id: OrderId;
  readonly createdAt: DateTime.Utc;
  readonly ip: string | null;
  readonly invoice: { readonly id: InvoiceId } | null;
  readonly customer: {
    readonly id: CustomerId;
    readonly address: { readonly country: CountryCode } | null;
    readonly createdAt: DateTime.Utc;
    readonly email: Email | null;
  };
}

/** So much is shown of what came from one address. More of it says nothing more. */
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
  return Array.isReadonlyArrayEmpty(orders) && Array.isReadonlyArrayEmpty(customers)
    ? []
    : [{ _tag: "SameAddress", orders: Array.map(orders, Struct.omit(["customerId"])), customers } satisfies Signal];
});

/** What went wrong with the payment of an invoice, or is strange about it. */
const inPayment = Effect.fnUntraced(function* ({ customer }: Judged, invoiceId: InvoiceId) {
  const { read } = yield* Database;
  const { activities, allocations, transactions } = tables;
  const { activity } = activities;
  const count = yield* read.$count(
    activities,
    and(
      eq(activities.customerId, customer.id),
      inArray(sql`${activity} ->> '_tag'`, ["ChargeFailed", "PaymentFailed"]),
      Ledger.isAbout(activity, invoiceId),
    ),
  );
  const home = customer.address?.country;
  const [paid] =
    home === undefined
      ? []
      : yield* read
          .select({ card: transactions.cardCountry })
          .from(allocations)
          .innerJoin(transactions, eq(transactions.id, allocations.transactionId))
          .where(and(eq(allocations.invoiceId, invoiceId), ne(transactions.cardCountry, home)))
          .limit(1);
  const card = paid?.card ?? null;
  return [
    ...(count === 0 ? [] : [{ _tag: "FailedPayments", count } satisfies Signal]),
    ...(card === null || home === undefined ? [] : [{ _tag: "OtherCountry", card, customer: home } satisfies Signal]),
  ];
});

/** What is unusual about an order. Each is a reason to look closer, and none to refuse it. */
export const signalsOf = Effect.fn("Judging.signalsOf")(function* (order: Judged) {
  const { read } = yield* Database;
  const { createdAt, customer, id, invoice, ip } = order;
  const before = yield* read.query.orders.findFirst({
    where: { customerId: customer.id, id: { lt: id } },
    columns: { id: true },
  });
  const frauds = yield* read.query.orders.findMany({
    where: { customerId: customer.id, status: "fraud", id: { ne: id } },
    columns: { id: true, number: true },
    orderBy: { id: "desc" },
    limit: most,
  });
  const mailbox = customer.email === null ? null : freeMailboxAt(customer.email);
  const isNew = DateTime.isLessThan(createdAt, DateTime.add(customer.createdAt, { days: 1 }));
  const visitor = ip === null ? Option.none() : networkOfVisitor(ip);
  return [
    ...(frauds.length === 0 ? [] : [{ _tag: "EarlierFraud", orders: frauds } satisfies Signal]),
    ...(invoice === null ? [] : yield* inPayment(order, invoice.id)),
    ...(Option.isNone(visitor) ? [] : yield* fromSameAddress(order, visitor.value)),
    ...(isNew ? [{ _tag: "NewAccount" } satisfies Signal] : []),
    ...(before === undefined ? [{ _tag: "FirstOrder" } satisfies Signal] : []),
    ...(mailbox === null ? [] : [{ _tag: "FreeMailbox", domain: mailbox } satisfies Signal]),
  ];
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
