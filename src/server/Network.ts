/**
 * The state of the network: what is wrong, what is planned, and how the
 * servers are. The operator decides who sees it. What the services of a
 * customer suffer from is told to them in any case.
 */
import { and, count, eq, gt, isNotNull, isNull, lte, or, type SQLWrapper, sql } from "drizzle-orm";
import { Array, DateTime, Effect, Option, pipe, Predicate, Result, Struct } from "effect";

import type { Activity } from "#domain/Activity";
import { daysShown } from "#domain/Availability";
import * as CalendarDate from "#domain/CalendarDate";
import { daysAhead } from "#domain/Following";
import type { NetworkIssueId, ServerId } from "#domain/Ids";
import type { IssueCounts, IssueStage, NetworkIssueDetail, NetworkIssueFilter } from "#domain/IssueRecords";
import type { Language } from "#domain/Language";
import {
  type Disturbance,
  type IssueSummaryInput,
  type IssueUpdateInput,
  type NetworkIssueEdit,
  type NetworkIssueInput,
  phaseOf,
} from "#domain/NetworkIssues";
import { pageOf, size } from "#domain/Page";
import { grants } from "#domain/Permission";
import type { Translated } from "#domain/Translated";
import { type IssueStatus, LiveServiceStatus } from "#domain/Vocabulary";

import { actingAdmin } from "./Actor.ts";
import * as Announcements from "./Announcements.ts";
import { Database, Writer } from "./database/Database.ts";
import { isAfter } from "./database/Paging.ts";
import { emailLogs, issueSummaries, issueUpdates, networkIssues } from "./database/schema/index.ts";
import { given, inAnyLanguage, matching, naming, within } from "./database/Search.ts";
import * as Failures from "./Failures.ts";
import * as Following from "./Following.ts";
import { refuse } from "./Ledger.ts";
import { Account, asked, audit, first, known, Office, officeWording } from "./Operation.ts";
import { admission, type Reader, reading } from "./Readers.ts";
import * as Receipts from "./Receipts.ts";
import { ofService, serviceName } from "./Reference.ts";
import { health, healthOf } from "./Servers.ts";
import { self } from "./Staff.ts";

const log = Effect.fnUntraced(function* (change: "RecordDeleted" | "RecordSaved", title: Translated) {
  const { translate } = yield* officeWording;
  yield* audit({ _tag: change, record: "networkIssue", name: translate(title) } satisfies Activity);
});

/** An issue that nobody else changes meanwhile. */
const locked = (id: NetworkIssueId) =>
  asked(
    Writer.use((writer) => first(writer.select().from(networkIssues).where(eq(networkIssues.id, id)).for("update"))),
  );

/** Refuses an end that is before the begin. */
const inOrder = (startsAt: DateTime.Utc, endsAt: DateTime.Utc | null) =>
  Predicate.isNotNull(endsAt) && DateTime.isLessThan(endsAt, startsAt) ? refuse("end_before_begin") : Effect.void;

/** Tells how an issue goes on. A draft is seen from then on. */
export const tell = Effect.fn("Network.tell")(function* (id: NetworkIssueId, input: IssueUpdateInput) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const { translate } = yield* officeWording;
  const issue = yield* locked(id);
  const { startsAt, title } = issue;
  const { body, status } = input;
  const isOver = status === "resolved";
  // What was called off before it began has taken no time.
  const endsAt = input.endsAt ?? (isOver ? DateTime.max(startsAt, now) : null);
  yield* inOrder(startsAt, endsAt);
  const update = yield* known(
    first(
      writer
        .insert(issueUpdates)
        .values({ issueId: id, status, body, adminId: yield* actingAdmin, postedAt: now })
        .returning({ id: issueUpdates.id }),
    ),
  );
  yield* writer
    .update(networkIssues)
    .set({ status, endsAt, nextAt: isOver ? null : input.nextAt, updatedAt: now })
    .where(eq(networkIssues.id, id));
  yield* audit({ _tag: "IssueTold", issueId: id, name: translate(title), status });
  yield* Announcements.release({ _tag: "NetworkIssue", id });
  if (!input.isMailed) return;
  const mailed = yield* Following.tellOf(issue, { _tag: "IssueTold", updateId: update.id });
  yield* writer.update(issueUpdates).set({ mailed }).where(eq(issueUpdates.id, update.id));
});

