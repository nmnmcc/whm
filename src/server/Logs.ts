/** What staff look up about the past: who did what, what other systems were asked, and which work was given up. */
import { eq, sql } from "drizzle-orm";
import { Array, Effect } from "effect";

import type { CustomerId, FailureId } from "#domain/Ids";
import { taskOf } from "#domain/Job";
import type {
  ActivityEntry,
  ActivityFilter,
  FailureEntry,
  FailureFilter,
  ModuleLogEntry,
  ModuleLogFilter,
} from "#domain/Logs";
import { pageOf, size } from "#domain/Page";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, given } from "./database/Search.ts";
import { Jobs } from "./Jobs.ts";
import { asked, audit, first, Office } from "./Operation.ts";
import { ofName } from "./Reference.ts";

/** What an entry of the log is about. */
const entry = {
  columns: { id: true, actor: true, activity: true, program: true, ip: true, createdAt: true },
  with: {
    admin: { columns: { name: true } },
    user: { columns: { name: true } },
    person: { columns: { id: true, name: true } },
    customer: ofName,
  },
  orderBy: { id: "desc" },
} as const;

type Found = Omit<ActivityEntry, "name"> & Record<"admin" | "user", { readonly name: string } | null>;

const entryOf = ({ admin, user, ...shown }: Found): ActivityEntry => ({
  ...shown,
  name: admin?.name ?? user?.name ?? null,
});

/** What was done, the latest first. */
export const activities = Effect.fn("Logs.activities")(function* ({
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
      ...(adminId === undefined ? {} : { actor: "admin", actorId: adminId }),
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
export const calls = Effect.fn("Logs.calls")(function* ({ before, module, only }: ModuleLogFilter) {
  const { read } = yield* Database;
  const found = yield* read.query.moduleLogs.findMany({
    where: { id: after(before), module: given(module), failed: given(only === undefined ? undefined : true) },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  return pageOf<ModuleLogEntry>(found);
});

/** The jobs that were given up, the latest first. What a job says stays here: it may hold the link to an account. */
export const failures = Effect.fn("Logs.failures")(function* ({ before }: FailureFilter) {
  const { read } = yield* Database;
  const found = yield* read.query.failures.findMany({
    where: { id: after(before) },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  return pageOf(Array.map(found, ({ job, ...failure }): FailureEntry => ({ ...failure, task: taskOf(job) })));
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

/** Does without a job that was given up. */
export const dismiss = Effect.fn("Logs.dismiss")(function* (id: FailureId) {
  const { job, subject } = yield* take(id);
  yield* audit({ _tag: "JobDismissed", task: taskOf(job), subject });
});

/** Has the daily work done now, whether or not it was done today. */
export const orderDaily = Effect.gen(function* () {
  const jobs = yield* Jobs;
  const { today: day } = yield* Office;
  yield* jobs.offer({ _tag: "Daily", day });
  yield* audit({ _tag: "DailyWorkOrdered" });
}).pipe(Effect.withSpan("Logs.orderDaily"));
