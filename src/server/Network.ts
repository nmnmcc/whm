/**
 * The state of the network: what is wrong, what is planned, and how the
 * servers are. The operator decides who sees it. What the services of a
 * customer suffer from is told to them in any case.
 */
import { eq } from "drizzle-orm";
import { Array, DateTime, Effect, pipe, Predicate, Result, Struct } from "effect";

import type { Activity } from "#domain/Activity";
import { type NetworkIssueInput, phaseOf } from "#domain/Content";
import type { CustomerId, NetworkIssueId, ServerId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import { pageOf, size } from "#domain/Page";
import type { Translated } from "#domain/Translated";
import { LiveServiceStatus } from "#domain/Vocabulary";

import { Database, Writer } from "./database/Database.ts";
import { isAfter } from "./database/Paging.ts";
import { networkIssues } from "./database/schema/index.ts";
import { Account, asked, audit, first, known, Office, officeWording } from "./Operation.ts";
import { admission, type Reader, reading } from "./Readers.ts";
import { health, healthOf } from "./Servers.ts";

const log = Effect.fnUntraced(function* (change: "RecordDeleted" | "RecordSaved", title: Translated) {
  const { translate } = yield* officeWording;
  yield* audit({ _tag: change, record: "networkIssue", name: translate(title) } satisfies Activity);
});

export const addIssue = Effect.fn("Network.addIssue")(function* (input: NetworkIssueInput) {
  const writer = yield* Writer;
  const { id } = yield* known(first(writer.insert(networkIssues).values(input).returning({ id: networkIssues.id })));
  yield* log("RecordSaved", input.title);
  return id;
});

export const editIssue = Effect.fn("Network.editIssue")(function* (id: NetworkIssueId, input: NetworkIssueInput) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  yield* asked(
    first(
      writer
        .update(networkIssues)
        .set({ ...input, updatedAt: now })
        .where(eq(networkIssues.id, id))
        .returning({ id: networkIssues.id }),
    ),
  );
  yield* log("RecordSaved", input.title);
});

export const removeIssue = Effect.fn("Network.removeIssue")(function* (id: NetworkIssueId) {
  const writer = yield* Writer;
  const { title } = yield* asked(
    first(writer.delete(networkIssues).where(eq(networkIssues.id, id)).returning({ title: networkIssues.title })),
  );
  yield* log("RecordDeleted", title);
});

const withServer = { server: { columns: { publicName: true } } } as const;

/** The troubles of the network and the work on it, for staff. What begins last comes first. */
export const issueRecords = Effect.fn("Network.issueRecords")(function* (before?: NetworkIssueId) {
  const { read } = yield* Database;
  const found = yield* read.query.networkIssues.findMany({
    limit: size + 1,
    where:
      before === undefined
        ? {}
        : {
            RAW: ({ id, startsAt }) =>
              isAfter(
                { id, at: startsAt },
                { table: networkIssues, id: networkIssues.id, at: networkIssues.startsAt },
                before,
              ),
          },
    orderBy: { startsAt: "desc", id: "desc" },
    with: withServer,
  });
  return pageOf(found);
});

/** So many are told of on the page of a server. */
const latest = 10;

/** What is and was wrong with a server, and what is planned there. */
export const issuesOf = Effect.fn("Network.issuesOf")(function* (serverId: ServerId) {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const found = yield* read.query.networkIssues.findMany({
    where: { serverId },
    limit: latest,
    orderBy: { startsAt: "desc", id: "desc" },
  });
  return Array.map(found, (issue) => ({
    ...Struct.pick(issue, ["id", "title", "kind", "startsAt", "endsAt"]),
    phase: phaseOf(issue, now),
  }));
});

type Issue = typeof networkIssues.$inferSelect & { readonly server: { readonly publicName: string } | null };

const issueView = Effect.fnUntraced(function* (language: Language) {
  const inLanguage = yield* reading(language);
  const { now } = yield* Office;
  return ({ body, server, title, ...issue }: Issue) => ({
    ...Struct.omit(issue, ["serverId"]),
    phase: phaseOf(issue, now),
    title: inLanguage(title),
    body: inLanguage(body),
    server: Predicate.isNull(server) || server.publicName === "" ? null : server.publicName,
  });
});

