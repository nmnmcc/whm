/**
 * The backups of services at their panels. A panel takes its time to make one and to bring one back, so what is ordered
 * is written down, and what comes of it is looked after until it is over. What was ordered to be made first is there
 * before anything is brought back.
 */
import { and, eq, isNotNull, lte } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Order, Predicate, Struct } from "effect";

import type { Activity } from "#domain/Activity";
import * as CalendarDate from "#domain/CalendarDate";
import { NotFound } from "#domain/Errors";
import type { ServiceId } from "#domain/Ids";
import {
  type BackupStep,
  type BackupTime,
  givesWay,
  type Restoration,
  type Restoring,
  type SiteBackup,
  type SiteBackups,
} from "#domain/SiteBackups";

import { Actor, system } from "./Actor.ts";
import { Database, Writer } from "./database/Database.ts";
import { siteBackupRuns } from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import { logged } from "./Modules.ts";
import { auditAccount, first, inquiry, known, Office, onItsOwn, operation, withAccount } from "./Operation.ts";
import { about, heldOf, running, type Subject } from "./Provisioning.ts";
import * as Services from "./Services.ts";

type Run = typeof siteBackupRuns.$inferSelect;

/** The backups of a running service at its panel, and how the log keeps what the panel is asked. */
const backupsOf = Effect.fnUntraced(function* (subject: Subject) {
  const { module, panel, serverId, service } = yield* running(subject);
  if (panel.backups === undefined) return yield* refuse("module_unavailable");
  const held = heldOf(service);
  const concern = about(subject.customerId, subject.id, serverId);
  return {
    backups: panel.backups,
    held,
    keeping: (action: string) => logged(module, action, held.username, concern),
  };
});

const instantOf = (madeAt: BackupTime): DateTime.Utc =>
  Predicate.isString(madeAt) ? CalendarDate.midnight(madeAt) : madeAt;

const latestFirst = Order.mapInput(Order.flip(DateTime.Order), ({ madeAt }: SiteBackup) => instantOf(madeAt));

/** Those that there are at the panel, the latest first. */
const listed = Effect.fnUntraced(function* ({ backups, held, keeping }: Effect.Success<ReturnType<typeof backupsOf>>) {
  const { backups: all, most } = yield* backups.all(held).pipe(keeping("backups"));
  return { backups: Array.sort(all, latestFirst), most };
});

/** The backups of a service, and what was last ordered there. */
export const view = Effect.fn("SiteBackups.view")(function* (subject: Subject) {
  const place = yield* backupsOf(subject);
  const { backups, most } = yield* listed(place);
  const run = yield* inquiry(
    Database.use(({ read }) =>
      read.query.siteBackupRuns.findFirst({
        columns: { step: true, restores: true, startedAt: true, endedAt: true },
        where: { serviceId: subject.id },
      }),
    ),
  );
  const { always, make, passwords } = place.backups;
  return { backups, most, makes: make !== undefined, always, passwords, run: run ?? null } satisfies SiteBackups;
});

/** Writes into the log of the account what is done at the backups of a service, and what became of it. */
const note = Effect.fnUntraced(function* (
  service: Services.Service,
  restores: Restoration | null,
  tags: { readonly made: "SiteBackupFailed" | "SiteBackupOrdered"; readonly restored: Restored },
) {
  const reference = yield* Services.reference(service);
  const activity: Activity =
    restores === null
      ? { _tag: tags.made, ...reference }
      : { _tag: tags.restored, ...reference, madeAt: restores.madeAt };
  yield* auditAccount(activity);
});
type Restored = "SiteRestoreFailed" | "SiteRestoreOrdered" | "SiteRestored";

/** Writes down what is ordered, unless something goes on there. */
const begin = ({ customerId, id }: Subject, ordered: Pick<Run, "known" | "restores" | "step">) =>
  operation(
    withAccount(customerId)(
      Effect.gen(function* () {
        const writer = yield* Writer;
        const { now } = yield* Office;
        const service = yield* Services.serviceOf(id);
        const run = { ...ordered, startedAt: now, askedAt: null, nextAt: now, endedAt: null };
        const begun = yield* first(
          writer
            .insert(siteBackupRuns)
            .values({ serviceId: id, ...run })
            .onConflictDoUpdate({
              target: siteBackupRuns.serviceId,
              set: run,
              setWhere: isNotNull(siteBackupRuns.endedAt),
            })
            .returning({ serviceId: siteBackupRuns.serviceId }),
        );
        if (begun === undefined) return yield* refuse("action_in_progress");
        return yield* note(service, ordered.restores, { made: "SiteBackupOrdered", restored: "SiteRestoreOrdered" });
      }),
    ),
  );

/** Each fills the disk of a server for a while. */
const often: Limits.Limit = { limit: 10, window: "1 day" };

/** Has a backup made. */
export const make = Effect.fn("SiteBackups.make")(function* (subject: Subject) {
  const place = yield* backupsOf(subject);
  if (place.backups.make === undefined) return yield* refuse("module_unavailable");
  yield* Limits.allow(["site backup", subject.id], often);
  const { backups } = yield* listed(place);
  return yield* begin(subject, { step: "making", restores: null, known: Array.map(backups, Struct.get("id")) });
});