/** On which day something begins where the operator is. */
const dayOf = (at: DateTime.Utc) =>
  Effect.map(Office, ({ settings }) => CalendarDate.ofInstant(DateTime.setZone(at, settings.timeZone)));

/** Whether mails about planned work are due: one of the days for that has come, and none were sent since. */
const isDue = Effect.fnUntraced(function* ({ mailedAt, startsAt }: typeof networkIssues.$inferSelect) {
  const { today } = yield* Office;
  const begin = yield* dayOf(startsAt);
  const last = Predicate.isNull(mailedAt) ? null : yield* dayOf(mailedAt);
  return Array.some(daysAhead, (days) => {
    const on = CalendarDate.addDays(begin, -days);
    return !CalendarDate.isBefore(today, on) && (last === null || CalendarDate.isBefore(last, on));
  });
});

/** The planned work of which it is time to tell again. */
export const unannounced = Effect.gen(function* () {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const found = yield* read.query.networkIssues.findMany({
    where: { status: "scheduled", startsAt: { gt: now } },
    orderBy: { startsAt: "asc", id: "asc" },
  });
  return yield* Effect.filter(found, isDue);
}).pipe(Effect.withSpan("Network.unannounced"));

/** Tells everybody who follows planned work that it begins soon, unless it was called off or told of meanwhile. */
export const announce = Effect.fn("Network.announce")(function* (id: NetworkIssueId) {
  const { now } = yield* Office;
  const issue = yield* locked(id);
  const isAhead = issue.status === "scheduled" && DateTime.isGreaterThan(issue.startsAt, now);
  if (isAhead && (yield* isDue(issue))) yield* Following.tellOf(issue, { _tag: "WorkAhead", issueId: id });
});

export const addIssue = Effect.fn("Network.addIssue")(function* ({ update, ...input }: NetworkIssueInput) {
  const writer = yield* Writer;
  const { id } = yield* known(first(writer.insert(networkIssues).values(input).returning({ id: networkIssues.id })));
  yield* log("RecordSaved", input.title);
  if (Predicate.isNotNull(update)) yield* tell(id, update);
  return id;
});

export const editIssue = Effect.fn("Network.editIssue")(function* (id: NetworkIssueId, input: NetworkIssueEdit) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const { endsAt } = yield* locked(id);
  yield* inOrder(input.startsAt, endsAt);
  yield* writer
    .update(networkIssues)
    .set({ ...input, updatedAt: now })
    .where(eq(networkIssues.id, id));
  yield* log("RecordSaved", input.title);
});

/** Writes what was learned from an issue. Its day is the one on which it was published first. */
export const summarize = Effect.fn("Network.summarize")(function* (
  id: NetworkIssueId,
  { body, isPublished, measures }: IssueSummaryInput,
) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const issue = yield* locked(id);
  const published = yield* first(
    writer
      .select({ at: issueSummaries.publishedAt })
      .from(issueSummaries)
      .where(and(eq(issueSummaries.issueId, id), isNotNull(issueSummaries.publishedAt))),
  );
  const written = { body, measures, adminId: yield* actingAdmin };
  yield* writer
    .insert(issueSummaries)
    .values({ issueId: id, ...written, publishedAt: isPublished ? now : null })
    .onConflictDoUpdate({
      target: issueSummaries.issueId,
      set: {
        ...written,
        publishedAt: isPublished ? sql`coalesce(${issueSummaries.publishedAt}, excluded.published_at)` : null,
      },
    });
  yield* log("RecordSaved", issue.title);
  // Nobody sees what was learned from a draft, and whoever has read a summary does not get it again.
  if (isPublished && published === undefined && issue.status !== null) yield* Following.tellSummary(issue);
});

