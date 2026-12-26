/**
 * What waits for the staff, of every kind, in one list: tickets, orders,
 * services to set up, invoices that are late, and whatever else somebody has
 * to look at. What waits is read from the records themselves, so nothing has
 * to be put into the list or taken from it.
 */
import { and, eq, isNotNull, isNull, lt, not, or, type SQL, sql, type SQLWrapper } from "drizzle-orm";
import { Array, DateTime, Effect, HashMap, Option, Predicate, Schema, Stream, Struct } from "effect";

import { addDays, CalendarDate } from "#domain/CalendarDate";
import { reach } from "#domain/DueBy";
import { NotFound } from "#domain/Errors";
import { ActivityId, type AdminId, TicketId, TodoId } from "#domain/Ids";
import { Matter, RecordId, Related } from "#domain/Matter";
import { size } from "#domain/Page";
import { grants } from "#domain/Permission";
import { Hit } from "#domain/Search";
import { Colleague } from "#domain/Support";
import { QueueKind, type QueueLook } from "#domain/Vocabulary";
import {
  type Assigning,
  type DoneFilter,
  Due,
  needsOfWaiting,
  type Planning,
  QueueCounts,
  type QueueCountsFilter,
  type QueueEntry,
  type QueueFilter,
  QueueOrder,
  Waiting,
} from "#domain/Workbench";

import * as Colleagues from "./Colleagues.ts";
import * as Currencies from "./Currencies.ts";
import { Database, Writer } from "./database/Database.ts";
import { holderOf } from "./database/Holders.ts";
import { ordered } from "./database/Ordered.ts";
import * as tables from "./database/schema/index.ts";
import { folded, matching, searchable } from "./database/Search.ts";
import * as Filing from "./Filing.ts";
import * as Logs from "./Logs.ts";
import { asked, audit, Office, officeWording, operation } from "./Operation.ts";
import * as ReplyTimes from "./ReplyTimes.ts";
import * as Search from "./Search.ts";
import * as Several from "./Several.ts";
import * as Sight from "./Sight.ts";
import { self } from "./Staff.ts";
import * as Support from "./Support.ts";
import * as Todos from "./Todos.ts";

const {
  admins,
  assignments,
  cancelRequests,
  currencies,
  customers,
  disputes,
  domainFindings,
  domains,
  failures,
  invoices,
  orders,
  payoutRequests,
  products,
  quoteMessages,
  quotes,
  services,
  tickets,
  ticketStatuses,
  todos,
  transactions,
} = tables;

const nothing = sql`null`;

/** Where one kind of what waits is, and what the list says of it. */
interface Source {
  readonly id: SQLWrapper;
  /** The tables that it is read from. */
  readonly from: SQL;
  /** Which of their rows wait. */
  readonly where: SQL | undefined;
  /** What it is about. */
  readonly about: SQL;
  readonly customerId: SQLWrapper;
  /** What it is found by, besides by its customer. */
  readonly text: SQL;
  readonly since: SQLWrapper;
  /** Who looks after it, where that is not among the assignments. */
  readonly assigneeId?: SQLWrapper;
  /** The day until which it has to be done, or the moment, unless staff want to have it done on another day. */
  readonly day?: SQLWrapper;
  readonly at?: SQLWrapper;
  /** What is owed, in the currency of the operator. */
  readonly worth?: SQL;
  /** What has to be known of it besides, as names and values. */
  readonly said?: SQL;
}

const related = (kind: Related["_tag"], id: SQLWrapper) => sql`jsonb_build_object('_tag', ${kind}::text, 'id', ${id})`;

const owed = sql`(${invoices.payable} - ${invoices.paid} - ${invoices.credit})`;

/** Which tickets and to-dos someone sees. Whoever may see the other kinds sees all of them. */
interface Sight {
  readonly ticket: SQL | undefined;
  readonly todo: SQL | undefined;
}

