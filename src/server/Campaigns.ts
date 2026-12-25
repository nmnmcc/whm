/**
 * Mails to many customers that go out in portions. Whom one is for is settled
 * when it begins, and looked at again when their turn comes: whoever has
 * closed the account or wants no news any more does not get it.
 */
import {
  and,
  count,
  desc,
  eq,
  exists,
  gt,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  max,
  not,
  notExists,
  or,
  type SQL,
  sql,
  type SQLWrapper,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Array, DateTime, Duration, Effect, Number as Num, Option, Order, Struct } from "effect";

import {
  type CampaignEntry,
  type CampaignFilter,
  type CampaignInput,
  type CampaignProgress,
  type CampaignResumption,
  type CampaignStatus,
  type CampaignStep,
  type CampaignView,
  type MailState,
  type Reach,
  type Reached,
  type Reader,
  type ReaderFilter,
  type Readership,
  type Receipt,
  type ReceiptState,
  restingStatus,
  type SkipReason,
  stageOf,
  stepsFrom,
  undoWithin,
} from "#domain/Campaigns";
import type { CampaignId, CustomerId, MailId } from "#domain/Ids";
import { pageOf, size } from "#domain/Page";
import { variablesOf } from "#domain/Templates";
import type { Halt } from "#domain/Trouble";
import { OpenCustomerStatus } from "#domain/Vocabulary";

import { Actor, system } from "./Actor.ts";
import { ofCustomers } from "./Conditions.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, containing } from "./database/Search.ts";
import { mailKept, mailStaff } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import { checkAll } from "./mail/Template.ts";
import { asked, audit, first, known, Office, onItsOwn, operation } from "./Operation.ts";
import { ofName } from "./Reference.ts";
import { troubleOf } from "./Trouble.ts";

const { campaignExclusions: exclusions, campaignRecipients: recipients, campaigns, customers, emailLogs } = tables;

type Campaign = typeof campaigns.$inferSelect;

/** Whoever may get a mail at all. */
export const mayGet = (isMarketing: boolean) =>
  and(inArray(customers.status, OpenCustomerStatus.literals), isMarketing ? eq(customers.marketing, true) : undefined);

/**
 * Whether the last mail to the address of a customer came back. Mail servers think less of a sender who goes on writing
 * to nobody. A mail that arrives there, such as one about an invoice, or another address ends it.
 */
const comesBack = Effect.gen(function* () {
  const { read } = yield* Database;
  const later = alias(emailLogs, "later");
  return exists(
    read
      .select({ one: sql`1` })
      .from(emailLogs)
      .where(
        and(
          eq(emailLogs.recipient, customers.email),
          isNotNull(emailLogs.returned),
          notExists(
            read
              .select({ one: sql`1` })
              .from(later)
              .where(
                and(
                  eq(later.customerId, customers.id),
                  eq(later.recipient, customers.email),
                  gt(later.id, emailLogs.id),
                  isNotNull(later.sentAt),
                  isNull(later.returned),
                ),
              ),
          ),
        ),
      ),
  );
});

/** Whom some conditions mean, and why not everybody of them gets the mail. Closed accounts are never meant. */
const meantBy = Effect.fnUntraced(function* ({ conditions, isMarketing }: typeof Reach.Type) {
  const returns = yield* comesBack;
  const wantsNone = isMarketing ? not(customers.marketing) : sql`false`;
  return {
    isMeant: and(mayGet(false), yield* ofCustomers(conditions)),
    skipped: sql<SkipReason | null>`case when ${wantsNone} then 'news' when ${returns} then 'returned' end`,
  };
});

/** How many customers would get a mail now. */
export const reach = Effect.fn("Campaigns.reach")(function* (asking: typeof Reach.Type) {
  const { read } = yield* Database;
  const { isMeant, skipped } = yield* meantBy(asking);
  const found = yield* read
    .select({
      customers: sql`count(*) filter (where ${skipped} is null)`.mapWith(Number),
      skipped: sql`count(*) filter (where ${skipped} is not null)`.mapWith(Number),
    })
    .from(customers)
    .where(isMeant);
  return Option.getOrElse(Array.head(found), (): Reached => ({ customers: 0, skipped: 0 }));
});