export const removeIssue = Effect.fn("Network.removeIssue")(function* (id: NetworkIssueId) {
  const writer = yield* Writer;
  const { title } = yield* asked(
    first(writer.delete(networkIssues).where(eq(networkIssues.id, id)).returning({ title: networkIssues.title })),
  );
  yield* log("RecordDeleted", title);
});

/** Where a part of a list of issues begins, with what began last first. */
const from = (before: NetworkIssueId | undefined) =>
  before === undefined
    ? {}
    : {
        RAW: ({ id, startsAt }: typeof networkIssues) =>
          isAfter(
            { id, at: startsAt },
            { table: networkIssues, id: networkIssues.id, at: networkIssues.startsAt },
            before,
          ),
      };
const latestFirst = { startsAt: "desc", id: "desc" } as const;

/** Where an issue stands, as `phaseOf` has it for those who read of it. */
const stageOf = ({ endsAt, startsAt, status }: typeof networkIssues, now: DateTime.Utc) =>
  sql<IssueStage>`case when ${isNull(status)} then 'draft'
    when ${or(eq(status, "resolved"), and(eq(status, "scheduled"), lte(endsAt, now)))} then 'over'
    when ${gt(startsAt, now)} then 'planned' else 'current' end`;

/** How many were told of an issue by mail, by that of its updates which went to most of them. */
const reachOf = (issueId: SQLWrapper) =>
  sql`(select coalesce(max(${issueUpdates.mailed}), 0) from ${issueUpdates} where ${issueUpdates.issueId} = ${issueId})`.mapWith(
    Number,
  );

/** The issues for staff, also those that nobody else sees yet. */
export const issueRecords = Effect.fn("Network.issueRecords")(function* (filter: NetworkIssueFilter) {
  const { read } = yield* Database;
  const { now, settings } = yield* Office;
  const { before, kind, search, serverId, stage } = filter;
  const zone = DateTime.zoneToString(settings.timeZone);
  const found = yield* read.query.networkIssues.findMany({
    limit: size + 1,
    where: {
      ...(kind === undefined ? {} : { kind }),
      ...(serverId === undefined ? {} : { serverId }),
      AND: [
        from(before),
        {
          RAW: (issue) =>
            given(
              and(
                stage === undefined ? undefined : eq(stageOf(issue, now), stage),
                matching(search, inAnyLanguage(issue.title)),
                filter.from === undefined && filter.until === undefined
                  ? undefined
                  : within(issue.startsAt, { ...filter, zone }),
              ),
            ),
        },
      ],
    },
    extras: { stage: (issue) => stageOf(issue, now), mailed: (issue) => reachOf(issue.id) },
    with: { server: { columns: { name: true } } },
    orderBy: latestFirst,
  });
  return pageOf(Array.map(found, ({ server, ...issue }) => ({ ...issue, server: server?.name ?? null })));
});

const noIssues: IssueCounts = { current: 0, planned: 0, over: 0, draft: 0 };

/** How many issues there are in each stage. */
export const issueCounts = Effect.gen(function* () {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const stages = read
    .$with("stages")
    .as(read.select({ stage: stageOf(networkIssues, now).as("stage") }).from(networkIssues));
  const counted = yield* read
    .with(stages)
    .select({ stage: stages.stage, number: count() })
    .from(stages)
    .groupBy(stages.stage);
  return Array.reduce(counted, noIssues, (all, { number, stage }): IssueCounts => ({ ...all, [stage]: number }));
}).pipe(Effect.withSpan("Network.issueCounts"));

/** So many are told of on the page of a server. */
const latest = 10;

