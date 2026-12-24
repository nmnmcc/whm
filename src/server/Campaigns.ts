/**
 * Mails to many customers that go out in portions. Whom one is for is settled
 * when it begins, and looked at again when their turn comes: whoever has
 * closed the account or wants no news any more does not get it.
 */
import { and, count, desc, eq, exists, gte, inArray, isNotNull, lte, or, sql, type SQLWrapper } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Option, Struct } from "effect";

import {
  type CampaignEntry,
  type CampaignInput,
  type CampaignProgress,
  type CampaignStatus,
  type CampaignStep,
  type CampaignView,
  type MailState,
  type Reach,
  type Receipt,
  type ReceiptState,
  restingStatus,
  stepsFrom,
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
import { after } from "./database/Search.ts";
import { mailKept, mailStaff } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import { checkAll } from "./mail/Template.ts";
import { asked, audit, first, known, Office, onItsOwn, operation } from "./Operation.ts";
import { ofName } from "./Reference.ts";
import { troubleOf } from "./Trouble.ts";

const { campaignRecipients: recipients, campaigns, customers, emailLogs } = tables;

type Campaign = typeof campaigns.$inferSelect;

/** Whoever may get a mail at all. */
export const mayGet = (isMarketing: boolean) =>
  and(inArray(customers.status, OpenCustomerStatus.literals), isMarketing ? eq(customers.marketing, true) : undefined);

const isMeant = ({ conditions, isMarketing }: typeof Reach.Type) =>
  Effect.map(ofCustomers(conditions), (isAsked) => and(mayGet(isMarketing), isAsked));

/** How many customers would get a mail now. */
export const reach = Effect.fn("Campaigns.reach")(function* (asking: typeof Reach.Type) {
  const { read } = yield* Database;
  const found = yield* read
    .select({ customers: count() })
    .from(customers)
    .where(yield* isMeant(asking));
  return { customers: Option.match(Array.head(found), { onNone: () => 0, onSome: Struct.get("customers") }) };
});

const entry = {
  id: true,
  name: true,
  status: true,
  startsAt: true,
  endedAt: true,
  recipients: true,
  halt: true,
} as const;

export const list = Effect.fn("Campaigns.list")(function* (before?: CampaignId) {
  const { read } = yield* Database;
  return pageOf<CampaignEntry>(
    yield* read.query.campaigns.findMany({
      columns: entry,
      where: { id: after(before) },
      orderBy: { id: "desc" },
      limit: size + 1,
    }),
  );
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

export const find = Effect.fn("Campaigns.find")(function* (id: CampaignId) {
  const { read } = yield* Database;
  const campaign = yield* asked(read.query.campaigns.findFirst({ where: { id } }));
  const state = yield* stateOf;
  const states = read.$with("states").as(
    read
      .select({ state: state.as("state") })
      .from(recipients)
      .where(eq(recipients.campaignId, id)),
  );
  const counted = yield* read
    .with(states)
    .select({ state: states.state, number: count() })
    .from(states)
    .groupBy(states.state);
  const progress = Array.reduce(counted, nobody, (all, { number, state: became }): CampaignProgress => ({
    ...all,
    [became]: number,
  }));
  return { ...campaign, progress } satisfies CampaignView;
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
    .select({ id: recipients.customerId, mailId: recipients.mailId, state })
    .from(recipients)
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
    entries: Array.flatMap(page.entries, ({ id: customerId, mailId, state: became }): ReadonlyArray<Receipt> => {
      const own = Array.filter(mails, (mail) => mail.mailId === mailId);
      const mail = Array.findFirst(own, ({ error }) => error !== null).pipe(
        Option.orElse(() => Array.findFirst(own, ({ returned }) => returned !== null)),
        Option.orElse(() => Array.head(own)),
      );
      return Array.map(
        Array.filter(named, (customer) => customer.id === customerId),
        (customer) => ({
          id: customerId,
          customer,
          state: became,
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
  const { id } = yield* known(first(writer.insert(campaigns).values(input).returning({ id: campaigns.id })));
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

/** What can still be changed of a campaign is all of it, or nothing. */
export const edit = Effect.fn("Campaigns.edit")(function* (id: CampaignId, input: CampaignInput) {
  const writer = yield* Writer;
  yield* held(id, ["draft", "scheduled"]);
  yield* checkAll(input.draft, variablesOf("Customer"));
  yield* writer.update(campaigns).set(input).where(eq(campaigns.id, id));
  yield* saved(input.name);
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
        .set(isReader ? { orderedAt: now } : { skipped: true })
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
  const isFor = yield* isMeant(campaign);
  yield* writer.insert(recipients).select(
    writer
      .select({ campaignId: sql<CampaignId>`${id}::uuid`.as("campaign_id"), customerId: customers.id })
      .from(customers)
      .where(isFor),
  );
  const number = writer.select({ number: count() }).from(recipients).where(eq(recipients.campaignId, id));
  yield* writer
    .update(campaigns)
    .set({ recipients: sql`(${number})` })
    .where(eq(campaigns.id, id));
  yield* moved(campaign, "sending", { startsAt: now });
  yield* order(campaign);
});

/** Begins now, or at a time that is still to come. */
export const start = Effect.fn("Campaigns.start")(function* (id: CampaignId, at: DateTime.Utc | null) {
  const { now } = yield* Office;
  const campaign = yield* held(id, ["draft"]);
  yield* at === null || DateTime.isLessThanOrEqualTo(at, now)
    ? begin(campaign)
    : moved(campaign, "scheduled", { startsAt: at });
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
  resume: (campaign) => moved(campaign, "sending"),
  cancel: (campaign) => moved(campaign, "cancelled"),
  retry,
} satisfies Record<CampaignStep, (campaign: Campaign) => unknown>;

export const step = Effect.fn("Campaigns.step")(function* (id: CampaignId, wanted: CampaignStep) {
  yield* steps[wanted](yield* held(id, stepsFrom[wanted]));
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
