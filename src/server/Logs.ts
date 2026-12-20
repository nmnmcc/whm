/** What staff look up about the past: who did what, what other systems were asked, and which work was given up. */
import { eq } from "drizzle-orm";
import { Array, Effect } from "effect";

import type { FailureId } from "#domain/Ids";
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

/** Finds the one who did something, whichever of these it was. */
export const whoActed = {
  admin: { columns: { name: true } },
  owner: { columns: { name: true } },
  contact: { columns: { name: true } },
} as const;

type Named = { readonly name: string } | null;

/** The name of the administrator, the customer or the contact who acted. */
export const nameOf = ({
  admin,
  contact,
  owner,
}: {
  readonly admin: Named;
  readonly contact: Named;
  readonly owner: Named;
}): string | null => (admin ?? contact ?? owner)?.name ?? null;

/** What was done, the latest first. */
export const activities = Effect.fn("Logs.activities")(function* ({ adminId, before, customerId }: ActivityFilter) {
  const { read } = yield* Database;
  const found = yield* read.query.activities.findMany({
    where: {
      id: after(before),
      customerId: given(customerId),
      ...(adminId === undefined ? {} : { actor: "admin", actorId: adminId }),
    },
    columns: { id: true, actor: true, activity: true, ip: true, createdAt: true },
    with: { ...whoActed, customer: ofName },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  return pageOf(
    Array.map(found, ({ admin, contact, owner, ...entry }): ActivityEntry => ({
      ...entry,
      name: nameOf({ admin, contact, owner }),
    })),
  );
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