/** Has parts of a service brought back as a backup has them. */
export const restore = Effect.fn("SiteBackups.restore")(function* (
  subject: Subject,
  backup: string,
  { parts, savesFirst }: Restoring,
) {
  const place = yield* backupsOf(subject);
  const { always, make: makes } = place.backups;
  const shelf = yield* listed(place);
  const { backups } = shelf;
  const {
    id,
    madeAt,
    parts: held,
  } = yield* Effect.fromOption(
    Array.findFirst(backups, (one) => one.id === backup),
    () => new NotFound(),
  );
  if (!Array.every(parts, (part) => Array.contains(held, part))) return yield* new NotFound();
  if (savesFirst) {
    if (makes === undefined) return yield* refuse("module_unavailable");
    if (givesWay(shelf, id)) return yield* refuse("backup_gives_way");
  }
  yield* Limits.allow(["site backup", subject.id], often);
  return yield* begin(subject, {
    step: savesFirst ? "making" : "restoring",
    restores: { id, madeAt, parts: Array.intersection(held, Array.union(parts, always)) },
    known: Array.map(backups, Struct.get("id")),
  });
});

/** How often a panel is asked what has become of it, and after how long nothing comes of it any more. */
const pause = Duration.seconds(30);
const patience = Duration.hours(24);
/** Whoever takes up a run has it for as long. If the program ends in between, another one goes on after that. */
const term = Duration.minutes(5);

type Next = Pick<Run, "askedAt" | "step">;

/** What comes next, once the panel was asked. */
const advance = Effect.fnUntraced(function* (subject: Subject, { askedAt, known: before, restores, step }: Run) {
  const place = yield* backupsOf(subject);
  const { backups, held, keeping } = place;
  const now = yield* DateTime.now;
  const same: Next = { askedAt, step };
  const asked: Next = { askedAt: now, step };
  if (step === "making") {
    if (askedAt === null) {
      if (backups.make === undefined) return yield* refuse("module_unavailable");
      return yield* backups.make(held).pipe(keeping("makeBackup"), Effect.as(asked));
    }
    const { backups: all } = yield* listed(place);
    if (Array.every(all, ({ id }) => Array.contains(before, id))) return same;
    return { askedAt: null, step: restores === null ? "done" : "restoring" } satisfies Next;
  }
  // Only what is made has nothing to bring back.
  if (restores === null) return { askedAt, step: "done" } satisfies Next;
  if (askedAt === null) {
    return yield* backups.restore(held, restores.id, restores.parts).pipe(keeping("restoreBackup"), Effect.as(asked));
  }
  const outcome = yield* backups.restored(held, restores.id, askedAt).pipe(keeping("restoredBackup"));
  return outcome === "running" ? same : ({ askedAt, step: outcome } satisfies Next);
});

const isOver = (step: BackupStep) => step === "done" || step === "failed";

/**
 * Takes up a run whose time has come, unless another program has it. That the panel is asked is written down before it
 * is, so that nothing is brought back a second time if the program ends in between.
 */
const take = (serviceId: ServiceId) =>
  operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const { now } = yield* Office;
      const run = yield* first(
        writer
          .select()
          .from(siteBackupRuns)
          .where(and(eq(siteBackupRuns.serviceId, serviceId), lte(siteBackupRuns.nextAt, now)))
          .for("update"),
      );
      if (run === undefined) return undefined;
      yield* writer
        .update(siteBackupRuns)
        .set({ askedAt: run.askedAt ?? now, nextAt: DateTime.addDuration(now, term) })
        .where(eq(siteBackupRuns.serviceId, serviceId));
      const { customerId } = yield* known(
        writer.query.services.findFirst({ columns: { customerId: true }, where: { id: serviceId } }),
      );
      return { run, subject: { customerId, id: serviceId } };
    }),
  );

const settle = ({ customerId, id }: Subject, { restores, step: before }: Run, { askedAt, step }: Next) =>
  operation(
    withAccount(customerId)(
      Effect.gen(function* () {
        const writer = yield* Writer;
        const { now } = yield* Office;
        const isEnded = isOver(step);
        yield* writer
          .update(siteBackupRuns)
          .set({
            askedAt,
            step,
            // The next step begins at once.
            nextAt: isEnded ? null : step === before ? DateTime.addDuration(now, pause) : now,
            endedAt: isEnded ? now : null,
          })
          .where(eq(siteBackupRuns.serviceId, id));
        // One that was made is among the others.
        if (!isEnded || (step === "done" && restores === null)) return;
        const service = yield* Services.serviceOf(id);
        const restored = step === "done" ? "SiteRestored" : "SiteRestoreFailed";
        yield* note(service, restores, { made: "SiteBackupFailed", restored });
      }),
    ),
  );

const goOn = Effect.fn("SiteBackups.goOn")(function* (serviceId: ServiceId) {
  const taken = yield* take(serviceId);
  if (taken === undefined) return;
  const { run, subject } = taken;
  const { askedAt, startedAt, step } = run;
  const failed: Next = { askedAt, step: "failed" };
  const isLate = DateTime.isLessThan(DateTime.addDuration(startedAt, patience), yield* DateTime.now);
  const next = isLate
    ? failed
    : yield* advance(subject, run).pipe(
        // A panel that does not answer may do so later. What it or wsctl refuses stays so.
        Effect.catch((problem) =>
          Effect.succeed(
            problem._tag === "ModuleError" && problem.reason === "Unreachable" ? { askedAt, step } : failed,
          ),
        ),
      );
  yield* settle(subject, run, next);
});

/** Goes on with all that was ordered, as far as its time has come. */
export const run = Effect.gen(function* () {
  const due = yield* inquiry(
    Effect.gen(function* () {
      const { now } = yield* Office;
      const { read } = yield* Database;
      return yield* read.query.siteBackupRuns.findMany({
        columns: { serviceId: true },
        where: { nextAt: { lte: now } },
        orderBy: { nextAt: "asc" },
      });
    }),
  );
  yield* Effect.forEach(due, ({ serviceId }) => onItsOwn(goOn(serviceId), "The backups of a service were left alone"), {
    concurrency: 5,
    discard: true,
  });
}).pipe(Effect.provideService(Actor, system), Effect.withSpan("SiteBackups.run"));