/** What is and was wrong with a server, and what is planned there, as far as it was told of. */
export const issuesOf = Effect.fn("Network.issuesOf")(function* (serverId: ServerId) {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const found = yield* read.query.networkIssues.findMany({
    where: { serverId, status: { isNotNull: true } },
    limit: latest,
    orderBy: latestFirst,
  });
  return Array.filterMap(found, ({ status, ...issue }) =>
    Predicate.isNull(status)
      ? Result.failVoid
      : Result.succeed({
          ...Struct.pick(issue, ["id", "title", "kind", "startsAt", "endsAt"]),
          phase: phaseOf({ ...issue, status }, now),
        }),
  );
});

const byStaff = { admin: { columns: { name: true } } } as const;
const withAll = {
  updates: { orderBy: { id: "desc" }, with: byStaff },
  summary: { with: byStaff },
} as const;

/** So many of the failures and of the tickets are named. */
const shownBeside = 10;

/** What else happened with the services on a server at a time, as far as whoever asks may know it. */
const meanwhile = Effect.fnUntraced(function* (serverId: ServerId, begin: DateTime.Utc, end: DateTime.Utc | null) {
  const { read } = yield* Database;
  const { permissions } = yield* self;
  const createdAt = { gte: begin, ...(Predicate.isNull(end) ? {} : { lte: end }) };
  const opened = grants(permissions, "support")
    ? yield* read.query.tickets.findMany({
        columns: { id: true, number: true, subject: true },
        with: { state: true },
        where: { createdAt, service: { serverId } },
        orderBy: { id: "desc" },
        limit: shownBeside,
      })
    : [];
  return {
    failures: grants(permissions, "logs") ? yield* Failures.givenUpAt(serverId, createdAt, shownBeside) : [],
    tickets: Array.map(opened, ({ state: status, ...ticket }) => ({ ...ticket, status })),
  };
});

const noMails: NetworkIssueDetail["mails"] = { ordered: 0, sent: 0, returned: 0, failed: 0 };

/** What became of the mails that name an issue or one of its updates, as far as they are kept. */
const outcomes = Effect.fnUntraced(function* (names: ReadonlyArray<string>) {
  const { read } = yield* Database;
  const mails = read
    .$with("mails")
    .as(read.selectDistinct({ id: emailLogs.mailId }).from(emailLogs).where(naming(emailLogs.names, names)));
  const states = read
    .$with("states")
    .as(read.select({ state: (yield* Receipts.outcomeOf(mails.id)).as("state") }).from(mails));
  const counted = yield* read
    .with(mails, states)
    .select({ state: states.state, number: count() })
    .from(states)
    .groupBy(states.state);
  return Array.reduce(counted, noMails, (all, { number, state }): typeof noMails => ({ ...all, [state]: number }));
});

/** An issue with all that was told of it, for staff, and with what else happened at that time. */
export const issueRecord = Effect.fn("Network.issueRecord")(function* (id: NetworkIssueId) {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const { server, summary, updates, ...issue } = yield* asked(
    read.query.networkIssues.findFirst({
      where: { id },
      extras: { stage: (one) => stageOf(one, now) },
      with: {
        ...withAll,
        server: { columns: { id: true, name: true }, with: health },
      },
    }),
  );
  return {
    ...issue,
    server: Predicate.isNull(server) ? null : { id: server.id, name: server.name, answers: healthOf(server).answers },
    updates: Array.map(updates, ({ admin, ...update }) => ({ ...update, author: admin?.name ?? null })),
    summary: Predicate.isNull(summary) ? null : { ...summary, author: summary.admin?.name ?? null },
    mails: yield* outcomes([id, ...Array.map(updates, Struct.get("id"))]),
    ...(Predicate.isNull(server)
      ? { failures: [], tickets: [] }
      : yield* meanwhile(server.id, issue.startsAt, issue.stage === "over" ? issue.endsAt : null)),
  } satisfies NetworkIssueDetail;
});

const withServer = { server: { columns: { publicName: true } } } as const;
type Named = { readonly publicName: string } | null;
type Issue = typeof networkIssues.$inferSelect & { readonly server: Named };

