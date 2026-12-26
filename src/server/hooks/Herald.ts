/**
 * Writes down what happened for the hooks that wait for it, as everything is
 * at the end of the operation, and orders that it is sent, and that the plugins
 * that listen for it hear of it. All of it is ordered in the transaction and
 * done after it: nobody is told of what was undone, nothing is lost that was
 * done, and whoever is told cannot stop it.
 */
import { and, type AnyColumn, type SQL, sql } from "drizzle-orm";
import { Array, DateTime, Effect, Layer, Predicate, Struct } from "effect";

import type { Activity } from "#domain/Activity";
import type * as Amount from "#domain/Amount";
import { amountOf, type Event, type EventName, fits } from "#domain/Hooks";
import type { DomainId, InvoiceId, OrderId, QuoteId, ServiceId, TicketId } from "#domain/Ids";
import { convert, type Currency, type Money } from "#domain/Money";
import { countedDays } from "#domain/Notifications";
import { statusName } from "#localization/Statuses";

import { ActorKind, columns } from "../Actor.ts";
import * as Currencies from "../Currencies.ts";
import { Database, Writer } from "../database/Database.ts";
import * as tables from "../database/schema/index.ts";
import { given } from "../database/Search.ts";
import { hear, type Jobs, tell } from "../Jobs.ts";
import { balanceOf } from "../Ledger.ts";
import { Herald, known, type News, Office, officeWording } from "../Operation.ts";
import { Listeners } from "../plugins/Loader.ts";
import { itemName } from "../Reference.ts";
import { type Site, staffFailurePage, staffFindingsPage, staffPage } from "../Site.ts";

const ofMoney = { money: { columns: { code: true, decimals: true } } } as const;
const money = (amount: Amount.Amount, currency: Currency): Money => ({ amount, currency });

/** The name of whoever did it, if it was someone who signs in. */
const nameOf = ActorKind.match({
  Admin: ({ id }) => Writer.use((writer) => writer.query.admins.findFirst({ where: { id }, columns: { name: true } })),
  User: ({ id }) => Writer.use((writer) => writer.query.users.findFirst({ where: { id }, columns: { name: true } })),
  System: () => Effect.undefined,
  Guest: () => Effect.undefined,
  Gateway: () => Effect.undefined,
  Mail: () => Effect.undefined,
});

const named = <Id extends string, A, E, R>(id: Id | false, find: (id: Id) => Effect.Effect<A | undefined, E, R>) =>
  id === false ? Effect.undefined : find(id);

/** Where the records are looked up: in the transaction in which something happens, or later. */
type Reader = Pick<Writer["Service"], "query">;