/** Those whom staff have left out of a campaign. */
const isExcluded = Effect.fnUntraced(function* (id: CampaignId) {
  const { read } = yield* Database;
  return exists(
    read
      .select({ one: sql`1` })
      .from(exclusions)
      .where(and(eq(exclusions.campaignId, id), eq(exclusions.customerId, customers.id))),
  );
});

const reading = {
  columns: { id: true, conditions: true, isMarketing: true },
} as const;

/** Whom a campaign would go to if it began now, and in which languages they read. */
export const readership = Effect.fn("Campaigns.readership")(function* (id: CampaignId) {
  const { read } = yield* Database;
  const campaign = yield* asked(read.query.campaigns.findFirst({ ...reading, where: { id } }));
  const { isMeant, skipped } = yield* meantBy(campaign);
  const isLeftOut = yield* isExcluded(id);
  const readers = read.$with("readers").as(
    read
      .select({
        language: customers.language,
        skipped: skipped.as("skipped"),
        excluded: sql`${isLeftOut}`.as("excluded"),
      })
      .from(customers)
      .where(isMeant),
  );
  const found = yield* read
    .with(readers)
    .select({
      language: readers.language,
      customers: sql`count(*) filter (where ${readers.skipped} is null and not ${readers.excluded})`.mapWith(Number),
      skipped: sql`count(*) filter (where ${readers.skipped} is not null and not ${readers.excluded})`.mapWith(Number),
      excluded: sql`count(*) filter (where ${readers.excluded})`.mapWith(Number),
    })
    .from(readers)
    .groupBy(readers.language);
  const sum = (of: "customers" | "excluded" | "skipped") => Num.sumAll(Array.map(found, Struct.get(of)));
  const reached = Array.filter(found, (each) => each.customers > 0);
  return {
    customers: sum("customers"),
    skipped: sum("skipped"),
    excluded: sum("excluded"),
    languages: Array.sort(
      Array.map(reached, Struct.pick(["language", "customers"])),
      Order.mapInput(Order.flip(Order.Number), ({ customers: number }: { readonly customers: number }) => number),
    ),
  } satisfies Readership;
});

/** Those who would get a campaign now, those who are passed over, or those who were left out. */
export const readers = Effect.fn("Campaigns.readers")(function* (
  id: CampaignId,
  { before, kind, search }: ReaderFilter,
) {
  const { read } = yield* Database;
  const campaign = yield* asked(read.query.campaigns.findFirst({ ...reading, where: { id } }));
  const { isMeant, skipped } = yield* meantBy(campaign);
  const isLeftOut = yield* isExcluded(id);
  const pattern = containing(search ?? "");
  const kinds = {
    readers: and(isNull(skipped), not(isLeftOut)),
    skipped: and(isNotNull(skipped), not(isLeftOut)),
    excluded: isLeftOut,
  } satisfies Record<ReaderFilter["kind"], SQL | undefined>;
  const page = pageOf(
    yield* read
      .select({
        id: customers.id,
        name: customers.name,
        email: customers.email,
        language: customers.language,
        skipped,
      })
      .from(customers)
      .where(
        and(
          isMeant,
          kinds[kind],
          or(ilike(customers.name, pattern), ilike(customers.email, pattern)),
          before === undefined ? undefined : lt(customers.id, before),
        ),
      )
      .orderBy(desc(customers.id))
      .limit(size + 1),
  );
  return {
    ...page,
    // Whoever has no address any more was erased, and is not meant.
    entries: Array.flatMap(page.entries, ({ email, ...reader }): ReadonlyArray<Reader> =>
      email === null ? [] : [{ ...reader, email }],
    ),
  };
});

