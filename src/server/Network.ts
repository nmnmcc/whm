/**
 * The state of the network: what is wrong, what is planned, and how the
 * servers are. The operator decides who sees it. What the services of a
 * customer suffer from is told to them in any case.
 */
import { and, eq, isNotNull, sql } from "drizzle-orm";
import { Array, DateTime, Effect, Option, pipe, Predicate, Result, Struct } from "effect";

import type { Activity } from "#domain/Activity";
import { daysShown } from "#domain/Availability";
import * as CalendarDate from "#domain/CalendarDate";
import { daysAhead } from "#domain/Following";
import type { NetworkIssueId, ServerId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import {
  type IssueSummaryInput,
  type IssueUpdateInput,
  type NetworkIssueEdit,
  type NetworkIssueInput,
  phaseOf,
} from "#domain/NetworkIssues";
import { pageOf, size } from "#domain/Page";
import type { Translated } from "#domain/Translated";
import { type IssueStatus, LiveServiceStatus } from "#domain/Vocabulary";

import { actingAdmin } from "./Actor.ts";
import { Database, Writer } from "./database/Database.ts";
import { isAfter } from "./database/Paging.ts";
import { issueSummaries, issueUpdates, networkIssues } from "./database/schema/index.ts";
import * as Following from "./Following.ts";
import { refuse } from "./Ledger.ts";
import { Account, asked, audit, first, known, Office, officeWording } from "./Operation.ts";
import { admission, type Reader, reading } from "./Readers.ts";
import { ofService, serviceName } from "./Reference.ts";
import { health, healthOf } from "./Servers.ts";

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
  if (input.isMailed) yield* Following.tellOf(issue, { _tag: "IssueTold", updateId: update.id });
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

/** All issues for staff, also those that nobody else sees yet. */
export const issueRecords = Effect.fn("Network.issueRecords")(function* (before?: NetworkIssueId) {
  const { read } = yield* Database;
  const found = yield* read.query.networkIssues.findMany({
    limit: size + 1,
    where: from(before),
    orderBy: latestFirst,
  });
  return pageOf(found);
});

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

/** An issue with all that was told of it, for staff. */
export const issueRecord = Effect.fn("Network.issueRecord")(function* (id: NetworkIssueId) {
  const { read } = yield* Database;
  const { summary, updates, ...issue } = yield* asked(
    read.query.networkIssues.findFirst({ where: { id }, with: withAll }),
  );
  return {
    ...issue,
    updates: Array.map(updates, ({ admin, ...update }) => ({ ...update, author: admin?.name ?? null })),
    summary: Predicate.isNull(summary) ? null : { ...summary, author: summary.admin?.name ?? null },
  };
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

/** The servers that customers know by a name, how they are, and how they were in the last days. */
export const serverList = Effect.fn("Network.serverList")(function* (reader: Reader) {
  yield* admit(reader);
  const { read } = yield* Database;
  const { now } = yield* Office;
  const servicesOn = yield* ownServices(reader);
  const found = yield* read.query.servers.findMany({
    where: { publicName: { ne: "" } },
    columns: { id: true, publicName: true },
    with: {
      ...health,
      issues: {
        columns: { kind: true, startsAt: true, endsAt: true, status: true },
        where: {
          status: { isNotNull: true },
          startsAt: { lte: now },
          OR: [
            { status: { in: [...unresolved] } },
            // The first of the days may have begun up to a day earlier where the reader is.
            { endsAt: { gt: DateTime.subtract(now, { days: daysShown + 1 }) } },
          ],
        },
        orderBy: { startsAt: "asc", id: "asc" },
      },
    },
    orderBy: { publicName: "asc", id: "asc" },
  });
  return Array.map(found, ({ id, issues, publicName, ...server }) => ({
    id,
    name: publicName,
    ...healthOf(server),
    services: servicesOn(id),
    disturbances: Array.filterMap(issues, ({ endsAt, kind, startsAt, status }) =>
      Predicate.isNull(status)
        ? Result.failVoid
        : Result.succeed({
            kind,
            startsAt,
            // Until it is over, an end is only what somebody expects.
            endsAt: phaseOf({ endsAt, startsAt, status }, now) === "over" ? endsAt : null,
          }),
    ),
  }));
});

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
