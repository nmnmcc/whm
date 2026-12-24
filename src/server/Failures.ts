/** What wsctl could not do and staff have to look at: they are told by mail, and have it done again or do without. */
import { and, eq, sql, type SQLWrapper } from "drizzle-orm";
import { Array, DateTime, Effect, Option, String, Struct } from "effect";

import type { FailureId, ServerId, ServiceId } from "#domain/Ids";
import { matterOf, type Job, type Task, taskOf } from "#domain/Job";
import type { FailureEntry, FailureFilter, RetryInput } from "#domain/Logs";
import type { Matter } from "#domain/Matter";
import type { GatewayName } from "#domain/Modules";
import { MoneyMoved } from "#domain/MoneyMoved";
import { pageOf, size } from "#domain/Page";
import type { FailedSetup } from "#domain/Services";
import { isHandWork } from "#domain/Todos";
import { Trouble } from "#domain/Trouble";

import { Database, Writer } from "./database/Database.ts";
import { holderOf } from "./database/Holders.ts";
import * as tables from "./database/schema/index.ts";
import { after, containing, given, naming } from "./database/Search.ts";
import * as DomainWork from "./DomainWork.ts";
import { Jobs, mailStaff } from "./Jobs.ts";
import * as JobStore from "./JobStore.ts";
import { inLog } from "./Logs.ts";
import { asked, audit, first } from "./Operation.ts";

const { customers, failures, moduleLogs, services } = tables;

const nameOfPayment = (gateway: string, reference: string) => `${gateway}/Paid/${reference}`;

/** What tells money that has moved from any other. A dispute moves some each time that it is decided. */
const nameOfMoved = (gateway: GatewayName, event: MoneyMoved) =>
  MoneyMoved.match(event, {
    Paid: ({ reference }) => nameOfPayment(gateway, reference),
    Refunded: ({ reference }) => `${gateway}/Refunded/${reference}`,
    Disputed: ({ reference, state }) => `${gateway}/Disputed/${state}/${reference}`,
  });

/** Whether a payment has arrived that is not booked. */
export const isUnbooked = Effect.fn("Failures.isUnbooked")(function* (gateway: string, reference: string) {
  const { read } = yield* Database;
  return (yield* read.$count(failures, eq(failures.moved, nameOfPayment(gateway, reference)))) > 0;
});

/** Whose account it is that a job is about, as the job names the service or the invoice alone. */
const accountOf = Effect.fnUntraced(function* ({ id }: Matter) {
  const { read } = yield* Database;
  const found = yield* read
    .select({ id: customers.id })
    .from(customers)
    .where(sql`${customers.id} = ${holderOf(sql`${id}::uuid`)}`);
  return Array.map(found, Struct.get("id"));
});

/**
 * Writes down a job that came to nothing, and what it was about in a word that staff know it by. Answers with its ID, or
 * with nothing if it is about money that is written down already.
 */
export const record = Effect.fn("Failures.record")(function* (job: Job, subject: string, trouble: Trouble) {
  const writer = yield* Writer;
  const { job: sealed, names } = yield* JobStore.seal(job);
  const matter = matterOf(job);
  const moved = job._tag === "Book" ? nameOfMoved(job.gateway, job.event) : null;
  const written = yield* first(
    writer
      .insert(failures)
      .values({
        job: sealed,
        names: Array.union(names, matter === null ? [] : yield* accountOf(matter)),
        task: taskOf(job),
        matter,
        subject,
        moved,
        trouble,
      })
      .onConflictDoNothing({ target: failures.moved })
      .returning({ id: failures.id }),
  );
  if (written === undefined) return undefined;
  const { id } = written;
  // A mail about mail that cannot be sent would not be sent either.
  if (job._tag !== "Mail") yield* mailStaff({ _tag: "StaffFailure", failureId: id });
  return id;
});

const shown = { id: true, task: true, subject: true, matter: true, trouble: true, createdAt: true } as const;

/** What could not be done for some records, the latest first. Reading it never opens a sealed job. */
export const about = Effect.fn("Failures.about")(function* (ids: ReadonlyArray<string>) {
  const { read } = yield* Database;
  const found: ReadonlyArray<FailureEntry> = yield* read.query.failures.findMany({
    columns: shown,
    where: { RAW: ({ names }) => naming(names, ids) },
    orderBy: { id: "desc" },
  });
  return found;
});

/** Whether something that was given up is the setting up of a service. */
export const isSetup = ({ matter, task }: Pick<typeof failures, "matter" | "task">, id: SQLWrapper | ServiceId) =>
  sql`(${matter} ->> 'id' = ${id}::text and ${task} in ('"create"'::jsonb, '"createSilently"'::jsonb))`;

/** So many attempts are shown with a service. The log of calls has all of them. */
const shownAttempts = 5;

/**
 * Why a service is not set up although that was tried, and how the last attempts went. Nothing, if it was not tried, or
 * somebody has had it done again or does without it.
 */
