/** What wsctl could not do and staff have to look at: they are told by mail, and have it done again or do without. */
import { eq, sql } from "drizzle-orm";
import { Array, Effect } from "effect";

import type { FailureId } from "#domain/Ids";
import { matterOf, type Job, taskOf } from "#domain/Job";
import type { FailureEntry, FailureFilter } from "#domain/Logs";
import type { Matter } from "#domain/Matter";
import type { GatewayName } from "#domain/Modules";
import { MoneyMoved } from "#domain/MoneyMoved";
import { pageOf, size } from "#domain/Page";
import { isHandWork } from "#domain/Todos";
import type { Trouble } from "#domain/Trouble";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, containing, given, naming } from "./database/Search.ts";
import * as DomainWork from "./DomainWork.ts";
import { Jobs, mailStaff } from "./Jobs.ts";
import * as JobStore from "./JobStore.ts";
import { inLog } from "./Logs.ts";
import { asked, audit, first } from "./Operation.ts";

const { domains, failures, invoices, services } = tables;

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

/** The records that jobs are about and that belong to an account. */
const ofAccounts: Partial<Readonly<Record<Matter["_tag"], typeof domains | typeof invoices | typeof services>>> = {
  Domain: domains,
  Invoice: invoices,
  Service: services,
};

/** Whose account it is that a job is about, as the job names the service or the invoice alone. */
const holderOf = Effect.fnUntraced(function* (matter: Matter | null) {
  const owned = matter === null ? undefined : ofAccounts[matter._tag];
  if (matter === null || owned === undefined) return [];
  const writer = yield* Writer;
  const found = yield* writer
    .select({ id: owned.customerId })
    .from(owned)
    .where(sql`${owned.id} = ${matter.id}`);
  return Array.map(found, ({ id }) => id);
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
        names: Array.union(names, yield* holderOf(matter)),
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

/** The jobs that were given up, the latest first. */
export const list = Effect.fn("Failures.list")(function* (filter: FailureFilter) {
  const { read } = yield* Database;
  const { search } = filter;
  const isMeant = yield* inLog(filter);
  const found = yield* read.query.failures.findMany({
    columns: shown,
    where: {
      id: after(filter.before),
      ...(search === undefined || search === "" ? {} : { subject: { ilike: containing(search) } }),
      RAW: (failure) => given(isMeant(failure)),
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

/** The same with all of them, as after a server was away for an hour. */
export const retryAll = Effect.gen(function* () {
  const { read } = yield* Database;
  const found = yield* read.query.failures.findMany({ columns: { id: true }, orderBy: { id: "asc" } });
  yield* Effect.forEach(found, ({ id }) => retry(id), { discard: true });
}).pipe(Effect.withSpan("Failures.retryAll"));

/** Does without a job that was given up. */
export const dismiss = Effect.fn("Failures.dismiss")(function* (id: FailureId) {
  const { matter, task, subject } = yield* take(id);
  if (matter?._tag === "Domain" && isHandWork(task)) yield* DomainWork.finish(matter.id, [task]);
  yield* audit({ _tag: "JobDismissed", task, subject, matter });
});