/** What customers call a server, if they know it at all. */
const publicNameOf = (server: Named) =>
  Predicate.isNull(server) || server.publicName === "" ? null : server.publicName;

/** The services of a reader on a server. Whoever is not signed in has none, and whoever may not know them does not learn of them. */
const ownServices = Effect.fnUntraced(function* ({ customer }: Reader) {
  const { read } = yield* Database;
  const found =
    customer?.seesServices === true
      ? yield* read.query.services.findMany({
          where: { customerId: customer.id, status: { in: [...LiveServiceStatus.literals] } },
          columns: { ...ofService.columns, serverId: true },
          with: ofService.with,
          orderBy: { id: "asc" },
        })
      : [];
  return (server: ServerId | null) =>
    Predicate.isNull(server)
      ? []
      : pipe(
          found,
          Array.filter(({ serverId }) => serverId === server),
          Array.map(serviceName),
        );
});

/** Makes of issues what a reader sees of them. There is nothing to see of a draft. */
const viewing = Effect.fnUntraced(function* (reader: Reader) {
  const inLanguage = yield* reading(reader.language);
  const servicesOn = yield* ownServices(reader);
  const { now } = yield* Office;
  return ({ endsAt, id, kind, server, serverId, startsAt, status, title }: Issue) =>
    Predicate.isNull(status)
      ? Option.none()
      : Option.some({
          id,
          title: inLanguage(title),
          kind,
          phase: phaseOf({ endsAt, startsAt, status }, now),
          status,
          server: publicNameOf(server),
          startsAt,
          endsAt,
          services: servicesOn(serverId),
        });
});

/** Lets a reader see the state of the network, if it is for them. */
const admit = (reader: Reader) =>
  Effect.flatMap(Office, ({ settings }) => Effect.fromResult(admission(settings.networkReaders, reader)));

const unresolved: ReadonlyArray<IssueStatus> = ["reported", "investigating", "identified", "in_progress", "scheduled"];

/** What is wrong now or planned, whoever may know it, and whether it is about a server. What begins first comes first. */
const unfinished = Effect.fnUntraced(function* (reader: Reader) {
  const { read } = yield* Database;
  const viewed = yield* viewing(reader);
  const found = yield* read.query.networkIssues.findMany({
    where: { status: { in: [...unresolved] } },
    orderBy: { startsAt: "asc", id: "asc" },
    with: withServer,
  });
  return pipe(
    Array.map(found, (one) =>
      Option.map(viewed(one), (view) => ({ view, isOnServer: Predicate.isNotNull(one.serverId) })),
    ),
    Array.getSomes,
    // Planned work ends by itself.
    Array.filter(({ view }) => view.phase !== "over"),
  );
});
const open = (reader: Reader) => Effect.map(unfinished(reader), Array.map(Struct.get("view")));

/** The same for those who may know the state of the network. */
export const openIssues = Effect.fn("Network.openIssues")(function* (reader: Reader) {
  yield* admit(reader);
  return yield* open(reader);
});

/** How many of the issues that are over stand on a page. */
const pastShown = 10;

/** What is over, for those who may know it. What began last comes first. */
export const pastIssues = Effect.fn("Network.pastIssues")(function* (reader: Reader, before?: NetworkIssueId) {
  yield* admit(reader);
  const { read } = yield* Database;
  const { now } = yield* Office;
  const found = yield* read.query.networkIssues.findMany({
    limit: pastShown + 1,
    where: { ...from(before), OR: [{ status: "resolved" }, { status: "scheduled", endsAt: { lte: now } }] },
    orderBy: latestFirst,
    with: withServer,
  });
  const { entries, isLast } = pageOf(found, pastShown);
  return { isLast, entries: Array.getSomes(Array.map(entries, yield* viewing(reader))) };
});

/** What is wrong with the servers of the services of the account, or will be. */
export const issuesOfServices = Effect.fn("Network.issuesOfServices")(function* (language: Language) {
  const { customer } = yield* Account;
  const issues = yield* open({ language, customer: { id: customer.id, seesServices: true } });
  return Array.filter(issues, ({ services }) => Array.isReadonlyArrayNonEmpty(services));
});