/** Lets a reader see the state of the network, if it is for them. */
const admit = (reader: Reader) =>
  Effect.flatMap(Office, ({ settings }) => Effect.fromResult(admission(settings.networkReaders, reader)));

/** The same for those who may read it, also what is resolved by now. */
export const issueList = Effect.fn("Network.issueList")(function* (reader: Reader, before?: NetworkIssueId) {
  yield* admit(reader);
  const { entries, isLast } = yield* issueRecords(before);
  return { isLast, entries: Array.map(entries, yield* issueView(reader.language)) };
});

/** The servers that customers know by a name, as soon as something is known of how they are. */
export const serverList = Effect.fn("Network.serverList")(function* (reader: Reader) {
  yield* admit(reader);
  const { read } = yield* Database;
  const found = yield* read.query.servers.findMany({
    where: { publicName: { ne: "" } },
    columns: { id: true, publicName: true },
    with: health,
    orderBy: { publicName: "asc", id: "asc" },
  });
  return pipe(
    found,
    Array.map(({ id, publicName, ...server }) => ({ id, name: publicName, ...healthOf(server) })),
    Array.filter(({ answers, vitals }) => answers.length > 0 || vitals !== null),
  );
});

/** What is wrong with the servers of the services of a customer, or will be. */
const affecting = Effect.fnUntraced(function* (customerId: CustomerId, language: Language) {
  const { read } = yield* Database;
  const own = { customerId, status: { in: [...LiveServiceStatus.literals] } };
  const found = yield* read.query.networkIssues.findMany({
    where: { status: { ne: "resolved" }, server: { services: own } },
    orderBy: { startsAt: "asc", id: "asc" },
    with: { server: { columns: { publicName: true }, with: { services: { where: own, columns: { id: true } } } } },
  });
  const viewOf = yield* issueView(language);
  return pipe(
    found,
    Array.map((issue) => ({ ...viewOf(issue), services: Array.map(issue.server?.services ?? [], Struct.get("id")) })),
    Array.filter(({ phase }) => phase !== "over"),
  );
});

/** What is wrong with the servers of the services of the account, or will be. */
export const issuesOfServices = Effect.fn("Network.issuesOfServices")(function* (language: Language) {
  const { customer } = yield* Account;
  return yield* affecting(customer.id, language);
});

/** What concerns everyone who may know the state of the network: for customers what has no server, for visitors all. */
const common = Effect.fnUntraced(function* ({ customer, language }: Reader) {
  const { read } = yield* Database;
  const found = yield* read.query.networkIssues.findMany({
    where: { status: { ne: "resolved" }, ...(Predicate.isNull(customer) ? {} : { serverId: { isNull: true } }) },
    with: withServer,
  });
  const viewOf = yield* issueView(language);
  return Array.map(found, (issue) => ({ ...viewOf(issue), services: [] }));
});

/** How many days ahead every page tells of what is planned. */
const daysAhead = 7;

/** What every page tells a reader about the network, which is nothing if it is not for them. What began first comes first. */
export const notices = Effect.fn("Network.notices")(function* (reader: Reader) {
  const { now, settings } = yield* Office;
  const { customer, language } = reader;
  const own = Predicate.isNotNull(customer) && customer.seesServices ? yield* affecting(customer.id, language) : [];
  const others = Result.isSuccess(admission(settings.networkReaders, reader)) ? yield* common(reader) : [];
  const end = DateTime.add(now, { days: daysAhead });
  return pipe(
    [...own, ...others],
    Array.filter(({ phase, startsAt }) => phase !== "over" && DateTime.isLessThan(startsAt, end)),
    Array.map(Struct.pick(["id", "title", "kind", "phase", "startsAt", "services"])),
    Array.sortWith(({ startsAt }) => startsAt, DateTime.Order),
  );
});