/** Where each kind of what waits is. */
const sources = Effect.fnUntraced(function* (seen: Sight) {
  const { settings, today } = yield* Office;
  return {
    Ticket: {
      id: tickets.id,
      from: sql`${tickets} join ${ticketStatuses} on ${ticketStatuses.id} = ${tickets.status}`,
      where: and(eq(ticketStatuses.meaning, "waiting"), seen.ticket),
      about: related("Ticket", tickets.id),
      customerId: tickets.customerId,
      text: searchable.ticket(tickets),
      since: settings.keepPlaceInQueue ? tickets.queuedAt : tickets.lastReplyAt,
      at: ReplyTimes.dueOf(tickets),
      assigneeId: tickets.assigneeId,
    },
    Order: {
      id: orders.id,
      from: sql`${orders} left join ${invoices} on ${invoices.id} = ${orders.invoiceId}`,
      where: eq(orders.status, "pending"),
      about: related("Order", orders.id),
      customerId: orders.customerId,
      text: searchable.order(orders),
      since: orders.createdAt,
      said: sql`'invoice', case when ${invoices.id} is not null then jsonb_build_object(
        'id', ${invoices.id}, 'number', ${invoices.number}, 'status', ${invoices.status}) end`,
    },
    Service: {
      id: services.id,
      from: sql`${services}
        left join ${orders} on ${orders.id} = ${services.orderId}
        left join ${invoices} on ${invoices.id} = ${orders.invoiceId}
        left join ${products} on ${products.id} = ${services.productId}`,
      where: and(
        eq(services.status, "pending"),
        // Of what waits for a look at its order, or for its payment, nobody has to set anything up.
        sql`${orders.status} is distinct from 'pending'`,
        sql`not coalesce(coalesce(${services.setup}, ${products.setup}) = 'payment' and ${invoices.status} <> 'paid', false)`,
        // What went wrong is in the list by itself.
        sql`not exists (select from ${failures} where ${failures.names} ? ${services.id}::text)`,
      ),
      about: related("Service", services.id),
      customerId: services.customerId,
      text: searchable.service(services),
      since: services.createdAt,
    },
    Cancellation: {
      id: cancelRequests.id,
      from: sql`${cancelRequests} join ${services} on ${services.id} = ${cancelRequests.serviceId}`,
      where: eq(cancelRequests.done, false),
      about: related("Service", services.id),
      customerId: services.customerId,
      text: searchable.service(services),
      since: cancelRequests.createdAt,
      day: cancelRequests.endsOn,
      said: sql`'cause', ${cancelRequests.cause}, 'reason', ${cancelRequests.reason}`,
    },
    Invoice: {
      id: invoices.id,
      from: sql`${invoices}`,
      where: and(eq(invoices.status, "unpaid"), lt(invoices.dueOn, today)),
      about: related("Invoice", invoices.id),
      customerId: invoices.customerId,
      text: searchable.invoice(invoices),
      since: invoices.createdAt,
      day: invoices.dueOn,
      worth: sql`(select ${owed} / 10 ^ ${currencies.decimals} / ${currencies.rate}
        from ${currencies} where ${currencies.code} = ${customers.currency})`,
    },
    Domain: {
      id: domainFindings.id,
      from: sql`${domainFindings} join ${domains} on ${domains.id} = ${domainFindings.domainId}`,
      where: eq(domainFindings.isTaken, false),
      about: related("Domain", domains.id),
      customerId: domains.customerId,
      text: searchable.domain(domains),
      since: domainFindings.foundAt,
    },
    Dispute: {
      id: disputes.id,
      from: sql`${disputes} join ${transactions} on ${transactions.id} = ${disputes.transactionId}`,
      where: eq(disputes.state, "answer"),
      about: related("Payment", transactions.id),
      customerId: disputes.customerId,
      text: searchable.transaction(transactions),
      since: disputes.createdAt,
      at: disputes.dueBy,
      said: sql`'reason', ${disputes.reason}`,
    },
    Payout: {
      id: payoutRequests.id,
      from: sql`${payoutRequests}`,
      where: isNull(payoutRequests.outcome),
      about: related("Customer", payoutRequests.customerId),
      customerId: payoutRequests.customerId,
      text: folded(sql`${payoutRequests.account} ->> 'holder'`),
      since: payoutRequests.createdAt,
      said: sql`'source', ${payoutRequests.source}, 'amount', jsonb_build_object('amount', ${payoutRequests.amount},
        'currency', (select jsonb_build_object('code', ${currencies.code}, 'decimals', ${currencies.decimals})
          from ${currencies} where ${currencies.code} = ${customers.currency}))`,
    },
    Quote: {
      id: quotes.id,
      from: sql`${quotes}`,
      where: isNotNull(quotes.askedAt),
      about: related("Quote", quotes.id),
      customerId: quotes.customerId,
      text: searchable.quote(quotes),
      since: quotes.askedAt,
      said: sql`'wish', (select ${quoteMessages.wish} -> '_tag' from ${quoteMessages}
        where ${quoteMessages.quoteId} = ${quotes.id} order by ${quoteMessages.id} desc limit 1)`,
    },
    Permission: {
      id: admins.id,
      from: sql`${admins}`,
      where: isNotNull(admins.request),
      about: nothing,
      customerId: nothing,
      text: folded(admins.name),
      since: sql`(${admins.request} ->> 'askedAt')::timestamptz`,
      said: sql`'asker', jsonb_build_object('id', ${admins.id}, 'name', ${admins.name}),
        'needs', ${admins.request} -> 'needs'`,
    },
    Todo: {
      id: todos.id,
      from: sql`${todos}`,
      where: and(isNull(todos.doneAt), seen.todo),
      about: sql`${todos.about}`,
      customerId: holderOf(sql`(${todos.about} ->> 'id')::uuid`),
      text: searchable.todo(todos),
      since: todos.createdAt,
      assigneeId: todos.assigneeId,
      day: todos.dueOn,
      said: sql`'title', ${todos.title}`,
    },
    Failure: {
      id: failures.id,
      from: sql`${failures}`,
      where: undefined,
      about: sql`${failures.matter}`,
      customerId: holderOf(sql`(${failures.matter} ->> 'id')::uuid`),
      text: folded(failures.subject),
      since: failures.createdAt,
      said: sql`'task', ${failures.task}, 'subject', ${failures.subject}, 'trouble', ${failures.trouble}`,
    },
  } satisfies Record<QueueKind, Source>;
});

