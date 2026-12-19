/**
 * Does the jobs. One that another system did not answer is tried again for
 * hours. One that cannot succeed, or never did, is given up: it is written
 * down for the staff, who are told by mail.
 */
import { eq } from "drizzle-orm";
import { Array, Cause, DateTime, Duration, Effect, Layer, Option, Schedule, Schema } from "effect";

import { NotFound, Refused, type Rule } from "#domain/Errors";
import type { DomainId, FailureId, InvoiceId, ServiceId } from "#domain/Ids";
import { type DomainJob, Job, type ServiceJob, type Trouble } from "#domain/Job";

import { Actor, system } from "./Actor.ts";
import * as Daily from "./Daily.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { Jobs, type Lane, mailStaff, maxAttempts } from "./Jobs.ts";
import { ModuleError } from "./modules/ModuleError.ts";
import { asked, first, inquiry, known, ofAccount, office, operation } from "./Operation.ts";
import * as Payments from "./Payments.ts";
import { Postman } from "./Postman.ts";
import * as Provisioning from "./Provisioning.ts";
import * as Registration from "./Registration.ts";
import * as Services from "./Services.ts";

/** Parts of the daily work failed. The whole may run again. */
class Unfinished extends Schema.TaggedError<Unfinished, { readonly brand: unique symbol }>()("Unfinished", {
  failures: Schema.Int,
}) {}

const findService = (id: ServiceId) =>
  Database.use(({ read }) => read.query.services.findFirst({ where: { id } })).pipe(asked, inquiry);
const findDomain = (id: DomainId) =>
  Database.use(({ read }) => read.query.domains.findFirst({ where: { id } })).pipe(asked, inquiry);
const findInvoice = (id: InvoiceId) =>
  Database.use(({ read }) => read.query.invoices.findFirst({ where: { id } })).pipe(asked, inquiry);

const onService = {
  create: Provisioning.create,
  change: Provisioning.change,
  suspendOverdue: (subject) => Provisioning.suspend(subject, { _tag: "Overdue" }),
  unsuspendPaid: (subject) => Provisioning.unsuspend(subject, "paid"),
  terminateOverdue: (subject) => Provisioning.terminate(subject, "overdue"),
  terminateRequested: (subject) => Provisioning.terminate(subject, "requested"),
  terminateWithdrawn: (subject) => Provisioning.terminate(subject, "withdrawn"),
} satisfies Record<ServiceJob, (subject: Provisioning.Subject) => unknown>;

const onDomain = {
  register: Registration.register,
  transfer: Registration.transfer,
  renew: Registration.renew,
  sync: Registration.sync,
} satisfies Record<DomainJob, (subject: Registration.Subject) => unknown>;

const perform = Job.match({
  Provision: ({ serviceId, work }) =>
    Effect.gen(function* () {
      yield* onService[work](yield* findService(serviceId));
    }),
  Registrar: ({ domainId, work }) =>
    Effect.gen(function* () {
      yield* onDomain[work](yield* findDomain(domainId));
    }),
  Charge: ({ invoiceId }) => Effect.flatMap(findInvoice(invoiceId), Payments.charge),
  Mail: ({ recipient, message }) => Postman.use((postman) => postman.deliver(recipient, message)),
  Daily: () =>
    Effect.flatMap(Daily.run, (failures) => (failures === 0 ? Effect.void : Effect.fail(new Unfinished({ failures })))),
});

/** Rules that say there is nothing to do any more. */
const settled: ReadonlyArray<Rule> = [
  "domain_not_in_state",
  "gateway_disabled",
  "invoice_not_unpaid",
  "service_not_in_state",
];

/** What becomes of a job that did not succeed. */
type Verdict =
  | { readonly _tag: "Settled" }
  | { readonly _tag: "Again"; readonly trouble: Trouble }
  | { readonly _tag: "GivenUp"; readonly trouble: Trouble };

const judge = (job: Job, cause: Cause.Cause<unknown>): Verdict => {
  const error = Option.getOrUndefined(Cause.findErrorOption(cause));
  if (Schema.is(NotFound)(error)) return { _tag: "Settled" };
  if (Schema.is(Refused)(error)) {
    const { rule, detail = null } = error;
    const trouble: Trouble = { _tag: "Rule", rule, detail };
    const isSettled = Array.contains(settled, rule) && (rule !== "gateway_disabled" || job._tag === "Charge");
    return isSettled ? { _tag: "Settled" } : { _tag: rule === "action_in_progress" ? "Again" : "GivenUp", trouble };
  }
  if (Schema.is(ModuleError)(error)) {
    const trouble: Trouble = { _tag: "Elsewhere", detail: error.detail };
    return { _tag: error.reason === "Unreachable" ? "Again" : "GivenUp", trouble };
  }
  return { _tag: "Again", trouble: { _tag: "Fault", detail: Cause.pretty(cause) } };
};

