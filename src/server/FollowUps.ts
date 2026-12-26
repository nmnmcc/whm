/** Mails that go out by themselves some days before or after something. The daily work sends them. */
import { and, between, count, eq, exists, gte, inArray, max, not, type SQL, sql } from "drizzle-orm";
import { Array, DateTime, Effect, HashSet } from "effect";

import { addDays } from "#domain/CalendarDate";
import type { ServiceConditions } from "#domain/Conditions";
import { type FollowUpEntry, type FollowUpInput, type FollowUpView, Moment, topics } from "#domain/FollowUps";
import type { CustomerId, FollowUpId, ServiceId } from "#domain/Ids";
import type { About } from "#domain/Message";
import { variablesOf } from "#domain/Templates";
import { find as textOf } from "#domain/Translated";
import { LiveServiceStatus } from "#domain/Vocabulary";

import { ofCustomers, ofServices } from "./Conditions.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { mailKept } from "./Jobs.ts";
import { checkAll } from "./mail/Template.ts";
import { admit, isReader } from "./News.ts";
import { asked, audit, first, known, Office } from "./Operation.ts";

const { customers, followUpMails: mails, followUps, orders, services } = tables;

type FollowUp = typeof followUps.$inferSelect;

export const list = Effect.gen(function* () {
  const { read } = yield* Database;
  const sent = read.$with("sent").as(
    read
      .select({ id: mails.followUpId, number: count(mails.sentAt).as("number"), last: max(mails.sentAt).as("last") })
      .from(mails)
      .groupBy(mails.followUpId),
  );
  const found = yield* read
    .with(sent)
    .select({
      id: followUps.id,
      name: followUps.name,
      enabled: followUps.enabled,
      conditions: followUps.conditions,
      sent: sql`coalesce(${sent.number}, 0)`.mapWith(Number),
      lastSentAt: sql<DateTime.Utc | null>`${sent.last}`.mapWith(mails.sentAt),
    })
    .from(followUps)
    .leftJoin(sent, eq(sent.id, followUps.id))
    .orderBy(followUps.name, followUps.id);
  return Array.map(found, ({ conditions: { customers: whom, moment }, ...entry }): FollowUpEntry => ({
    ...entry,
    moment,
    conditions: whom,
  }));
}).pipe(Effect.withSpan("FollowUps.list"));

export const find = Effect.fn("FollowUps.find")(function* (id: FollowUpId) {
  const { read } = yield* Database;
  const { since: _, ...followUp } = yield* asked(read.query.followUps.findFirst({ where: { id } }));
  return followUp satisfies FollowUpView;
});

const saved = (name: string) => audit({ _tag: "RecordSaved", record: "followUp", name });

export const add = Effect.fn("FollowUps.add")(function* (input: FollowUpInput) {
  const writer = yield* Writer;
  const { today } = yield* Office;
  yield* checkAll(input.draft, variablesOf(topics[input.conditions.moment._tag]));
  const { id } = yield* known(
    first(
      writer
        .insert(followUps)
        .values({ ...input, since: today })
        .returning({ id: followUps.id }),
    ),
  );
  yield* saved(input.name);
  return id;
});

/** Changes one. Once it is on again, it begins with this day, and does not make up for what was before. */
export const edit = Effect.fn("FollowUps.edit")(function* (id: FollowUpId, input: FollowUpInput) {
  const writer = yield* Writer;
  const { today } = yield* Office;
  const { enabled, since } = yield* asked(
    first(writer.select().from(followUps).where(eq(followUps.id, id)).for("update")),
  );
  yield* checkAll(input.draft, variablesOf(topics[input.conditions.moment._tag]));
  yield* writer
    .update(followUps)
    .set({ ...input, since: input.enabled && !enabled ? today : since })
    .where(eq(followUps.id, id));
  yield* saved(input.name);
});

export const remove = Effect.fn("FollowUps.remove")(function* (id: FollowUpId) {
  const writer = yield* Writer;
  const { name } = yield* find(id);
  yield* writer.delete(followUps).where(eq(followUps.id, id));
  yield* audit({ _tag: "RecordDeleted", record: "followUp", name });
});

const aboutCustomer = Array.map(
  ({ customerId, event }: { readonly customerId: CustomerId; readonly event: string }) => ({
    customerId,
    event,
    about: { _tag: "Customer", id: customerId } satisfies About,
  }),
);

const aboutService = Array.map(
  ({
    customerId,
    event,
    serviceId,
  }: {
    readonly customerId: CustomerId;
    readonly event: string;
    readonly serviceId: ServiceId;
  }) => ({
    customerId,
    event,
    about: { _tag: "Service", id: serviceId } satisfies About,
  }),
);