type Self = Effect.Success<typeof self>;

/** Whether someone may see a kind of what waits. */
const maySee = ({ permissions }: Self, kind: QueueKind) =>
  needsOfWaiting[kind] === "any" || grants(permissions, needsOfWaiting[kind]);

/** The kinds that wait for someone. */
const kindsFor = (who: Self, only?: QueueKind) =>
  Array.filter(
    only === undefined ? QueueKind.literals : [only],
    (kind) => maySee(who, kind) && !Array.contains(who.leavesOut, kind),
  );

type QueueSelection = Omit<QueueFilter, "before" | "order">;

interface Wanted extends QueueCountsFilter {
  readonly kinds: ReadonlyArray<QueueKind>;
  /** Only what has this ID. */
  readonly id?: string;
}

/** All that waits of some kinds, as a table with the name `waiting`. */
const waiting = Effect.fnUntraced(function* ({ assignee, due, groupId, id: only, kinds, search }: Wanted) {
  const { now, settings, today } = yield* Office;
  const { id: me } = yield* self;
  const all: Readonly<Record<QueueKind, Source>> = yield* sources({
    ticket: yield* Support.isSeen,
    todo: (yield* Todos.seeing)(todos),
  });
  const zone = DateTime.zoneToString(settings.timeZone);
  const endOf = (day: SQLWrapper) => sql`((${day} + 1)::timestamp at time zone ${zone})`;
  const rows = Array.map(kinds, (kind) => {
    const source = all[kind];
    const { assigneeId = assignments.assigneeId, at = nothing, day = nothing, id, said, worth = nothing } = source;
    const isMine = sql`${assigneeId} = ${me}`;
    const isNobodys = sql`${assigneeId} is null`;
    // What others want to have by a moment does not wait for the day that staff have set.
    const moment = sql`case when ${assignments.dueOn} is null
      or (${at}::timestamptz at time zone ${zone})::date <= ${assignments.dueOn} then ${at}::timestamptz end`;
    return sql`select ${kind}::text as kind, ${id} as id, ${source.about} as about, ${customers.id} as customer_id,
        ${assigneeId} as assignee_id, ${source.since} as since, ${worth}::numeric as worth, ${moment} as at,
        case when (${moment}) is null then coalesce(${assignments.dueOn}, ${day}::date) end as day,
        jsonb_build_object('_tag', ${kind}::text${said === undefined ? sql`` : sql`, ${said}`}) as what
      from ${source.from}
        left join ${assignments} on ${assignments.id} = ${id}
        left join ${customers} on ${customers.id} = ${source.customerId}
      where ${and(
        source.where ?? sql`true`,
        only === undefined ? undefined : sql`${id} = ${only}`,
        groupId === undefined ? undefined : eq(customers.groupId, groupId),
        assignee === undefined
          ? undefined
          : assignee === "mine"
            ? or(isMine, isNobodys)
            : assignee === "nobody"
              ? isNobodys
              : sql`${assigneeId} = ${assignee}`,
        or(matching(search, source.text), matching(search, searchable.customer(customers))),
      )}`;
  });
  const until =
    due === undefined
      ? undefined
      : due === "late"
        ? sql`${DateTime.formatIso(now)}::timestamptz`
        : endOf(sql`${addDays(today, reach[due])}::date`);
  return sql`waiting as (
    select * from (
      select *, coalesce(at, ${endOf(sql`day`)}) as due from (${sql.join(rows, sql` union all `)}) as each_kind
    ) as dated where ${until === undefined ? sql`true` : sql`due <= ${until}`}
  )`;
});