/** What became of a mail that was ordered. One that did not get to everybody in the account has failed. */
export const outcomeOf = Effect.fnUntraced(function* (mailId: SQLWrapper) {
  const { read } = yield* Database;
  const having = (outcome: typeof emailLogs.error | typeof emailLogs.sentAt) =>
    exists(
      read
        .select({ one: sql`1` })
        .from(emailLogs)
        .where(and(eq(emailLogs.mailId, mailId), isNotNull(outcome))),
    );
  return sql<Exclude<MailState, "waiting">>`case when ${having(emailLogs.error)} then 'failed'
    when ${having(emailLogs.returned)} then 'returned' when ${having(emailLogs.sentAt)} then 'sent' else 'ordered' end`;
});

/** What became of the mail to a customer. */
const stateOf = Effect.map(
  outcomeOf(recipients.mailId),
  (outcome) =>
    sql<ReceiptState>`case when ${recipients.skipped} then 'skipped' when ${recipients.orderedAt} is null then 'waiting' else ${outcome} end`,
);

const nobody: CampaignProgress = { waiting: 0, ordered: 0, sent: 0, returned: 0, failed: 0, skipped: 0 };

/** How far some campaigns are. */
const progressesOf = Effect.fnUntraced(function* (ids: ReadonlyArray<CampaignId>) {
  const { read } = yield* Database;
  const state = yield* stateOf;
  const states = read.$with("states").as(
    read
      .select({ campaignId: recipients.campaignId, state: state.as("state") })
      .from(recipients)
      .where(inArray(recipients.campaignId, ids)),
  );
  const counted = yield* read
    .with(states)
    .select({ campaignId: states.campaignId, state: states.state, number: count() })
    .from(states)
    .groupBy(states.campaignId, states.state);
  return (id: CampaignId) =>
    Array.reduce(counted, nobody, (all, { campaignId, number, state: became }): CampaignProgress =>
      campaignId === id ? { ...all, [became]: number } : all,
    );
});

const failedIn = ({ failed, returned }: CampaignProgress) => failed + returned;

const entry = {
  columns: {
    id: true,
    name: true,
    status: true,
    conditions: true,
    isMarketing: true,
    startsAt: true,
    endedAt: true,
    recipients: true,
    halt: true,
  },
  with: { admin: { columns: { name: true } } },
} as const;

export const list = Effect.fn("Campaigns.list")(function* ({ before, search, stage }: CampaignFilter) {
  const { read } = yield* Database;
  const pattern = containing(search ?? "");
  const page = pageOf(
    yield* read.query.campaigns.findMany({
      ...entry,
      where: {
        id: after(before),
        ...(stage === undefined ? {} : { status: { in: [...stageOf[stage]] } }),
        ...(search === undefined || search === ""
          ? {}
          : { RAW: (row) => sql`(${row.name} ilike ${pattern} or ${row.draft}::text ilike ${pattern})` }),
      },
      orderBy: { id: "desc" },
      limit: size + 1,
    }),
  );
  const progressOf = yield* progressesOf(Array.map(page.entries, Struct.get("id")));
  return {
    ...page,
    entries: Array.map(page.entries, ({ admin, ...campaign }): CampaignEntry => {
      const progress = progressOf(campaign.id);
      return {
        ...campaign,
        by: admin?.name ?? null,
        handled: campaign.recipients - progress.waiting,
        failed: failedIn(progress),
      };
    }),
  };
});

/** So many of the last portions are told. */
const lastPortions = 6;

