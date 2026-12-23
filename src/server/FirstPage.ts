/** What the first page of the staff shows besides the numbers: how it is arranged, where they were named, a picture of the business, and who is here. */
import { and, desc, eq, gt, isNotNull, isNull, max, sql } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Number, Option, pipe, Struct } from "effect";

import * as Amount from "#domain/Amount";
import {
  type Arrangement,
  type ArrangementView,
  completed,
  type OnlineCustomers,
  type Step,
  stepsShown,
  type Trend,
  visibleWith,
} from "#domain/Arrangement";
import * as CalendarDate from "#domain/CalendarDate";
import type { MentionId } from "#domain/Ids";
import { beginningOf } from "#domain/Markdown";
import type { MentionView } from "#domain/Mentions";
import { convert } from "#domain/Money";
import { grants } from "#domain/Permission";

import * as Currencies from "./Currencies.ts";
import { beyond } from "./database/Changes.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { within } from "./database/Search.ts";
import { asked, first, Office } from "./Operation.ts";
import * as Projects from "./Projects.ts";
import { ofName } from "./Reference.ts";
import { self } from "./Staff.ts";
import * as Support from "./Support.ts";

const { admins, currencies, customerGroups, customers, mentions: named, orders, sessions, transactions } = tables;

/** As they have arranged it, or else as their role has it. */
export const arrangement = Effect.gen(function* () {
  const { read } = yield* Database;
  const { id, permissions } = yield* self;
  const { overview, role } = yield* asked(
    read.query.admins.findFirst({
      where: { id },
      columns: { overview: true },
      with: { role: { columns: { overview: true } } },
    }),
  );
  const parts = visibleWith(permissions, completed(overview, role.overview));
  return { parts, isOwn: overview.length > 0 } satisfies ArrangementView;
}).pipe(Effect.withSpan("FirstPage.arrangement"));

/** How somebody likes their own page is nobody else's business, so the log does not say it. Without any parts it is as their role has it. */
export const arrange = Effect.fn("FirstPage.arrange")(function* (overview: Arrangement) {
  const writer = yield* Writer;
  const { id } = yield* self;
  yield* writer.update(admins).set({ overview }).where(eq(admins.id, id));
});

/** Whoever does not deal with so many has no use for more of them. */
const mostMentions = 20;

/** As much of what was written as fits into a few lines. */
const glimpse = (text: string) => beginningOf(text, 200);

const byWhom = { admin: { columns: { name: true } } } as const;

/** Where the one who asks was named and has not dealt with it, the latest first, as far as they may still see what it is about. */
export const mentions = Effect.gen(function* () {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const who = yield* self;
  const colleague = yield* Support.colleague;
  const found = yield* read.query.mentions.findMany({
    where: {
      adminId: who.id,
      done: false,
      OR: [
        // Each says which kind it is about, as nothing is said of the tickets and projects of somebody who sees all of them.
        ...(grants(who.permissions, "support")
          ? [{ replyId: { isNotNull: true }, reply: { ticket: Support.seenBy(colleague) } } as const]
          : []),
        ...(settings.projects && grants(who.permissions, "projects")
          ? [{ messageId: { isNotNull: true }, message: { project: Projects.seenBy(who) } } as const]
          : []),
        ...(grants(who.permissions, "customers") ? [{ noteId: { isNotNull: true } } as const] : []),
        // Without any of these they see none, and without any condition they would see all.
        { RAW: () => sql`false` },
      ],
    },
    columns: { id: true },
    with: {
      reply: {
        columns: { message: true, createdAt: true },
        with: { ...byWhom, ticket: { columns: { id: true, number: true, subject: true } } },
      },
      message: {
        columns: { message: true, createdAt: true },
        with: { ...byWhom, project: { columns: { id: true, title: true } } },
      },
      note: { columns: { text: true, createdAt: true }, with: { ...byWhom, customer: ofName } },
    },
    orderBy: { id: "desc" },
    limit: mostMentions,
  });
  return Array.flatMap(found, ({ id, message, note, reply }): ReadonlyArray<MentionView> => {
    if (reply !== null) {
      const { admin, createdAt, message: text, ticket } = reply;
      return [
        { id, place: { _tag: "Ticket", ...ticket }, author: admin?.name ?? null, text: glimpse(text), createdAt },
      ];
    }
    if (message !== null) {
      const { admin, createdAt, message: text, project } = message;
      return [
        { id, place: { _tag: "Project", ...project }, author: admin?.name ?? null, text: glimpse(text), createdAt },
      ];
    }
    if (note === null) return [];
    const { admin, createdAt, customer, text } = note;
    return [{ id, place: { _tag: "Customer", customer }, author: admin?.name ?? null, text: glimpse(text), createdAt }];
  });
}).pipe(Effect.withSpan("FirstPage.mentions"));

/** Says whether they have dealt with it. That is nobody else's business either. */
export const handle = Effect.fn("FirstPage.handle")(function* (id: MentionId, done: boolean) {
  const writer = yield* Writer;
  const { id: adminId } = yield* self;
  yield* asked(
    first(
      writer
        .update(named)
        .set({ done })
        .where(and(eq(named.id, id), eq(named.adminId, adminId)))
        .returning({ id: named.id }),
    ),
  );
});