/** The invoices as one entry for each administrator who looks after some, as there can be more of them than of all else. */
const gathered = Effect.map(
  Currencies.standard,
  ({ code, decimals, rate }) => sql`
    select id, about, assignee_id, at, day, due, since, what from waiting where kind <> 'Invoice'
    union all
    select (array_agg(id order by due, id))[1], null, assignee_id, null, min(day), min(due), min(since),
      jsonb_build_object(
        '_tag', 'Invoices', 'count', count(*), 'customers', count(distinct customer_id),
        'total', jsonb_build_object(
          'amount', round(sum(worth) * ${rate}::numeric * 10 ^ ${decimals}::int),
          'currency', jsonb_build_object('code', ${code}::text, 'decimals', ${decimals}::int)))
    from waiting where kind = 'Invoice' group by assignee_id`,
);

/** What is due comes first, and then the rest by its age. No day until which something is due is that far away. */
const place = sql`coalesce(extract(epoch from due), 1e11 + extract(epoch from since))`;

const fields = {
  id: RecordId,
  what: Schema.toCodecJson(Waiting),
  about: Schema.NullOr(Matter),
  assignee: Schema.NullOr(Colleague),
  at: Schema.NullOr(Schema.DateTimeUtcFromString),
  day: Schema.NullOr(CalendarDate),
  since: Schema.DateTimeUtcFromString,
};
const Row = Schema.Struct({ ...fields, place: Schema.String });
const decodeRow = Schema.decodeUnknownEffect(Schema.Struct({ entry: Row }));

/** An entry of a table such as `waiting`, and what has to be known of it besides. */
const entryOf = (besides: SQL) => sql`jsonb_build_object(
  'id', id, 'what', what, 'about', about, 'at', at, 'day', day, 'since', since,
  'assignee', (select jsonb_build_object('id', ${admins.id}, 'name', ${admins.name})
    from ${admins} where ${admins.id} = assignee_id),
  ${besides}) as entry`;

const isRelated = Schema.is(Related);

/** Something that waits although the record is gone that it is about, or is not for everybody who sees it. */
const isLoose = Waiting.isAnyOf(["Todo", "Failure", "Invoices", "Payout", "Permission"]);