export const find = Effect.fn("Campaigns.find")(function* (id: CampaignId) {
  const { read } = yield* Database;
  const { admin, ...campaign } = yield* asked(
    read.query.campaigns.findFirst({ where: { id }, with: { admin: { columns: { name: true } } } }),
  );
  const progress = (yield* progressesOf([id]))(id);
  const state = yield* stateOf;
  const portions = yield* read
    .select({
      number: sql`${recipients.portion}`.mapWith(Number),
      at: sql<DateTime.Utc>`min(${recipients.orderedAt})`.mapWith(recipients.orderedAt),
      mails: count(),
      failed: sql`count(*) filter (where ${state} in ('failed', 'returned'))`.mapWith(Number),
    })
    .from(recipients)
    .where(and(eq(recipients.campaignId, id), isNotNull(recipients.portion)))
    .groupBy(recipients.portion)
    .orderBy(desc(recipients.portion))
    .limit(lastPortions);
  return {
    ...campaign,
    by: admin?.name ?? null,
    handled: campaign.recipients - progress.waiting,
    failed: failedIn(progress),
    progress,
    excluded: yield* read.$count(exclusions, eq(exclusions.campaignId, id)),
    portions: Array.reverse(portions),
  } satisfies CampaignView;
});

/** Those whom a campaign is for, or those of them of whom something is true. */
export const receipts = Effect.fn("Campaigns.receipts")(function* (
  id: CampaignId,
  { before, state: wanted }: { readonly before?: CustomerId; readonly state?: ReceiptState },
) {
  const { read } = yield* Database;
  yield* asked(read.query.campaigns.findFirst({ where: { id }, columns: { id: true } }));
  const state = yield* stateOf;
  const found = yield* read
    .select({
      id: recipients.customerId,
      mailId: recipients.mailId,
      portion: recipients.portion,
      at: recipients.orderedAt,
      language: customers.language,
      state,
    })
    .from(recipients)
    .innerJoin(customers, eq(customers.id, recipients.customerId))
    .where(
      and(
        eq(recipients.campaignId, id),
        before === undefined ? undefined : sql`${recipients.customerId} < ${before}`,
        wanted === undefined ? undefined : eq(state, wanted),
      ),
    )
    .orderBy(sql`${recipients.customerId} desc`)
    .limit(size + 1);
  const page = pageOf(found);
  const ids = Array.map(page.entries, Struct.get("id"));
  const named = yield* read.query.customers.findMany({ ...ofName, where: { id: { in: ids } } });
  const mails = yield* read.query.emailLogs.findMany({
    columns: { id: true, mailId: true, error: true, returned: true },
    where: { mailId: { in: Array.map(page.entries, Struct.get("mailId")) } },
    orderBy: { id: "asc" },
  });
  return {
    ...page,
    entries: Array.flatMap(page.entries, ({ mailId, ...receipt }): ReadonlyArray<Receipt> => {
      const own = Array.filter(mails, (mail) => mail.mailId === mailId);
      const mail = Array.findFirst(own, ({ error }) => error !== null).pipe(
        Option.orElse(() => Array.findFirst(own, ({ returned }) => returned !== null)),
        Option.orElse(() => Array.head(own)),
      );
      return Array.map(
        Array.filter(named, (customer) => customer.id === receipt.id),
        (customer) => ({
          ...receipt,
          customer,
          error: Option.getOrNull(Option.map(mail, ({ error, returned }) => error ?? returned)),
          mailId: Option.getOrNull(Option.map(mail, Struct.get("id"))),
        }),
      );
    }),
  };
});

const saved = (name: string) => audit({ _tag: "RecordSaved", record: "campaign", name });

export const add = Effect.fn("Campaigns.add")(function* (input: CampaignInput) {
  const writer = yield* Writer;
  yield* checkAll(input.draft, variablesOf("Customer"));
  const actor = yield* Actor;
  const adminId = actor._tag === "Admin" ? actor.id : null;
  const { id } = yield* known(
    first(
      writer
        .insert(campaigns)
        .values({ ...input, adminId })
        .returning({ id: campaigns.id }),
    ),
  );
  yield* saved(input.name);
  return id;
});

/** A campaign in one of some states. Nobody else changes it until the operation ends. */
const held = Effect.fnUntraced(function* (id: CampaignId, states: ReadonlyArray<CampaignStatus>) {
  const writer = yield* Writer;
  const campaign = yield* asked(
    Effect.map(writer.select().from(campaigns).where(eq(campaigns.id, id)).for("update"), (rows) => rows[0]),
  );
  if (!Array.contains(states, campaign.status)) return yield* refuse("campaign_not_in_state");
  return campaign;
});