/** The records that an event names, as they are now. One that is gone is left out. */
const recordsOf = Effect.fnUntraced(function* (reader: Reader, activity: Activity) {
  const wording = yield* officeWording;
  const { translate } = wording;
  const order = yield* named("orderId" in activity && activity.orderId, (id: OrderId) =>
    reader.query.orders.findFirst({
      where: { id },
      columns: { id: true, number: true, status: true, total: true },
      with: {
        customer: { columns: {}, with: ofMoney },
        services: { columns: {}, with: { product: { columns: { id: true, name: true } } }, orderBy: { id: "asc" } },
        upgrade: { columns: {}, with: { product: { columns: { id: true, name: true } } } },
      },
    }),
  );
  const invoice = yield* named("invoiceId" in activity && activity.invoiceId, (id: InvoiceId) =>
    reader.query.invoices.findFirst({
      where: { id },
      columns: {
        id: true,
        number: true,
        status: true,
        dueOn: true,
        total: true,
        payable: true,
        paid: true,
        credit: true,
      },
      with: { customer: { columns: {}, with: ofMoney } },
    }),
  );
  const quote = yield* named("quoteId" in activity && activity.quoteId, (id: QuoteId) =>
    reader.query.quotes.findFirst({
      where: { id },
      columns: { id: true, number: true, subject: true, stage: true },
    }),
  );
  const service = yield* named("serviceId" in activity && activity.serviceId, (id: ServiceId) =>
    reader.query.services.findFirst({
      where: { id },
      columns: { id: true, parentId: true, custom: true, domain: true, status: true, nextDue: true },
      with: { product: { columns: { id: true, name: true } } },
    }),
  );
  const domain = yield* named("domainId" in activity && activity.domainId, (id: DomainId) =>
    reader.query.domains.findFirst({
      where: { id },
      columns: { id: true, name: true, status: true, expiresOn: true },
    }),
  );
  const ticket = yield* named("ticketId" in activity && activity.ticketId, (id: TicketId) =>
    reader.query.tickets.findFirst({
      where: { id },
      columns: { id: true, number: true, subject: true, priority: true },
      with: {
        state: { columns: { id: true, name: true, meaning: true } },
        department: { columns: { id: true, name: true } },
        assignee: { columns: { name: true } },
      },
    }),
  );

  const productOf = <Product extends { readonly name: Parameters<typeof translate>[0] }>({
    name,
    ...product
  }: Product) => ({
    ...product,
    name: translate(name),
  });
  return {
    ...(order && {
      order: {
        id: order.id,
        number: order.number,
        status: order.status,
        total: money(order.total, order.customer.money),
        // Of what staff wrote down by hand, an order has no product.
        products: Array.map(
          Array.filter(
            Array.map([...order.services, ...Array.fromNullishOr(order.upgrade)], Struct.get("product")),
            Predicate.isNotNull,
          ),
          productOf,
        ),
      },
    }),
    ...(invoice && {
      invoice: {
        id: invoice.id,
        number: invoice.number,
        status: invoice.status,
        dueOn: invoice.dueOn,
        total: money(invoice.total, invoice.customer.money),
        balance: money(balanceOf(invoice), invoice.customer.money),
      },
    }),
    ...(quote && { quote }),
    ...(service && {
      service: {
        ...Struct.omit(service, ["custom"]),
        name: translate(itemName(service)),
        product: service.product && productOf(service.product),
      },
    }),
    ...(domain && { domain }),
    ...(ticket && {
      ticket: {
        id: ticket.id,
        number: ticket.number,
        subject: ticket.subject,
        status: ticket.state.id,
        statusName: statusName(wording, ticket.state),
        meaning: ticket.state.meaning,
        priority: ticket.priority,
        department: { id: ticket.department.id, name: translate(ticket.department.name) },
        assignee: ticket.assignee?.name ?? null,
      },
    }),
  };
});

/** The page that says more. Work that has failed has one of its own, whatever record it was to be done for. */
const pageFor = Effect.fnUntraced(function* (activity: Activity, about: Parameters<typeof staffPage>[0]) {
  if (activity._tag === "JobFailed") return (yield* staffFailurePage(activity.failureId)).href;
  if (activity._tag === "DomainsDiffer") return (yield* staffFindingsPage).href;
  return yield* staffPage(about);
});

/** What happened, with everything that a hook can be told of it. */
const eventOf = Effect.fnUntraced(function* (
  reader: Reader,
  { activity, customerId, ...said }: Pick<Event, "activity" | "at" | "by" | "id"> & Pick<News, "customerId">,
) {
  const customer = Predicate.isNull(customerId)
    ? undefined
    : yield* reader.query.customers.findFirst({
        where: { id: customerId },
        columns: { id: true, name: true, company: true, email: true, language: true, address: true, marketing: true },
        with: { group: { columns: { id: true, name: true } } },
      });
  const about = {
    ...(yield* recordsOf(reader, activity)),
    customer:
      customer === undefined
        ? null
        : {
            id: customer.id,
            name: customer.name,
            company: customer.company,
            group: customer.group,
            // An erased account has nothing left by which it could be reached.
            ...(customer.email === null
              ? {}
              : {
                  contact: {
                    email: customer.email,
                    language: customer.language,
                    country: customer.address?.country ?? null,
                    marketing: customer.marketing,
                  },
                }),
          },
  };
  return {
    version: 1,
    ...said,
    activity,
    ...about,
    link: yield* pageFor(activity, about),
  } satisfies Event;
});

