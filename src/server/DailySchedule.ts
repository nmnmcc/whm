/** What the daily work will do for single records in the days ahead, and how staff put some of it off or leave it out. */
import { eq } from "drizzle-orm";
import { Array, Effect, HashMap, HashSet, Number, Option, Order, pipe, Record, String, Struct } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import {
  isRegardless,
  isSkippable,
  needOf,
  partsOf,
  type PostponableId,
  type Postponement,
  type ScheduleEntry,
  type ScheduleFilter,
  ScheduledTask,
  type SkippableTask,
  usualDays,
} from "#domain/DailySchedule";
import { DailySubject, DailyTask } from "#domain/DailyWork";
import { Refused } from "#domain/Errors";
import { CustomerId, DomainId, InvoiceId, OrderId, ServiceId } from "#domain/Ids";
import { Language } from "#domain/Language";
import type { Related } from "#domain/Matter";
import { pageOf, size } from "#domain/Page";
import type { Permission } from "#domain/Permission";
import { chargeDays, noticeDays, reachedBy } from "#domain/Pursuit";

import * as Ahead from "./Ahead.ts";
import * as Billables from "./Billables.ts";
import * as Billing from "./Billing.ts";
import * as Daily from "./Daily.ts";
import * as DailyHistory from "./DailyHistory.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Domains from "./Domains.ts";
import * as Holds from "./Holds.ts";
import { unpaid } from "./Invoices.ts";
import * as Ledger from "./Ledger.ts";
import * as Metering from "./Metering.ts";
import { Account, accountMoney, asked, auditAccount, ofAccount, Office, operation, withAccount } from "./Operation.ts";
import * as Orders from "./Orders.ts";
import * as Outlook from "./Outlook.ts";
import * as Postponements from "./Postponements.ts";
import { ofInvoice } from "./Reference.ts";
import * as Services from "./Services.ts";
import * as Several from "./Several.ts";
import * as Ways from "./Ways.ts";

const owed = {
  where: unpaid,
  columns: { id: true },
  with: { invoice: { columns: { id: true, dueOn: true } } },
} as const;

/** What of a service can stand on an invoice, beside its add-ons. */
const billed = {
  lines: owed,
  upgrades: { columns: { id: true }, with: { lines: owed } },
  meters: { columns: { id: true }, with: { lines: owed } },
} as const;

interface Line {
  readonly invoice: { readonly id: InvoiceId; readonly dueOn: CalendarDate.CalendarDate };
}
interface Billed {
  readonly lines: ReadonlyArray<Line>;
}

const linesOf = ({
  lines,
  meters,
  upgrades,
}: Billed & { readonly upgrades: ReadonlyArray<Billed>; readonly meters: ReadonlyArray<Billed> }) => [
  ...lines,
  ...Array.flatMap([...upgrades, ...meters], Struct.get("lines")),
];

/** The invoice among some lines that is due first. */
const firstOf = (lines: ReadonlyArray<Line>): Option.Option<InvoiceId> =>
  Option.map(
    Array.head(Array.sortWith(lines, ({ invoice }) => invoice.dueOn, Order.String)),
    ({ invoice }) => invoice.id,
  );

/** The invoice that something is done about: the record itself, or the first that is due for an order, a service or a domain. */
const invoicesOf = Effect.fnUntraced(function* (subjects: ReadonlyArray<DailyHistory.Subject>) {
  const { query } = (yield* Database).read;
  const services = Array.flatMap(subjects, (one) => ("serviceId" in one ? [one.serviceId] : []));
  const domains = Array.flatMap(subjects, (one) => ("domainId" in one ? [one.domainId] : []));
  const orders = Array.flatMap(subjects, (one) => ("orderId" in one ? [one.orderId] : []));
  const found: ReadonlyArray<readonly [string, Option.Option<InvoiceId>]> = [
    ...Array.flatMap(subjects, (one) =>
      "invoiceId" in one ? [[one.invoiceId, Option.some(one.invoiceId)] as const] : [],
    ),
    ...Array.map(
      yield* query.services.findMany({
        where: { id: { in: services } },
        columns: { id: true },
        // A service is suspended as well for an add-on without which it does not run.
        with: { ...billed, addons: { columns: { id: true }, with: billed } },
      }),
      (one) => [one.id, firstOf([...linesOf(one), ...Array.flatMap(one.addons, linesOf)])] as const,
    ),
    ...Array.map(
      yield* query.domains.findMany({ where: { id: { in: domains } }, columns: { id: true }, with: { lines: owed } }),
      ({ id, lines }) => [id, firstOf(lines)] as const,
    ),
    ...Array.map(
      yield* query.orders.findMany({ where: { id: { in: orders } }, columns: { id: true, invoiceId: true } }),
      ({ id, invoiceId }) => [id, Option.fromNullOr(invoiceId)] as const,
    ),
  ];
  const invoices = yield* query.invoices.findMany({
    where: { id: { in: Array.getSomes(Array.map(found, ([, id]) => id)) }, status: "unpaid" },
    columns: { ...ofInvoice.columns, dueOn: true, payable: true, paid: true, credit: true },
    with: { customer: { columns: {}, with: { money: { columns: { code: true, decimals: true } } } } },
  });
  const known = HashMap.fromIterable(found);
  const byId = HashMap.fromIterable(Array.map(invoices, (invoice) => [invoice.id, invoice] as const));
  return (subject: DailyHistory.Subject) =>
    Option.flatMap(Option.flatten(HashMap.get(known, DailyHistory.idOf(subject))), (id) => HashMap.get(byId, id));
});