/** What can still be changed of a campaign is all of it, or nothing. One that is planned is taken back first. */
export const edit = Effect.fn("Campaigns.edit")(function* (id: CampaignId, input: CampaignInput) {
  const writer = yield* Writer;
  yield* held(id, ["draft"]);
  yield* checkAll(input.draft, variablesOf("Customer"));
  yield* writer.update(campaigns).set(input).where(eq(campaigns.id, id));
  yield* saved(input.name);
});

/** Leaves a customer out of a campaign that has not begun, or takes them in again. */
export const exclude = Effect.fn("Campaigns.exclude")(function* (
  id: CampaignId,
  customerId: CustomerId,
  isLeftOut: boolean,
) {
  const writer = yield* Writer;
  const { read } = yield* Database;
  const { name } = yield* held(id, ["draft"]);
  yield* asked(read.query.customers.findFirst({ where: { id: customerId }, columns: { id: true } }));
  yield* isLeftOut
    ? writer.insert(exclusions).values({ campaignId: id, customerId }).onConflictDoNothing()
    : writer.delete(exclusions).where(and(eq(exclusions.campaignId, id), eq(exclusions.customerId, customerId)));
  yield* saved(name);
});

/** Makes a new draft of one that may have been sent. */
export const copy = Effect.fn("Campaigns.copy")(function* (id: CampaignId) {
  const { read } = yield* Database;
  const campaign = yield* asked(read.query.campaigns.findFirst({ where: { id } }));
  return yield* add(
    Struct.pick(campaign, ["name", "conditions", "draft", "isMarketing", "portion", "minutes", "failureLimit"]),
  );
});

export const remove = Effect.fn("Campaigns.remove")(function* (id: CampaignId) {
  const writer = yield* Writer;
  const { name } = yield* held(id, restingStatus.literals);
  yield* writer.delete(campaigns).where(eq(campaigns.id, id));
  yield* audit({ _tag: "RecordDeleted", record: "campaign", name });
});

const waiting = (id: CampaignId) =>
  and(eq(recipients.campaignId, id), sql`${recipients.orderedAt} is null and not ${recipients.skipped}`);

const moved = Effect.fnUntraced(function* (
  { id, name }: Pick<Campaign, "id" | "name">,
  to: CampaignStatus,
  values: Partial<typeof campaigns.$inferInsert> = {},
) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  yield* writer
    .update(campaigns)
    .set({
      halt: null,
      ...values,
      status: to,
      nextAt: to === "sending" ? now : null,
      goesOnSince: to === "sending" ? now : null,
      endedAt: to === "sent" || to === "cancelled" ? now : null,
    })
    .where(eq(campaigns.id, id));
  yield* audit({ _tag: "CampaignMoved", name, status: to });
});

/** The mail of a campaign to one customer. It is about them, so that it can name what they have. */
const mailTo = (
  { draft, isMarketing }: Pick<Campaign, "draft" | "isMarketing">,
  customerId: CustomerId,
  mailId: MailId,
) =>
  mailKept(mailId, customerId, {
    _tag: "Custom",
    draft,
    about: { _tag: "Customer", id: customerId },
    templateId: null,
    isMarketing,
  });