/** What a job is about, in a word that staff know it by. */
const subjectOf = Job.match({
  Provision: ({ serviceId }) =>
    Effect.gen(function* () {
      const service = yield* findService(serviceId);
      const reference = yield* inquiry(ofAccount(service.customerId)(Services.reference(service)));
      return reference.service;
    }),
  Registrar: ({ domainId }) => Effect.map(findDomain(domainId), ({ name }) => name),
  Charge: ({ invoiceId }) => Effect.map(findInvoice(invoiceId), ({ number }) => number ?? invoiceId),
  Mail: ({ message }) => Effect.succeed(message._tag),
  Daily: ({ day }) => Effect.succeed(day),
});

const giveUp = Effect.fnUntraced(function* (job: Job, trouble: Trouble) {
  const subject = yield* Effect.catchTag(subjectOf(job), "NotFound", () => Effect.succeed(""));
  yield* Effect.logError("A job was given up", { job: job._tag, subject, trouble });
  yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const { id } = yield* known(
        first(writer.insert(tables.failures).values({ job, subject, trouble }).returning({ id: tables.failures.id })),
      );
      // A mail about mail that cannot be sent would not be sent either.
      if (job._tag !== "Mail") yield* mailStaff({ _tag: "StaffFailure", failureId: id });
    }),
  );
});

/** Does a job. It fails only if it shall be tried again. */
export const handle = (job: Job, attempt: number) =>
  perform(job).pipe(
    Effect.catchCauseIf(
      (cause) => !Cause.hasInterruptsOnly(cause),
      Effect.fnUntraced(function* (cause) {
        const verdict = judge(job, cause);
        if (verdict._tag === "Settled") return undefined;
        return verdict._tag === "Again" && attempt < maxAttempts
          ? yield* Effect.failCause(cause)
          : yield* giveUp(job, verdict.trouble);
      }),
    ),
    Effect.provideService(Actor, system),
    Effect.withSpan("Worker.handle", { attributes: { job: job._tag, attempt } }),
  );

/** Has a job done again that was given up. */
export const retry = Effect.fn("Worker.retry")(function* (id: FailureId) {
  const writer = yield* Writer;
  const jobs = yield* Jobs;
  const { failures } = tables;
  const { job } = yield* asked(first(writer.delete(failures).where(eq(failures.id, id)).returning()));
  yield* jobs.offer(job);
});

/** Does without a job that was given up. */
export const dismiss = Effect.fn("Worker.dismiss")(function* (id: FailureId) {
  const writer = yield* Writer;
  const { failures } = tables;
  yield* asked(first(writer.delete(failures).where(eq(failures.id, id)).returning({ id: failures.id })));
});

const workers: ReadonlyArray<readonly [Lane, number]> = [
  ["mail", 4],
  ["upkeep", 2],
  ["work", 8],
];

const work = Effect.fnUntraced(function* (lane: Lane) {
  const jobs = yield* Jobs;
  return yield* jobs
    .take(lane)((job, { attempts }) => handle(job, attempts))
    .pipe(
      Effect.catchCauseIf(
        (cause) => !Cause.hasInterruptsOnly(cause),
        (cause) => Effect.andThen(Effect.logWarning("A job will be tried again", cause), Effect.sleep("1 second")),
      ),
      Effect.forever,
    );
});

/** Orders the daily work when its hour has come. However many processes do so, it is done once a day. */
const orderDaily = Effect.gen(function* () {
  const jobs = yield* Jobs;
  const { now, settings, today: day } = yield* office;
  const local = DateTime.setZone(now, settings.timeZone);
  if (DateTime.getPart(local, "hour") < settings.dailyHour) return;
  yield* jobs.offer({ _tag: "Daily", day }, { id: `daily:${day}`, once: true });
});

/** Does jobs as long as the program runs. */
export const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    yield* Effect.forEach(
      Array.flatMap(workers, ([lane, count]) => Array.replicate(lane, count)),
      (lane) => Effect.forkScoped(work(lane)),
      { discard: true },
    );
    yield* orderDaily.pipe(
      Effect.catchCause((cause) => Effect.logError("The daily work was not ordered", cause)),
      Effect.repeat(Schedule.spaced(Duration.minutes(1))),
      Effect.forkScoped,
    );
  }),
);