type Owed = Option.Option.Value<ReturnType<Effect.Success<ReturnType<typeof invoicesOf>>>>;

/** What is to be paid for that, if there is an invoice. */
const moneyOf = Option.match({
  onNone: () => ({ invoice: null, amount: null, dueOn: null }),
  onSome: ({ customer, dueOn, id, number, status, ...held }: Owed) => ({
    invoice: { id, number, status },
    amount: { amount: Ledger.balanceOf(held), currency: customer.money },
    dueOn,
  }),
});

/** What a customer gets the next invoices for, and what they come to, as far as that is known before. */
const nextInvoices = Effect.fnUntraced(function* (day: CalendarDate.CalendarDate) {
  const { dueOn, renews, total } = yield* Outlook.issuedBy(day);
  const isMore = (yield* Billables.isNext(day)) || (yield* Metering.isNext);
  return { renews, dueOn, invoice: null, amount: isMore ? null : yield* accountMoney(total) };
});

/** What is looked for in the name of a record, beside its customer. */
const nameOf = (subject: DailySubject): string =>
  DailySubject.match(subject, {
    Customer: () => "",
    Invoice: ({ invoice }) => invoice.number ?? "",
    Order: ({ order }) => order.number,
    Service: ({ service }) =>
      Array.join([...Array.map(Language.literals, (one) => service.product[one] ?? ""), service.domain ?? ""], " "),
    Domain: Struct.get("name"),
  });

/** Whether each of some words is in the name of a record or in that of its customer. */
const says =
  (search: string) =>
  (subject: DailySubject): boolean => {
    const text = String.toLowerCase(`${subject.customer.name} ${nameOf(subject)}`);
    return Array.every(String.split(/\s+/u)(String.toLowerCase(String.trim(search))), (word) =>
      String.includes(word)(text),
    );
  };

type Named = Daily.Foreseen & { readonly id: ScheduleEntry["id"]; readonly named: DailySubject };

/** What is done first comes first. */
const inTurn: Order.Order<Named> = Order.combineAll([
  Order.mapInput(Order.String, ({ day }) => day),
  Order.mapInput(Order.Number, ({ task }) => DailyTask.literals.indexOf(task)),
  Order.mapInput(Order.String, ({ named }) => named.customer.name),
  Order.mapInput(Order.String, ({ id }) => id),
]);

/**
 * Tells what is not only done if a charge fails: nobody knows better than that an invoice is paid the first time that it
 * is charged. For those who have left nothing to charge that day is only one on which they are told so.
 */
const unlessPaid = Effect.fnUntraced(function* (
  foreseen: ReadonlyArray<Daily.Foreseen>,
  invoiceOf: Effect.Success<ReturnType<typeof invoicesOf>>,
) {
  const inUse = yield* Ways.inUse;
  const charges = Array.flatMap(foreseen, ({ day, subject, task }) =>
    task === "charge" && "invoiceId" in subject ? [[subject.invoiceId, day] as const] : [],
  );
  const dayOf = HashMap.fromIterable(charges);
  const found = yield* Ahead.find({ id: { in: Array.map(charges, ([id]) => id) } });
  const charged = Array.filter(found, (invoice) =>
    Option.exists(HashMap.get(dayOf, invoice.id), (day) => Ahead.isCharged(invoice, inUse, day)),
  );
  const all = HashSet.fromIterable(Array.map(charged, Struct.get("id")));
  const first = HashSet.fromIterable(
    Array.map(
      Array.filter(charged, ({ chargesTried }) => chargesTried === 0),
      Struct.get("id"),
    ),
  );
  return ({ day, subject, task }: Daily.Foreseen): boolean => {
    if (isRegardless(task)) return true;
    const invoice = Option.map(invoiceOf(subject), Struct.get("id"));
    if (task === "charge") return Option.exists(invoice, (id) => HashSet.has(all, id));
    const paid = Option.flatMap(
      Option.filter(invoice, (id) => HashSet.has(first, id)),
      (id) => HashMap.get(dayOf, id),
    );
    return !Option.exists(paid, (on) => on <= day);
  };
});