const rowsOf = Effect.fnUntraced(function* (wanted: Wanted, part: Pick<QueueFilter, "before" | "order"> = {}) {
  const { stream } = yield* Database;
  const order = ordered(QueueOrder, part, sql`id`, { due: place });
  const rows = yield* Stream.runCollect(
    stream(sql`with ${yield* waiting(wanted)}
      select ${entryOf(sql`'place', ${order.place}`)}
      from (${wanted.kinds.length > 1 ? yield* gathered : sql`select * from waiting`}) as entries
      where ${order.where ?? sql`true`} order by ${sql.join(order.orderBy, sql`, `)} limit ${size + 1}`),
  );
  return order.partOf(
    yield* Effect.orDie(Effect.forEach(rows, (row) => Effect.map(decodeRow(row), Struct.get("entry")))),
  );
});

/** The records that some entries are about, as far as the one who asks may see them. */
export const recordsOf = (entries: ReadonlyArray<Pick<typeof Row.Type, "about">>) =>
  Search.shownAll(Array.flatMap(entries, ({ about }) => (about !== null && isRelated(about) ? [about] : [])));

/** Some entries with their records. What is about a record that is not there for the one who asks is missing, unless it is told of all the same. */
const withRecords = Effect.fnUntraced(function* (entries: ReadonlyArray<Omit<typeof Row.Type, "place">>) {
  const records = yield* recordsOf(entries);
  return Array.map(entries, ({ about, at, day, ...entry }): Option.Option<QueueEntry> => {
    const record = about === null ? null : Option.getOrNull(HashMap.get(records, about.id));
    if (record === null && !isLoose(entry.what)) return Option.none();
    const due = at === null ? (day === null ? null : Due.cases.Day.make({ day })) : Due.cases.Moment.make({ at });
    return Option.some({ ...entry, record, due });
  });
});

/** What waits for the one who asks: what is due first, and then what waits longest. */
export const list = Effect.fn("Workbench.list")(function* ({ before, kind, order, ...filter }: QueueFilter) {
  const kinds = kindsFor(yield* self, kind);
  if (Array.isReadonlyArrayEmpty(kinds)) return { entries: [], next: null };
  const { entries, next } = yield* rowsOf(
    { ...filter, kinds },
    { ...(before === undefined ? {} : { before }), ...(order === undefined ? {} : { order }) },
  );
  return {
    entries: Array.getSomes(yield* withRecords(entries)),
    next,
  };
});

const Dated = Schema.Struct({ ...fields, on: CalendarDate, count: Schema.Int });
const decodeDated = Schema.decodeUnknownEffect(Schema.Struct({ entry: Dated }));

/** Late invoices are as many as there are customers who forget them, and what ends is ended by the daily work. */
const isPlanned = Predicate.not(Schema.is(QueueKind.pick(["Invoice", "Cancellation"])));

/** What the one who asks has to have done by each of some days, that with the first moment first, and how much of it. */
export const byDay = Effect.fn("Workbench.byDay")(function* ({
  each,
  from,
  to,
}: {
  readonly from: CalendarDate;
  readonly to: CalendarDate;
  /** So many of each day are told at most. */
  readonly each: number;
}) {
  const { stream } = yield* Database;
  const { settings } = yield* Office;
  const kinds = Array.filter(kindsFor(yield* self), isPlanned);
  const zone = DateTime.zoneToString(settings.timeZone);
  const rows = yield* Stream.runCollect(
    stream(sql`with ${yield* waiting({ kinds })}
      select ${entryOf(sql`'on', "on", 'count', count`)}
      from (
        select *, (count(*) over (partition by "on"))::int as count,
          row_number() over (partition by "on" order by due, id) as place
        from (select *, coalesce(day, (at at time zone ${zone})::date) as "on" from waiting) as dated
        where "on" between ${from} and ${to}
      ) as placed
      where place <= ${each} order by "on", place`),
  );
  const found = yield* Effect.orDie(Effect.forEach(rows, (row) => Effect.map(decodeDated(row), Struct.get("entry"))));
  const entries = yield* withRecords(Array.map(found, Struct.omit(["count", "on"])));
  const dated = Array.zip(found, entries);
  if (!Array.isReadonlyArrayNonEmpty(dated)) return [];
  return Array.map(
    Array.groupWith(dated, ([one], [other]) => one.on === other.on),
    (group) => {
      const [{ count, on }] = Array.headNonEmpty(group);
      return { day: on, count, entries: Array.getSomes(Array.map(group, ([, entry]) => entry)) };
    },
  );
});