/** The first days of the steps that are shown. The last one has begun and is not over. */
const beginnings = (step: Step, today: CalendarDate.CalendarDate): Array.NonEmptyArray<CalendarDate.CalendarDate> =>
  Array.makeBy(stepsShown[step], (index) => {
    const ago = index + 1 - stepsShown[step];
    return step === "day"
      ? CalendarDate.addDays(today, ago)
      : step === "month"
        ? CalendarDate.addMonths(today, ago, 1)
        : CalendarDate.startOfYear(CalendarDate.addYears(today, ago));
  });

export const trend = Effect.fn("FirstPage.trend")(function* (step: Step) {
  const { read } = yield* Database;
  const { settings, today } = yield* Office;
  const own = yield* Currencies.standard;
  const steps = beginnings(step, today);
  const zone = DateTime.zoneToString(settings.timeZone);
  const period = { from: Array.headNonEmpty(steps), until: today, zone };
  const beginning = (moment: typeof orders.createdAt | typeof transactions.createdAt) =>
    sql<CalendarDate.CalendarDate>`date_trunc(${sql.raw(`'${step}'`)}, ${moment} at time zone ${zone})::date::text`;
  const { ordered, paid } = yield* Effect.all(
    {
      ordered: read
        .select({ from: beginning(orders.createdAt).as("from"), count: sql`count(*)`.mapWith(globalThis.Number) })
        .from(orders)
        .where(within(orders.createdAt, period))
        .groupBy(sql`1`),
      paid: read
        .select({
          from: beginning(transactions.createdAt).as("from"),
          currency: { code: currencies.code, decimals: currencies.decimals, rate: currencies.rate },
          amount: sql`sum(${transactions.amount})`.mapWith(transactions.amount),
        })
        .from(transactions)
        .innerJoin(customers, eq(customers.id, transactions.customerId))
        .innerJoin(currencies, eq(currencies.code, customers.currency))
        .where(and(eq(transactions.isPast, false), within(transactions.createdAt, period)))
        .groupBy(sql`1`, currencies.code),
    },
    { concurrency: 2 },
  );
  return {
    step,
    points: Array.map(steps, (from) => ({
      from,
      orders: pipe(
        ordered,
        Array.filter((one) => one.from === from),
        Array.map(Struct.get("count")),
        Number.sumAll,
      ),
      income: {
        amount: pipe(
          paid,
          Array.filter((one) => one.from === from),
          Array.map(({ amount, currency }) => convert(amount, currency, own)),
          Amount.sumAll,
        ),
        currency: Struct.pick(own, ["code", "decimals"]),
      },
    })),
    isConverted: Array.some(paid, ({ currency }) => currency.code !== own.code),
  } satisfies Trend;
});

/** Whoever asked for something in this time is taken to be still there. */
const present = Effect.map(DateTime.now, DateTime.subtractDuration(Duration.minutes(15)));

/** How many of those who are here are told by name. */
const mostOnline = 8;

/** Staff who act for a customer are not that customer. */
export const onlineCustomers = Effect.gen(function* () {
  // Sessions do not tell that they are used, so this is asked each time.
  yield* beyond;
  const { read } = yield* Database;
  const here = read.$with("here").as(
    read
      .select({ id: sessions.customerId, seenAt: max(sessions.seenAt).as("seen_at") })
      .from(sessions)
      .where(and(isNotNull(sessions.customerId), isNull(sessions.adminId), gt(sessions.seenAt, yield* present)))
      .groupBy(sessions.customerId),
  );
  const found = yield* read
    .with(here)
    .select({
      customer: { id: customers.id, name: customers.name },
      group: { name: customerGroups.name, hue: customerGroups.hue },
      seenAt: sql`${here.seenAt}`.mapWith(sessions.seenAt),
      count: sql`count(*) over ()`.mapWith(globalThis.Number),
    })
    .from(here)
    .innerJoin(customers, eq(customers.id, here.id))
    .leftJoin(customerGroups, eq(customerGroups.id, customers.groupId))
    .orderBy(desc(here.seenAt))
    .limit(mostOnline);
  return {
    count: Option.match(Array.head(found), { onNone: () => 0, onSome: Struct.get("count") }),
    latest: Array.map(found, ({ customer, group, seenAt }) => ({ customer: { ...customer, group }, seenAt })),
  } satisfies OnlineCustomers;
}).pipe(Effect.withSpan("FirstPage.onlineCustomers"));

/** The staff who are here, as everybody in an office sees who else is. */
export const onlineStaff = Effect.gen(function* () {
  yield* beyond;
  const { read } = yield* Database;
  const seenAt = sql`max(${sessions.seenAt})`.mapWith(sessions.seenAt);
  return yield* read
    .select({ id: admins.id, name: admins.name, seenAt })
    .from(sessions)
    .innerJoin(admins, eq(admins.id, sessions.adminId))
    .where(gt(sessions.seenAt, yield* present))
    .groupBy(admins.id)
    .orderBy(admins.name);
}).pipe(Effect.withSpan("FirstPage.onlineStaff"));