export const setupOf = Effect.fn("Failures.setupOf")(function* (id: ServiceId) {
  const { read } = yield* Database;
  const failure = yield* read.query.failures.findFirst({
    columns: { trouble: true, createdAt: true },
    where: { RAW: (each) => isSetup(each, id) },
    orderBy: { id: "desc" },
  });
  if (failure === undefined) return null;
  const isAttempt = ({ action, failed, names }: Pick<typeof moduleLogs, "action" | "failed" | "names">) =>
    sql`(${naming(names, [id])} and ${failed} and ${action} = 'create')`;
  const attempts = yield* read.$count(moduleLogs, isAttempt(moduleLogs));
  const found = yield* read.query.moduleLogs.findMany({
    columns: { id: true, matters: true, response: true, took: true, createdAt: true },
    where: { RAW: isAttempt },
    orderBy: { id: "desc" },
    limit: shownAttempts,
  });
  const servers = yield* read.query.servers.findMany({
    columns: { id: true, name: true },
    where: {
      id: {
        in: Array.flatMap(found, ({ matters }) =>
          Array.flatMap(matters, (matter) => (matter._tag === "Server" ? [matter.id] : [])),
        ),
      },
    },
  });
  const latest = Array.map(found, ({ matters, response, ...attempt }) => ({
    ...attempt,
    server: Array.findFirst(servers, (server) => Array.some(matters, (matter) => matter.id === server.id)).pipe(
      Option.getOrNull,
    ),
    detail: String.replace(/^[A-Z][a-z]+: /, "")(response),
  }));
  // Somebody may have tried it by hand after the job was given up.
  const last = Array.findFirst(latest, ({ createdAt }) => DateTime.isGreaterThan(createdAt, failure.createdAt)).pipe(
    Option.getOrUndefined,
  );
  return {
    trouble: last === undefined ? failure.trouble : Trouble.cases.Elsewhere.make({ detail: last.detail }),
    triedAt: (last ?? failure).createdAt,
    attempts,
    latest,
  } satisfies FailedSetup;
});

/** Whether a service that could not be set up was to be set up without a mail to the customer. */
export const isSilent = Effect.fn("Failures.isSilent")(function* (id: ServiceId) {
  const { read } = yield* Database;
  const failure = yield* read.query.failures.findFirst({
    columns: { task: true },
    where: { RAW: (each) => isSetup(each, id) },
    orderBy: { id: "desc" },
  });
  return failure?.task === "createSilently";
});

/** Forgets that services could not be set up, as they do not wait for it any more. */
export const settleSetup = Effect.fn("Failures.settleSetup")(function* (ids: ReadonlyArray<ServiceId>) {
  const writer = yield* Writer;
  yield* Effect.forEach(ids, (id) => writer.delete(failures).where(isSetup(failures, id)), { discard: true });
});

/** Forgets that a task of wsctl itself came to nothing, as it has been done since. */
export const settle = Effect.fn("Failures.settle")(function* (task: Task) {
  const writer = yield* Writer;
  yield* writer.delete(failures).where(eq(failures.task, task));
});

/** Whether a job is for a service at a server, or asks the server itself. */
const isFor = (matter: typeof failures.matter, serverId: ServerId) =>
  sql`(${matter} ->> 'id' = ${serverId}::text or exists (
    select from ${services} where ${services.id}::text = ${matter} ->> 'id' and ${services.serverId} = ${serverId}))`;

/** The jobs that were given up, the latest first. */
export const list = Effect.fn("Failures.list")(function* (filter: FailureFilter) {
  const { read } = yield* Database;
  const { search, serverId } = filter;
  const isMeant = yield* inLog(filter);
  const found = yield* read.query.failures.findMany({
    columns: shown,
    where: {
      id: after(filter.before),
      ...(search === undefined || search === "" ? {} : { subject: { ilike: containing(search) } }),
      RAW: (failure) =>
        given(and(isMeant(failure), serverId === undefined ? undefined : isFor(failure.matter, serverId))),
    },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  return pageOf<FailureEntry>(found);
});

/** Takes a job off the list. */
const take = Effect.fnUntraced(function* (id: FailureId) {
  const writer = yield* Writer;
  return yield* asked(first(writer.delete(failures).where(eq(failures.id, id)).returning()));
});

/** Has a job done again that was given up. */
export const retry = Effect.fn("Failures.retry")(function* (id: FailureId) {
  const jobs = yield* Jobs;
  const { job: sealed, matter, task, subject } = yield* take(id);
  const job = yield* JobStore.open(sealed);
  yield* jobs.offer(job);
  yield* audit({ _tag: "JobRetried", task, subject, matter });
});

/** The same with all of them or with some, as after a server was away for an hour. */
export const retryAll = Effect.fn("Failures.retryAll")(function* ({ ids }: RetryInput) {
  const { read } = yield* Database;
  const found = yield* read.query.failures.findMany({
    columns: { id: true },
    where: { id: given(ids === undefined ? undefined : { in: [...ids] }) },
    orderBy: { id: "asc" },
  });
  yield* Effect.forEach(found, ({ id }) => retry(id), { discard: true });
});

/** Does without a job that was given up. */
export const dismiss = Effect.fn("Failures.dismiss")(function* (id: FailureId) {
  const { matter, task, subject } = yield* take(id);
  if (matter?._tag === "Domain" && isHandWork(task)) yield* DomainWork.finish(matter.id, [task]);
  yield* audit({ _tag: "JobDismissed", task, subject, matter });
});
