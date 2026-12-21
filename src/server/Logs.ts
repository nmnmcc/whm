/** What staff look up about the past: who did what, what other systems were asked, and which work was given up. */
import { eq, sql } from "drizzle-orm";
import { Array, Effect } from "effect";

import type { CustomerId, FailureId } from "#domain/Ids";
import { Job, taskOf } from "#domain/Job";
import type {
  ActivityEntry,
  ActivityFilter,
  FailureEntry,
  FailureFilter,
  Matter,
  ModuleLogEntry,
  ModuleLogFilter,
} from "#domain/Logs";
import { pageOf, size } from "#domain/Page";
import { isHandWork } from "#domain/Todos";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, containing, given } from "./database/Search.ts";
import { Jobs } from "./Jobs.ts";
import { asked, audit, first, Office } from "./Operation.ts";
import { ofName } from "./Reference.ts";
import * as Todos from "./Todos.ts";

/** Finds the one who did something, whichever of these it was. */
export const whoActed = {
  admin: { columns: { name: true } },
  user: { columns: { name: true } },
} as const;

type Named = { readonly name: string } | null;

/** The name of the administrator or the person who acted. */
export const nameOf = ({ admin, user }: { readonly admin: Named; readonly user: Named }): string | null =>
  (admin ?? user)?.name ?? null;

/** What an entry of the log is about. */
export const entry = {
  columns: { id: true, actor: true, activity: true, program: true, ip: true, createdAt: true },
  with: { ...whoActed, person: { columns: { id: true, name: true } }, customer: ofName },
  orderBy: { id: "desc" },
} as const;

type Found = Omit<ActivityEntry, "name"> & Record<"admin" | "user", Named>;

export const entryOf = ({ admin, user, ...shown }: Found): ActivityEntry => ({
  ...shown,
  name: nameOf({ admin, user }),
});

/** What was done, the latest first. */
export const activities = Effect.fn("Logs.activities")(function* ({
  actor,
  adminId,
  before,
  customerId,
  program,
  userId,
}: ActivityFilter) {
  const { read } = yield* Database;
  const found = yield* read.query.activities.findMany({
    ...entry,
    where: {
      id: after(before),
      customerId: given(customerId),
      userId: given(userId),
      program: given(program),
      actor: given(actor),
      ...(adminId === undefined ? {} : { actorId: adminId }),
    },
    limit: size + 1,
  });
  return pageOf(Array.map(found, entryOf));
});

/** When a customer has asked for news and offers and when they ended them, the latest first. */
export const consents = Effect.fn("Logs.consents")(function* (customerId: CustomerId) {
  const { read } = yield* Database;
  const found = yield* read.query.activities.findMany({
    ...entry,
    where: {
      customerId,
      RAW: ({ activity }) => sql`${activity} ->> '_tag' in ('ConsentGiven', 'ConsentWithdrawn')`,
    },
  });
  return Array.map(found, entryOf);
});

/** What panels, registrars and processors were asked, the latest first. */
export const calls = Effect.fn("Logs.calls")(function* ({ before, module, only, search }: ModuleLogFilter) {
  const { read } = yield* Database;
  const like = { ilike: containing(search ?? "") };
  const found = yield* read.query.moduleLogs.findMany({
    where: {
      id: after(before),
      module: given(module),
      failed: given(only === undefined ? undefined : true),
      ...(search === undefined || search === ""
        ? {}
        : { OR: [{ action: like }, { request: like }, { response: like }] }),
    },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  return pageOf<ModuleLogEntry>(found);
});

/** The record that a job is about, if it is about one. */
const matterOf = Job.match({
  Provision: ({ serviceId: id }): Matter => ({ _tag: "Service", id }),
  Registrar: ({ domainId: id }): Matter => ({ _tag: "Domain", id }),
  Charge: ({ invoiceId: id }): Matter => ({ _tag: "Invoice", id }),
  Deliver: ({ invoiceId: id }): Matter => ({ _tag: "Invoice", id }),
  Mail: ({ recipient }): Matter | null =>
    recipient._tag === "Customer" ? { _tag: "Customer", id: recipient.id } : null,
  // The hook is named, and its page has the attempts.
  Tell: () => null,
  Hear: ({ customerId: id }): Matter | null => (id === null ? null : { _tag: "Customer", id }),
  TaxId: ({ customerId: id }): Matter => ({ _tag: "Customer", id }),
  TaxIds: () => null,
  TaxRates: () => null,
  Look: () => null,
  Mailbox: ({ accountId: id }): Matter => ({ _tag: "MailAccount", id }),
  Usage: () => null,
  Daily: () => null,
  Move: () => null,
  Backup: () => null,
});

/** The jobs that were given up, the latest first. What a job says stays here: it may hold the link to an account. */
export const failures = Effect.fn("Logs.failures")(function* ({ before }: FailureFilter) {
  const { read } = yield* Database;
  const found = yield* read.query.failures.findMany({
    where: { id: after(before) },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  return pageOf(
    Array.map(found, ({ job, ...failure }): FailureEntry => ({
      ...failure,
      task: taskOf(job),
      matter: matterOf(job),
    })),
  );
});

/** Takes a job off the list. */
const take = Effect.fnUntraced(function* (id: FailureId) {
  const writer = yield* Writer;
  return yield* asked(first(writer.delete(tables.failures).where(eq(tables.failures.id, id)).returning()));
});

/** Has a job done again that was given up. */
export const retry = Effect.fn("Logs.retry")(function* (id: FailureId) {
  const jobs = yield* Jobs;
  const { job, subject } = yield* take(id);
  yield* jobs.offer(job);
  yield* audit({ _tag: "JobRetried", task: taskOf(job), subject });
});

/** The same with all of them, as after a server was away for an hour. */
export const retryAll = Effect.gen(function* () {
  const { read } = yield* Database;
  const found = yield* read.query.failures.findMany({ columns: { id: true }, orderBy: { id: "asc" } });
  yield* Effect.forEach(found, ({ id }) => retry(id), { discard: true });
}).pipe(Effect.withSpan("Logs.retryAll"));

/** Does without a job that was given up. */
export const dismiss = Effect.fn("Logs.dismiss")(function* (id: FailureId) {
  const { job, subject } = yield* take(id);
  if (job._tag === "Registrar" && isHandWork(job.work)) yield* Todos.finish(job.domainId, [job.work]);
  yield* audit({ _tag: "JobDismissed", task: taskOf(job), subject });
});

/** Has the daily work done now, whether or not it was done today. */
export const orderDaily = Effect.gen(function* () {
  const jobs = yield* Jobs;
  const { today: day } = yield* Office;
  yield* jobs.offer({ _tag: "Daily", day });
  yield* audit({ _tag: "DailyWorkOrdered" });
}).pipe(Effect.withSpan("Logs.orderDaily"));