/** How much of each kind waits for the one who asks. */
export const counts = Effect.fn("Workbench.counts")(function* (filter: QueueCountsFilter) {
  const { stream } = yield* Database;
  const kinds = kindsFor(yield* self);
  if (Array.isReadonlyArrayEmpty(kinds)) return [];
  const rows = yield* Stream.runCollect(
    stream(sql`with ${yield* waiting({ ...filter, kinds })}
      select kind, count(*)::int as count, (case when kind = 'Invoice'
        then count(distinct assignee_id) + max((assignee_id is null)::int) else count(*) end)::int as entries
      from waiting group by kind`),
  );
  const found = yield* Effect.orDie(Schema.decodeUnknownEffect(QueueCounts)(rows));
  return Array.map(kinds, (kind) =>
    Option.getOrElse(
      Array.findFirst(found, (one) => one.kind === kind),
      () => ({ kind, count: 0, entries: 0 }),
    ),
  );
});

/** What a record is called in the log. */
export const nameOf = Effect.fnUntraced(function* (record: Hit) {
  const { translate } = yield* officeWording;
  return Hit.match(record, {
    Customer: ({ customer }) => customer.name,
    Contact: ({ name }) => name,
    Service: ({ service: { domain, product } }) => domain ?? translate(product),
    Domain: ({ name }) => name,
    Invoice: ({ invoice }) => invoice.number ?? "",
    Order: ({ order }) => order.number,
    Quote: ({ number }) => number,
    Ticket: ({ number }) => number,
    Project: ({ title }) => title,
    Server: ({ name }) => name,
    Payment: ({ reference }) => reference,
    Billable: ({ description }) => description,
    Dispute: ({ reference }) => reference,
    Card: ({ label }) => label,
    Mistake: ({ trace }) => trace,
  });
});

const Match = Schema.Struct({ id: RecordId, about: Schema.NullOr(Matter), title: Schema.NullOr(Schema.String) });
const decodeMatches = Schema.decodeUnknownEffect(Schema.Array(Match));

/** What waits for the one who asks and matches, each by itself, that with the latest ID first. */
export const matches = Effect.fn("Workbench.matches")(function* ({ kind, ...filter }: QueueSelection, most: number) {
  const { stream } = yield* Database;
  const kinds = kindsFor(yield* self, kind);
  if (Array.isReadonlyArrayEmpty(kinds)) return [];
  const rows = yield* Stream.runCollect(
    stream(sql`with ${yield* waiting({ ...filter, kinds })}
      select id, about, coalesce(what ->> 'title', what ->> 'subject', what #>> '{asker,name}') as title from waiting
      order by id desc limit ${most}`),
  );
  return yield* Effect.orDie(decodeMatches(rows));
});

type Entry = Assigning["entries"][number];

/** Something that waits, as the log names it, and who looks after it. It is not there for whoever may not see it, and once it is done. */
const standing = Effect.fnUntraced(function* ({ id, kind }: Entry) {
  // What a colleague leaves out may still be given to another by them.
  if (!maySee(yield* self, kind)) return yield* new NotFound();
  const { entries } = yield* rowsOf({ kinds: [kind], id });
  const row = yield* asked(Effect.succeed(entries[0]));
  const { about, assignee, what } = row;
  const record = Array.head(Array.fromIterable(HashMap.values(yield* recordsOf([row]))));
  const subject = Waiting.guards.Failure(what)
    ? what.subject
    : Waiting.guards.Permission(what)
      ? what.asker.name
      : yield* Option.match(record, { onNone: () => Effect.succeed(""), onSome: nameOf });
  return { assignee, work: { kind, about, subject } };
});