/** An issue with all that is told of it. Whoever has a service there sees it in any case. */
export const issue = Effect.fn("Network.issue")(function* (id: NetworkIssueId, reader: Reader) {
  const { read } = yield* Database;
  const found = yield* read.query.networkIssues.findFirst({
    where: { id },
    with: { ...withAll, server: { columns: { publicName: true }, with: health } },
  });
  const view = Option.flatMap(Option.fromUndefinedOr(found), yield* viewing(reader));
  if (!Option.exists(view, ({ services }) => Array.isReadonlyArrayNonEmpty(services))) yield* admit(reader);
  const { nextAt, parts, server, summary, updates } = yield* asked(Effect.succeed(found));
  const inLanguage = yield* reading(reader.language);
  return {
    ...(yield* asked(Effect.succeed(Option.getOrUndefined(view)))),
    parts,
    nextAt,
    answers: Predicate.isNull(server) ? [] : healthOf(server).answers,
    updates: Array.map(updates, ({ body, postedAt, status, id: updateId }) => ({
      id: updateId,
      status,
      body: inLanguage(body),
      postedAt,
    })),
    summary:
      summary?.publishedAt == null
        ? null
        : {
            body: inLanguage(summary.body),
            measures: Array.map(summary.measures, ({ name, ...measure }) => ({ ...measure, name: inLanguage(name) })),
            publishedAt: summary.publishedAt,
            author: summary.admin?.name ?? null,
          },
  };
});

/** What was told last of the latest issues, for programs. */
export const news = Effect.fn("Network.news")(function* (reader: Reader) {
  yield* admit(reader);
  const { read } = yield* Database;
  const inLanguage = yield* reading(reader.language);
  const found = yield* read.query.networkIssues.findMany({
    limit: size,
    where: { status: { isNotNull: true } },
    columns: { id: true, title: true, updatedAt: true },
    orderBy: latestFirst,
    with: { updates: { columns: { status: true, body: true }, orderBy: { id: "desc" }, limit: 1 } },
  });
  return Array.flatMap(found, ({ id, title, updatedAt, updates }) =>
    Array.map(updates, ({ body, status }) => ({
      id,
      title: inLanguage(title),
      status,
      body: inLanguage(body),
      updatedAt,
    })),
  );
});

/** For how many days work that is over stays in a calendar. */
const daysKept = 90;

/** The work that is planned, and that of the last months, with what was told of it last. */
export const maintenance = Effect.fn("Network.maintenance")(function* (reader: Reader, only?: NetworkIssueId) {
  yield* admit(reader);
  const { read } = yield* Database;
  const { now } = yield* Office;
  const inLanguage = yield* reading(reader.language);
  const found = yield* read.query.networkIssues.findMany({
    where: {
      ...(only === undefined ? {} : { id: only }),
      kind: "maintenance",
      status: { isNotNull: true },
      startsAt: { gt: DateTime.subtract(now, { days: daysKept }) },
    },
    orderBy: { startsAt: "asc", id: "asc" },
    with: { ...withServer, updates: { columns: { body: true }, orderBy: { id: "desc" }, limit: 1 } },
  });
  return Array.map(found, ({ endsAt, id, server, startsAt, title, updatedAt, updates }) => ({
    id,
    title: inLanguage(title),
    body: Option.match(Array.head(updates), { onNone: () => "", onSome: ({ body }) => inLanguage(body).text }),
    server: publicNameOf(server),
    startsAt,
    endsAt,
    updatedAt,
  }));
});