/** The customers of whom it is the day, with what makes it so, and what the mail is about. */
const dueOf = Effect.fnUntraced(function* ({ conditions, id, isMarketing, since }: FollowUp) {
  const { read } = yield* Database;
  const { settings, today } = yield* Office;
  const { customers: asking, moment } = conditions;
  /** Whether something was so many days ago, or is so many days ahead, and that came while it was on. */
  const has = (day: SQL, days: number) => between(day, addDays(since, days), addDays(today, days));
  const isFor = and(isReader(isMarketing), yield* ofCustomers(asking));
  const isNew = (event: SQL) =>
    not(
      exists(
        read
          .select({ one: sql`1` })
          .from(mails)
          .where(and(eq(mails.followUpId, id), eq(mails.event, event))),
      ),
    );
  const ofService = Effect.fnUntraced(function* (event: SQL<string>, isDue: SQL | undefined, of: ServiceConditions) {
    const isMeant = yield* ofServices(of);
    const found = yield* read
      .select({ customerId: customers.id, event, serviceId: services.id })
      .from(services)
      .innerJoin(customers, eq(customers.id, services.customerId))
      .where(and(isDue, isMeant, isFor, isNew(event)))
      .orderBy(customers.id);
    return aboutService(found);
  });
  return yield* Moment.match(moment, {
    Registered: Effect.fnUntraced(function* ({ days }) {
      const event = sql<string>`${customers.id}::text`;
      const registeredOn = sql`(${customers.createdAt} at time zone ${DateTime.zoneToString(settings.timeZone)})::date`;
      const found = yield* read
        .select({ customerId: customers.id, event })
        .from(customers)
        .where(and(has(registeredOn, -days), isFor, isNew(event)))
        .orderBy(customers.id);
      return aboutCustomer(found);
    }),
    Ordered: Effect.fnUntraced(function* ({ days, of }) {
      const event = sql<string>`${orders.id}::text`;
      const isMeant = yield* ofServices(of);
      const having = read
        .select({ one: sql`1` })
        .from(services)
        .where(and(eq(services.orderId, orders.id), isMeant));
      const found = yield* read
        .select({ customerId: customers.id, event })
        .from(orders)
        .innerJoin(customers, eq(customers.id, orders.customerId))
        .where(
          and(
            eq(orders.status, "active"),
            has(sql`${orders.placedOn}`, -days),
            // Nothing that is asked of services is true of an order without any as well.
            isMeant === undefined ? undefined : exists(having),
            isFor,
            isNew(event),
          ),
        )
        .orderBy(customers.id);
      return aboutCustomer(found);
    }),
    Renewal: ({ days, of }) =>
      ofService(
        sql<string>`${services.id} || ' ' || ${services.nextDue}`,
        and(
          inArray(services.status, LiveServiceStatus.literals),
          has(sql`${services.nextDue}`, days),
          gte(services.nextDue, today),
        ),
        of,
      ),
    Ended: ({ days, of }) =>
      ofService(
        sql<string>`${services.id}::text`,
        and(inArray(services.status, ["terminated", "cancelled"]), has(sql`${services.terminatedOn}`, -days)),
        of,
      ),
  });
});

/** Everything that is to go out today. */
export const due = Effect.gen(function* () {
  const { read } = yield* Database;
  const active = yield* read.query.followUps.findMany({ where: { enabled: true }, orderBy: { id: "asc" } });
  return Array.flatten(
    yield* Effect.forEach(active, (followUp) =>
      Effect.map(
        dueOf(followUp),
        Array.map(({ about, customerId, event }) => ({ about, customerId, event, followUp })),
      ),
    ),
  );
}).pipe(Effect.withSpan("FollowUps.due"));

/**
 * Sends one of them, and keeps in mind for what. Whoever wants one mail with news in a quarter and has had it does not get
 * this one later, when what it is about is long over.
 */
export const send = Effect.fn("FollowUps.send")(function* ({
  about,
  customerId,
  event,
  followUp,
}: Effect.Success<typeof due>[number]) {
  const writer = yield* Writer;
  const { settings } = yield* Office;
  const { draft, id, isMarketing } = followUp;
  const made = yield* writer
    .insert(mails)
    .values({ followUpId: id, customerId, event })
    .onConflictDoNothing()
    .returning({ mailId: mails.mailId });
  yield* Effect.forEach(
    made,
    Effect.fnUntraced(function* ({ mailId }) {
      const readers = yield* admit([customerId], isMarketing);
      if (HashSet.isEmpty(readers)) {
        yield* writer.update(mails).set({ sentAt: null }).where(eq(mails.mailId, mailId));
        return;
      }
      yield* mailKept(mailId, customerId, { _tag: "Custom", draft, about, templateId: null, isMarketing });
      const subject = textOf(draft, [settings.language])?.text.subject ?? "";
      yield* audit({ _tag: "MessageSent", subject, purpose: about._tag, customers: 1 }, customerId);
    }),
    { discard: true },
  );
});