/** Says something about who looks after what, or until when. */
const say = Effect.fnUntraced(function* (
  { id, kind }: Entry,
  said: Partial<Pick<typeof assignments.$inferInsert, "assigneeId" | "dueOn">>,
) {
  const writer = yield* Writer;
  yield* writer
    .insert(assignments)
    .values({ id, kind, ...said })
    .onConflictDoUpdate({ target: assignments.id, set: said });
});

/** Gives something else than a ticket or a to-do to someone, or to nobody. */
const give = Effect.fnUntraced(function* (entry: Entry, assigneeId: AdminId | null) {
  const { assignee, work } = yield* standing(entry);
  if ((assignee?.id ?? null) === assigneeId) return;
  const to = assigneeId === null ? null : yield* Colleagues.requireAble(assigneeId, entry.kind);
  yield* say(entry, { assigneeId });
  yield* audit({ _tag: "WorkAssigned", ...work, from: assignee?.name ?? null, to: to?.name ?? null });
});

/** Gives some of what waits to an administrator, or to nobody. What does not wait any more is not missed. */
export const assign = Effect.fn("Workbench.assign")(({ assigneeId, entries }: Assigning) =>
  Several.each(entries, ({ id, kind }) =>
    kind === "Ticket"
      ? operation(Filing.edit(TicketId.make(id), { assigneeId }))
      : kind === "Todo"
        ? operation(Todos.give(TodoId.make(id), assigneeId))
        : operation(give({ id, kind }, assigneeId)),
  ),
);

/** Gives what waits and somebody had who has left to another, as far as that one may see it, and the rest to nobody. */
export const passOn = Effect.fn("Workbench.passOn")(function* (from: AdminId, to: AdminId | null) {
  const writer = yield* Writer;
  yield* Effect.forEach(
    QueueKind.literals,
    Effect.fnUntraced(function* (kind) {
      yield* writer
        .update(assignments)
        .set({ assigneeId: yield* Colleagues.still(to, kind) })
        .where(and(eq(assignments.assigneeId, from), eq(assignments.kind, kind)));
    }),
    { discard: true },
  );
});

const plan = Effect.fnUntraced(function* (entry: Entry, dueOn: CalendarDate | null) {
  const { work } = yield* standing(entry);
  yield* say(entry, { dueOn });
  yield* audit({ _tag: "WorkScheduled", ...work, dueOn });
});

/** Says until when some of what waits has to be done. */
export const schedule = Effect.fn("Workbench.schedule")(({ dueOn, entries }: Planning) =>
  Several.each(entries, ({ id, kind }) =>
    kind === "Todo" ? operation(Todos.schedule(TodoId.make(id), dueOn)) : operation(plan({ id, kind }, dueOn)),
  ),
);

/** Keeps how the one who asks goes through what waits. */
export const lookAt = Effect.fn("Workbench.lookAt")(function* (queueLook: QueueLook) {
  const writer = yield* Writer;
  const { id } = yield* self;
  yield* writer.update(admins).set({ queueLook }).where(eq(admins.id, id));
});

/** What was said of something that still waits. */
export const standsYet = Effect.gen(function* () {
  const all: Readonly<Record<QueueKind, Source>> = yield* sources({ ticket: undefined, todo: undefined });
  const ids = Array.map(QueueKind.literals, (kind) => {
    const { from, id, where } = all[kind];
    return sql`select ${id} from ${from} where ${where ?? sql`true`}`;
  });
  return sql`${assignments.id} in (${sql.join(ids, sql` union all `)})`;
});

/** What was said of something that does not wait any more. */
export const settled = Effect.map(standsYet, (stands) => not(stands));

/** What the staff did on a day, the latest first, of what the one who asks may see. */
export const done = Effect.fn("Workbench.done")(function* ({ adminId, before, day, search }: DoneFilter) {
  const { today } = yield* Office;
  return yield* Logs.activities(
    {
      actor: "admin",
      from: day ?? today,
      until: day ?? today,
      ...(adminId === undefined ? {} : { adminId }),
      ...(search === undefined ? {} : { search }),
      ...(before === undefined ? {} : { before: ActivityId.make(before) }),
    },
    yield* Sight.ofDeeds,
  );
});