/** For staff, the work that customers read of and that is planned between two moments. What was called off before it began takes no time. */
export const plannedWork = Effect.fn("Network.plannedWork")(function* ({
  from: begin,
  until,
}: {
  readonly from: DateTime.Utc;
  readonly until: DateTime.Utc;
}) {
  const { read } = yield* Database;
  return yield* read.query.networkIssues.findMany({
    columns: { id: true, title: true, startsAt: true, endsAt: true },
    where: {
      kind: "maintenance",
      status: { isNotNull: true },
      startsAt: { lt: until },
      OR: [{ endsAt: { gt: begin } }, { endsAt: { isNull: true }, startsAt: { gte: begin } }],
      RAW: ({ endsAt, startsAt }) => sql`${endsAt} is distinct from ${startsAt}`,
    },
    orderBy: { startsAt: "asc", id: "asc" },
  });
});

/** What was told of a server in the last days, and what is still wrong with it. */
const lately = (now: DateTime.Utc) => ({
  columns: { kind: true, startsAt: true, endsAt: true, status: true } as const,
  where: {
    status: { isNotNull: true } as const,
    startsAt: { lte: now },
    OR: [
      { status: { in: [...unresolved] } },
      // The first of the days may have begun up to a day earlier where the reader is.
      { endsAt: { gt: DateTime.subtract(now, { days: daysShown + 1 }) } },
    ],
  },
  orderBy: { startsAt: "asc", id: "asc" } as const,
});

const disturbancesIn = (
  issues: ReadonlyArray<Pick<Issue, "endsAt" | "kind" | "startsAt" | "status">>,
  now: DateTime.Utc,
): ReadonlyArray<Disturbance> =>
  Array.filterMap(issues, ({ endsAt, kind, startsAt, status }) =>
    Predicate.isNull(status)
      ? Result.failVoid
      : Result.succeed({
          kind,
          startsAt,
          // Until it is over, an end is only what somebody expects.
          endsAt: phaseOf({ endsAt, startsAt, status }, now) === "over" ? endsAt : null,
        }),
  );

/** The servers that customers know by a name, how they are, and how they were in the last days. */
export const serverList = Effect.fn("Network.serverList")(function* (reader: Reader) {
  yield* admit(reader);
  const { read } = yield* Database;
  const { now } = yield* Office;
  const servicesOn = yield* ownServices(reader);
  const found = yield* read.query.servers.findMany({
    where: { publicName: { ne: "" } },
    columns: { id: true, publicName: true },
    with: { ...health, issues: lately(now) },
    orderBy: { publicName: "asc", id: "asc" },
  });
  return Array.map(found, ({ id, issues, publicName, ...server }) => ({
    id,
    name: publicName,
    ...healthOf(server),
    services: servicesOn(id),
    disturbances: disturbancesIn(issues, now),
  }));
});

/** How all servers were in the last days, for staff. */
export const disturbedServers = Effect.gen(function* () {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const found = yield* read.query.servers.findMany({
    columns: { id: true, name: true },
    with: { issues: lately(now) },
    orderBy: { name: "asc", id: "asc" },
  });
  return Array.map(found, ({ issues, ...server }) => ({ ...server, disturbances: disturbancesIn(issues, now) }));
}).pipe(Effect.withSpan("Network.disturbedServers"));

/** How many days ahead every page tells of what is planned. */
const daysNoticed = 7;

/**
 * What every page tells a reader about the network. What has no server is for all who may know the state of it, and
 * what has one for those who have a service there. Visitors learn of all of it. What began first comes first.
 */
export const notices = Effect.fn("Network.notices")(function* (reader: Reader) {
  const { now, settings } = yield* Office;
  const isAdmitted = Result.isSuccess(admission(settings.networkReaders, reader));
  const end = DateTime.add(now, { days: daysNoticed });
  return pipe(
    yield* unfinished(reader),
    Array.filter(
      ({ isOnServer, view: { services, startsAt } }) =>
        DateTime.isLessThan(startsAt, end) &&
        (Array.isReadonlyArrayNonEmpty(services) || (isAdmitted && (Predicate.isNull(reader.customer) || !isOnServer))),
    ),
    Array.map(({ view }) => Struct.pick(view, ["id", "title", "kind", "phase", "startsAt", "services"])),
  );
});