/** Orders the mails of the next portion, and ends the campaign after the last one. */
const order = Effect.fnUntraced(function* (campaign: Campaign) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const { id, isMarketing, minutes, portion } = campaign;
  const { last } = yield* known(
    first(
      writer
        .select({ last: max(recipients.portion) })
        .from(recipients)
        .where(eq(recipients.campaignId, id)),
    ),
  );
  const next = yield* writer
    .select({
      customerId: recipients.customerId,
      mailId: recipients.mailId,
      isReader: sql<boolean>`${mayGet(isMarketing)}`,
    })
    .from(recipients)
    .innerJoin(customers, eq(customers.id, recipients.customerId))
    .where(waiting(id))
    .orderBy(recipients.customerId)
    .limit(portion + 1);
  yield* Effect.forEach(
    Array.take(next, portion),
    Effect.fnUntraced(function* ({ customerId, isReader, mailId }) {
      yield* writer
        .update(recipients)
        .set(isReader ? { orderedAt: now, portion: (last ?? 0) + 1 } : { skipped: true })
        .where(and(eq(recipients.campaignId, id), eq(recipients.customerId, customerId)));
      if (isReader) yield* mailTo(campaign, customerId, mailId);
    }),
    { discard: true },
  );
  if (next.length <= portion) {
    yield* moved(campaign, "sent");
    return;
  }
  const nextAt = DateTime.addDuration(now, Duration.minutes(minutes));
  yield* writer.update(campaigns).set({ nextAt }).where(eq(campaigns.id, id));
});

/** So many mails have to have arrived or not before they say how a campaign does. */
const enoughToTell = 10;

/** What stands against going on: that too many of the mails since the campaign began or went on have not arrived. */
const failuresOf = Effect.fnUntraced(function* ({ failureLimit, goesOnSince, id }: Campaign) {
  if (failureLimit === null || goesOnSince === null) return Option.none();
  const writer = yield* Writer;
  const state = yield* stateOf;
  const became = writer.$with("became").as(
    writer
      .select({ mailId: recipients.mailId, state: state.as("state") })
      .from(recipients)
      .where(and(eq(recipients.campaignId, id), gte(recipients.orderedAt, goesOnSince))),
  );
  const isFailed = inArray(became.state, ["failed", "returned"]);
  const counted = yield* known(
    first(
      writer
        .with(became)
        .select({ of: count(), failed: sql`count(*) filter (where ${isFailed})`.mapWith(Number) })
        .from(became)
        .where(inArray(became.state, ["failed", "returned", "sent"])),
    ),
  );
  if (counted.of < enoughToTell || counted.failed * 100 < failureLimit * counted.of) return Option.none();
  const last = yield* known(
    first(
      writer
        .with(became)
        .select({ detail: sql<string>`coalesce(${emailLogs.error}, ${emailLogs.returned})` })
        .from(became)
        .innerJoin(emailLogs, eq(emailLogs.mailId, became.mailId))
        .where(and(isFailed, or(isNotNull(emailLogs.error), isNotNull(emailLogs.returned))))
        .orderBy(desc(emailLogs.id))
        .limit(1),
    ),
  );
  return Option.some<Halt>({ _tag: "Failures", ...counted, ...last });
});

/** Stops a campaign that somebody has to look at, and tells the staff. One that has not begun is a draft again. */
const halted = Effect.fnUntraced(function* (campaign: Pick<Campaign, "id" | "name" | "status">, halt: Halt) {
  yield* campaign.status === "scheduled"
    ? moved(campaign, "draft", { startsAt: null, halt })
    : moved(campaign, "paused", { halt });
  yield* mailStaff({ _tag: "StaffCampaignHalted", campaignId: campaign.id, halt });
});

const proceed = Effect.fnUntraced(function* (campaign: Campaign) {
  yield* Option.match(yield* failuresOf(campaign), {
    onNone: () => order(campaign),
    onSome: (halt) => halted(campaign, halt),
  });
});

/** Settles whom a campaign is for, and sends the first portion. */
const begin = Effect.fnUntraced(function* (campaign: Campaign) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const { id } = campaign;
  const { isMeant, skipped } = yield* meantBy(campaign);
  const isLeftOut = yield* isExcluded(id);
  yield* writer.insert(recipients).select(
    writer
      .select({ campaignId: sql<CampaignId>`${id}::uuid`.as("campaign_id"), customerId: customers.id })
      .from(customers)
      .where(and(isMeant, isNull(skipped), not(isLeftOut))),
  );
  const number = writer.select({ number: count() }).from(recipients).where(eq(recipients.campaignId, id));
  yield* writer
    .update(campaigns)
    .set({ recipients: sql`(${number})` })
    .where(eq(campaigns.id, id));
  yield* moved(campaign, "sending", { startsAt: now });
  yield* order(campaign);
});