/** What some tasks are expected to do the next times, and the invoice that each is done about. */
const expected = Effect.fnUntraced(function* (tasks: ReadonlyArray<ScheduledTask>, many: number) {
  // Whether an invoice is charged before decides about much of the rest.
  const foreseen = yield* Daily.ahead(Array.dedupe([...tasks, "charge" as const]), many);
  const invoiceOf = yield* invoicesOf(Array.map(foreseen, Struct.get("subject")));
  const isExpected = yield* unlessPaid(foreseen, invoiceOf);
  return { all: Array.filter(foreseen, (one) => Array.contains(tasks, one.task) && isExpected(one)), invoiceOf };
});

/** For how many records each task will do something each of the next times, and for which if it is one. */
export const byDay = Effect.fn("DailySchedule.byDay")(function* (many: number) {
  const { all } = yield* expected(ScheduledTask.literals, many);
  const groups = Record.values(Array.groupBy(all, ({ day, task }): string => `${day} ${task}`));
  const nameOfSubject = yield* DailyHistory.named(
    Array.flatMap(groups, (group) => (group.length === 1 ? [Array.headNonEmpty(group).subject] : [])),
  );
  return Array.map(groups, (group) => {
    const { at, day, subject, task } = Array.headNonEmpty(group);
    return { at, day, task, count: group.length, subject: Option.getOrNull(nameOfSubject(subject)) };
  });
});

/** What the daily work will do for single records the next times, by the rules and the records as they are now. */
export const list = Effect.fn("DailySchedule.list")(function* ({
  before,
  days,
  groupId,
  search = "",
  task,
}: ScheduleFilter) {
  const { read } = yield* Database;
  const { all: foreseen, invoiceOf } = yield* expected(
    task === undefined ? ScheduledTask.literals : [task],
    days ?? usualDays,
  );
  const nameOfSubject = yield* DailyHistory.named(Array.map(foreseen, Struct.get("subject")));
  const members =
    groupId === undefined
      ? null
      : HashSet.fromIterable(
          Array.map(
            yield* read.query.customers.findMany({ where: { groupId }, columns: { id: true } }),
            Struct.get("id"),
          ),
        );
  const isWanted = says(search);
  const wanted = pipe(
    foreseen,
    Array.flatMap((one): ReadonlyArray<Named> =>
      Option.match(nameOfSubject(one.subject), {
        onNone: () => [],
        onSome: (named) => [{ ...one, named, id: `${one.task}~${DailyHistory.idOf(one.subject)}` }],
      }),
    ),
    Array.filter(({ named }) => (members === null || HashSet.has(members, named.customer.id)) && isWanted(named)),
  );
  const all = Array.sort(wanted, inTurn);
  // What was the last one before may have been done or put off since.
  const last = before === undefined ? Option.none() : Array.findFirstIndex(all, ({ id }) => id === before);
  const { entries, isLast } = pageOf(
    pipe(all, Array.drop(Option.match(last, { onNone: () => 0, onSome: (index) => index + 1 })), Array.take(size + 1)),
  );
  return {
    entries: yield* Effect.forEach(
      entries,
      Effect.fnUntraced(function* ({ at, day, id, named, subject, task: of }) {
        const money =
          of === "invoice"
            ? yield* ofAccount(named.customer.id)(nextInvoices(day))
            : { renews: [], ...moneyOf(invoiceOf(subject)) };
        return { id, task: of, day, at, subject: named, ...money } satisfies ScheduleEntry;
      }),
    ),
    isLast,
  };
});

/** An invoice of the account about which there still is something to do. */
const unpaidOf = Effect.fnUntraced(function* (id: InvoiceId) {
  const invoice = yield* Ledger.invoiceOf(id);
  return invoice.status === "unpaid" ? invoice : yield* Ledger.refuse("invoice_not_unpaid");
});

/** How many of some days have had their turn, once the next of them is left out, or all that have come. */
const past = (days: ReadonlyArray<CalendarDate.CalendarDate>, had: number, today: CalendarDate.CalendarDate) =>
  Number.clamp({ minimum: had + 1, maximum: days.length })(reachedBy(days, today));

/** What is set down of an invoice whose next charge, reminder or late fee is left out. */
const skipped: Readonly<
  Record<
    SkippableTask,
    (invoice: Ledger.Invoice, office: Office["Service"]) => Partial<typeof tables.invoices.$inferInsert>
  >