/** An event for those who are not told how to reach the customer. */
const withoutContact = ({ customer, ...event }: Event): Event => {
  if (customer === null) return { ...event, customer };
  const { contact: _, ...rest } = customer;
  return { ...event, customer: rest };
};

/** What a hook would tell of the last time that something has happened within some days, if it has. */
export const last = Effect.fnUntraced(function* (
  name: EventName,
  /** What of the log the reader is told. */
  told: (activity: AnyColumn) => SQL | undefined,
) {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const found = yield* read.query.activities.findFirst({
    where: {
      createdAt: { gte: DateTime.subtract(now, { days: countedDays }) },
      RAW: (table) => given(and(sql`${table.activity} ->> '_tag' = ${name}`, told(table.activity))),
    },
    columns: { id: true, activity: true, actor: true, createdAt: true, customerId: true },
    with: { admin: { columns: { name: true } }, user: { columns: { name: true } } },
    orderBy: { id: "desc" },
  });
  if (found === undefined) return null;
  const { activity, actor: kind, admin, createdAt: at, customerId, id, user } = found;
  const by = { kind, name: (admin ?? user)?.name ?? null };
  return withoutContact(yield* eventOf(read, { id, at, by, activity, customerId }));
});

/** What something is worth in the currency of the operator. */
const worthOf = Effect.fnUntraced(function* (event: Event) {
  const amount = amountOf(event);
  if (amount === undefined) return null;
  const writer = yield* Writer;
  const own = yield* Currencies.standard;
  const currency = yield* known(writer.query.currencies.findFirst({ where: { code: amount.currency.code } }));
  return convert(amount.amount, currency, own);
});

export const layer = Layer.effect(
  Herald,
  Effect.gen(function* () {
    const services = yield* Effect.context<Database | Jobs | Site>();
    const listeners = yield* Listeners;
    const toPlugins = ({ activity, customerId, id }: News) =>
      Effect.forEach(
        Array.filter([...listeners], ([, { hears }]) => Array.some(hears, (name) => name === activity._tag)),
        ([plugin]) => hear(plugin, id, customerId),
        { discard: true },
      );
    const toHooks = Effect.fnUntraced(function* (news: News) {
      if (!Array.isReadonlyArrayNonEmpty(news.hooks)) return;
      const writer = yield* Writer;
      const hooks = yield* writer.query.hooks.findMany({
        where: { id: { in: [...news.hooks] } },
        columns: { id: true, conditions: true, withContact: true },
        orderBy: { id: "asc" },
      });
      const { activity, actor, customerId } = news;
      const { createdAt: at } = yield* known(
        writer.query.activities.findFirst({ where: { id: news.id }, columns: { createdAt: true } }),
      );
      const by = { kind: columns(actor).actor, name: (yield* nameOf(actor))?.name ?? null };
      const event = yield* eventOf(writer, { id: news.id, at, by, activity, customerId });
      const worth = yield* worthOf(event);
      const fitting = Array.filter(
        hooks,
        ({ conditions }) => news.activity._tag === "HookTested" || fits(conditions, event, worth),
      );
      if (!Array.isReadonlyArrayNonEmpty(fitting)) return;
      const made = yield* writer
        .insert(tables.hookDeliveries)
        .values(
          Array.map(fitting, ({ id, withContact }) => ({
            hookId: id,
            event: withContact ? event : withoutContact(event),
          })),
        )
        .returning({ id: tables.hookDeliveries.id });
      yield* Effect.forEach(made, ({ id }) => tell(id), { discard: true });
    });
    return Herald.of({
      tell: Effect.fn("Herald.tell")((news: News) =>
        Effect.andThen(toHooks(news), toPlugins(news)).pipe(Effect.provideContext(services)),
      ),
    });
  }),
);