/** Plans when a campaign begins. Until then, and so for two minutes at least, it can be taken back. */
export const start = Effect.fn("Campaigns.start")(function* (id: CampaignId, at: DateTime.Utc | null) {
  const { now } = yield* Office;
  const soonest = DateTime.addDuration(now, undoWithin);
  yield* moved(yield* held(id, ["draft"]), "scheduled", {
    startsAt: at === null ? soonest : DateTime.max(at, soonest),
  });
});

/** Orders the mails again that did not get to somebody. Whoever has got theirs gets no other. */
const retry = Effect.fnUntraced(function* (campaign: Campaign) {
  const writer = yield* Writer;
  const failed = yield* writer
    .select({ customerId: recipients.customerId, mailId: recipients.mailId })
    .from(recipients)
    .where(and(eq(recipients.campaignId, campaign.id), eq(yield* stateOf, "failed")));
  yield* Effect.forEach(failed, ({ customerId, mailId }) => mailTo(campaign, customerId, mailId), { discard: true });
});

const steps = {
  withdraw: (campaign) => moved(campaign, "draft", { startsAt: null }),
  pause: (campaign) => moved(campaign, "paused"),
  cancel: (campaign) => moved(campaign, "cancelled"),
  retry,
} satisfies Record<CampaignStep, (campaign: Campaign) => unknown>;

export const step = Effect.fn("Campaigns.step")(function* (id: CampaignId, wanted: CampaignStep) {
  yield* steps[wanted](yield* held(id, stepsFrom[wanted]));
});

/** Has a campaign that rests go on, as fast as is said now. */
export const resume = Effect.fn("Campaigns.resume")(function* (id: CampaignId, { again, ...pace }: CampaignResumption) {
  const campaign = yield* held(id, ["paused"]);
  yield* moved(campaign, "sending", pace);
  if (again) yield* retry(campaign);
});

/** Begins what was planned, and sends the next portion of what has begun. Several processes may do so at once. */
export const advance = Effect.gen(function* () {
  const { read } = yield* Database;
  const now = yield* DateTime.now;
  const isDue = sql`(${campaigns.status} = 'scheduled' and ${lte(campaigns.startsAt, now)})
    or (${campaigns.status} = 'sending' and ${lte(campaigns.nextAt, now)})`;
  const due = yield* Effect.orDie(read.select({ id: campaigns.id }).from(campaigns).where(isDue));
  /** Does something with a campaign that is still due, unless another process has it. */
  const withDue = (id: CampaignId, act: (campaign: Campaign) => ReturnType<typeof proceed>) =>
    operation(
      Effect.gen(function* () {
        const writer = yield* Writer;
        const rows = yield* writer
          .select()
          .from(campaigns)
          .where(and(eq(campaigns.id, id), isDue))
          .for("update", { skipLocked: true });
        yield* Effect.forEach(rows, act, { discard: true });
      }),
    );
  yield* Effect.forEach(
    due,
    ({ id }) =>
      withDue(id, (campaign) => (campaign.status === "scheduled" ? begin(campaign) : proceed(campaign))).pipe(
        Effect.catchCause((cause) =>
          Effect.andThen(
            Effect.logError("A campaign did not go on", cause),
            withDue(id, (campaign) => halted(campaign, { _tag: "Trouble", trouble: troubleOf(cause) })),
          ),
        ),
        // The others do not wait for one that cannot even be stopped. It is tried again.
        (effect) => onItsOwn(effect, "A campaign could not be stopped"),
      ),
    { discard: true },
  );
}).pipe(Effect.provideService(Actor, system), Effect.withSpan("Campaigns.advance"));