> = {
  charge: ({ chargesTried, dueOn }, { settings, today }) => ({
    chargesTried: past(chargeDays(dueOn, settings), chargesTried, today),
  }),
  remind: ({ dueOn, issuedOn, remindersSent }, { settings, today }) => {
    const days = noticeDays(dueOn, settings);
    // The mail with the invoice stands for the notices of the days before.
    return { remindersSent: past(days, Math.max(remindersSent, reachedBy(days, issuedOn)), today) };
  },
  late_fee: () => ({ lateFeeAdded: true }),
};

/** Puts off what the daily work does for one record, or leaves it out once, and tells the log of its customer. */
const postponeOne = Effect.fnUntraced(function* (
  scheduled: PostponableId,
  { note, until }: Pick<Postponement, "note" | "until">,
) {
  const writer = yield* Writer;
  const office = yield* Office;
  const { record: id, task } = yield* Effect.orDie(partsOf(scheduled));
  if (until !== null && until <= office.today) return yield* new Refused({ rule: "day_not_ahead" });
  const told = (matter: Related, name: string) =>
    auditAccount({ _tag: "TaskPostponed", matters: [matter], task, name, until, note });
  // Only what is done for an invoice comes back by itself, or never has to.
  const later = until === null ? new Refused({ rule: "task_not_skippable" }) : Effect.succeed(until);

  if (task === "invoice" || task === "erase") {
    const customerId = CustomerId.make(id);
    return yield* withAccount(customerId)(
      Effect.gen(function* () {
        const { customer } = yield* Account;
        yield* Postponements.put(task, { customerId }, yield* later);
        yield* told({ _tag: "Customer", id: customerId }, customer.name);
      }),
    );
  }
  if (task === "withdraw") {
    const orderId = OrderId.make(id);
    return yield* Orders.withOwnerOf(orderId)(
      Effect.gen(function* () {
        const { number } = yield* asked(Orders.find(orderId));
        yield* Postponements.put(task, { orderId }, yield* later);
        yield* told({ _tag: "Order", id: orderId }, number);
      }),
    );
  }
  if (task === "notice") {
    const domainId = DomainId.make(id);
    return yield* Domains.withOwnerOf(domainId)(
      Effect.gen(function* () {
        const { name } = yield* Domains.domainOf(domainId);
        yield* Postponements.put(task, { domainId }, yield* later);
        yield* told({ _tag: "Domain", id: domainId }, name);
      }),
    );
  }
  if (task === "suspend" || task === "terminate") {
    const serviceId = ServiceId.make(id);
    return yield* Services.withOwnerOf(serviceId)(
      Effect.gen(function* () {
        const service = yield* Services.serviceOf(serviceId);
        const { overdueExempt, remindsWhileSpared, spareUntil } = service;
        const day = yield* later;
        yield* task === "terminate"
          ? Postponements.put(task, { serviceId }, day)
          : Services.spare(serviceId, {
              overdueExempt,
              spareUntil: CalendarDate.addDays(day, -1),
              // Its customer still hears of the invoice, unless staff have said before that they do not.
              remindsWhileSpared: spareUntil === null || remindsWhileSpared,
            });
        yield* told({ _tag: "Service", id: serviceId }, (yield* Services.reference(service)).service);
      }),
    );
  }
  const invoiceId = InvoiceId.make(id);
  return yield* Billing.withOwnerOf(invoiceId)(
    Effect.gen(function* () {
      const invoice = yield* unpaidOf(invoiceId);
      if (until === null) {
        if (!isSkippable(task)) return yield* later;
        yield* writer
          .update(tables.invoices)
          .set(skipped[task](invoice, office))
          .where(eq(tables.invoices.id, invoiceId));
      } else if (task === "charge") {
        if (invoice.hold !== null && invoice.hold._tag !== "Postponed") return yield* Ledger.refuse("invoice_on_hold");
        yield* Holds.postpone(invoice, until);
      } else {
        yield* Postponements.put(task, { invoiceId }, until);
      }
      return yield* told({ _tag: "Invoice", id: invoiceId }, Ledger.reference(invoice).invoice);
    }),
  );
});

/** The same for some at once. Answers what was refused. */
export const postpone = Effect.fn("DailySchedule.postpone")(function* ({ what, ...how }: Postponement) {
  return yield* Several.each(what, (one) => operation(postponeOne(one, how)));
});

/** What staff need for that. */
export const needsOf = ({ what }: Pick<Postponement, "what">) =>
  Effect.map(Effect.orDie(Effect.forEach(what, partsOf)), (parts): ReadonlyArray<Permission> =>
    Array.dedupe(Array.flatMap(parts, ({ task }) => Array.fromNullishOr(needOf(task)))),
  );
