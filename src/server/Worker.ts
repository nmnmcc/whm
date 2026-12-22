/**
 * Does the jobs. One that another system did not answer is tried again for
 * hours. One that cannot succeed, or never did, is given up: it is written
 * down for the staff, who are told by mail.
 */
import { Array, Cause, DateTime, Duration, Effect, Exit, Layer, Option, Schedule, Schema } from "effect";

import { NotFound, Refused, type Rule } from "#domain/Errors";
import * as EuropeanUnion from "#domain/EuropeanUnion";
import type { DomainId, InvoiceId, ServiceId } from "#domain/Ids";
import { Job, type ServiceJob, type Trouble } from "#domain/Job";
import { isHandWork } from "#domain/Todos";
import { moduleName } from "#localization/Cells";

import { Actor, system } from "./Actor.ts";
import * as Automation from "./Automation.ts";
import * as Backups from "./Backups.ts";
import * as Campaigns from "./Campaigns.ts";
import * as Collecting from "./Collecting.ts";
import * as Daily from "./Daily.ts";
import { Database } from "./database/Database.ts";
import * as Failures from "./Failures.ts";
import * as Courier from "./hooks/Courier.ts";
import * as Hosted from "./Hosted.ts";
import { Jobs, type Lane, maxAttempts, Unsettled } from "./Jobs.ts";
import { view } from "./MailAccounts.ts";
import { measured, tries } from "./Measures.ts";
import * as Modules from "./Modules.ts";
import { ModuleError } from "./modules/ModuleError.ts";
import { asked, inquiry, ofAccount, office, officeWording, onItsOwn, operation } from "./Operation.ts";
import * as Payments from "./Payments.ts";
import * as Peppol from "./Peppol.ts";
import * as Listening from "./plugins/Listening.ts";
import { Postman } from "./Postman.ts";
import * as Provisioning from "./Provisioning.ts";
import * as Registration from "./Registration.ts";
import * as Services from "./Services.ts";
import * as Stores from "./stores/Stores.ts";
import * as TaxIds from "./TaxIds.ts";
import * as TaxRules from "./TaxRules.ts";
import * as Todos from "./Todos.ts";
import { troubleOf } from "./Trouble.ts";
import * as Usage from "./Usage.ts";
import * as Watching from "./Watching.ts";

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
  create: (subject) => Provisioning.create(subject, { isWelcomed: true }),
  createSilently: (subject) => Provisioning.create(subject, { isWelcomed: false }),
  change: Provisioning.change,
  suspendOverdue: (subject) => Provisioning.suspend(subject, { _tag: "Overdue" }),
  unsuspendPaid: (subject) => Provisioning.unsuspend(subject, "paid"),
  terminateOverdue: (subject) => Provisioning.terminate(subject, "overdue"),
  terminateRequested: (subject) => Provisioning.terminate(subject, "requested"),
  terminateWithdrawn: (subject) => Provisioning.terminate(subject, "withdrawn"),
  terminateOnDay: (subject) => Provisioning.terminate(subject, "onDay"),
  suspendWithParent: (subject) => Provisioning.suspend(subject, { _tag: "WithParent" }),
  unsuspendWithParent: (subject) => Provisioning.unsuspend(subject, "withParent"),
  terminateWithParent: (subject) => Provisioning.terminate(subject, "withParent"),
  links: Provisioning.links,
} satisfies Record<ServiceJob, (subject: Provisioning.Subject) => unknown>;

const perform = Job.match({
  Provision: ({ serviceId, work }) =>
    Effect.gen(function* () {
      yield* onService[work](yield* findService(serviceId));
    }),
  Registrar: ({ domainId, work }) =>
    Effect.flatMap(findDomain(domainId), (domain) =>
      domain.registrar === null && isHandWork(work) ? Registration.leave(domain, work) : Registration.run(domain, work),
    ),
  Charge: ({ invoiceId }) => Effect.flatMap(findInvoice(invoiceId), Payments.charge),
  Forget: ({ gateway, token }) => Payments.letGo(gateway, token),
  Mail: (mail) => Postman.use((postman) => postman.deliver(mail)),
  Tell: ({ deliveryId }) => Courier.deliver(deliveryId),
  Hear: ({ activityId, plugin }) => Listening.hear(plugin, activityId),
  TaxId: ({ customerId, number }) => TaxIds.check(customerId, number),
  TaxIds: ({ authority }) => TaxIds.checkAll(authority),
  TaxRates: () => TaxRules.follow,
  Deliver: ({ deliveryId }) => Peppol.deliver(deliveryId),
  Mailbox: ({ accountId }) => Collecting.collect(accountId),
  Usage: ({ day, serverId }) => Usage.readServer(serverId, day),
  Daily: () =>
    Effect.flatMap(Daily.run, (failures) => (failures === 0 ? Effect.void : Effect.fail(new Unfinished({ failures })))),
  Look: ({ serviceIds }) => Hosted.look(serviceIds),
  Move: ({ kind }) => Stores.move(kind),
  Backup: () => Backups.make,
});

/** Rules that say there is nothing to do any more. */
const settled: ReadonlyArray<Rule> = [
  "domain_not_in_state",
  "gateway_disabled",
  "invoice_not_unpaid",
  "payment_under_way",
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
  const trouble = troubleOf(cause);
  if (Schema.is(Refused)(error)) {
    const { rule } = error;
    // What a rule refuses a plugin is for its makers to see, whichever it is.
    const isSettled =
      job._tag !== "Hear" &&
      Array.contains(settled, rule) &&
      (rule !== "gateway_disabled" || job._tag === "Charge" || job._tag === "Forget");
    return isSettled ? { _tag: "Settled" } : { _tag: rule === "action_in_progress" ? "Again" : "GivenUp", trouble };
  }
  if (Schema.is(ModuleError)(error)) {
    return { _tag: error.reason === "Unreachable" ? "Again" : "GivenUp", trouble };
  }
  return { _tag: "Again", trouble };
};

/** What staff call a module of a plugin. */
const nameOf = (module: string) =>
  inquiry(
    Effect.map(Effect.all([officeWording, Modules.named]), ([{ translate }, modules]) =>
      moduleName(module, { modules, translate }),
    ),
  );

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
  Forget: ({ gateway }) => nameOf(gateway),
  Mail: ({ message }) => Effect.succeed(message._tag),
  Tell: ({ deliveryId }) => Effect.map(inquiry(Courier.find(deliveryId)), ({ hook }) => hook.name),
  Hear: ({ plugin }) => Effect.succeed(plugin),
  TaxId: ({ number }) => Effect.succeed(number),
  TaxIds: ({ authority }) => nameOf(authority),
  TaxRates: () => Effect.succeed(EuropeanUnion.database),
  Deliver: ({ deliveryId }) => inquiry(Peppol.numberOf(deliveryId)),
  Mailbox: ({ accountId }) => Effect.map(inquiry(view(accountId)), ({ address }) => address),
  Usage: ({ serverId }) =>
    Database.use(({ read }) => read.query.servers.findFirst({ where: { id: serverId } })).pipe(
      asked,
      inquiry,
      Effect.map(({ name }) => name),
    ),
  Daily: ({ day }) => Effect.succeed(day),
  Look: ({ serviceIds }) =>
    Effect.map(
      inquiry(
        Database.use(({ read }) =>
          read.query.services.findMany({ where: { id: { in: [...serviceIds] } }, columns: { domain: true } }),
        ),
      ),
      (services) =>
        Array.join(
          Array.filter(
            Array.map(services, ({ domain }) => domain ?? ""),
            (name) => name !== "",
          ),
          " ",
        ),
    ),
  Move: ({ kind }) => Effect.succeed(kind),
  Backup: () => Effect.succeed(""),
});

/** Writes a job down for the staff. Answers with what they know it by. */
const giveUp = Effect.fnUntraced(function* (job: Job, trouble: Trouble) {
  const subject = yield* Effect.catchTag(subjectOf(job), "NotFound", () => Effect.succeed(""));
  const failure = yield* operation(
    Effect.gen(function* () {
      if (job._tag === "Tell" && !(yield* Courier.giveUp(job.deliveryId))) return null;
      const id = yield* Failures.record(job, subject, trouble);
      if (job._tag === "Registrar" && isHandWork(job.work))
        yield* Todos.leave(yield* findDomain(job.domainId), job.work);
      return id;
    }),
  );
  return { subject, failure };
});

/**
 * Does a job. It fails only if it shall be tried again. A worker that is
 * stopped comes to none of the handlers, so an interruption that one sees is
 * the job's own, as what a plugin gives may interrupt itself.
 */
export const handle = (job: Job, attempt: number) =>
  perform(job).pipe(
    Effect.as("done" as const),
    Effect.catchCause(
      Effect.fnUntraced(function* (cause) {
        const verdict = judge(job, cause);
        if (verdict._tag === "Settled") return "done" as const;
        // The cause goes to the log alone. What staff read, and the database keeps, is only what they can act on.
        const about = Effect.annotateLogs({ job: job._tag, attempt });
        if (verdict._tag === "Again" && attempt < maxAttempts) {
          yield* about(Effect.logWarning("A job will be tried again", cause));
          return yield* new Unsettled();
        }
        const written = yield* Effect.exit(giveUp(job, verdict.trouble));
        if (Exit.isFailure(written)) {
          yield* about(Effect.logError("A job was given up, and could not be written down", cause, written.cause));
          return yield* new Unsettled();
        }
        yield* about(Effect.annotateLogs(Effect.logError("A job was given up", cause), written.value));
        return "given_up" as const;
      }),
    ),
    measured(tries, (exit) => ({ job: job._tag, result: Exit.isSuccess(exit) ? exit.value : "again" })),
    Effect.asVoid,
    Effect.provideService(Actor, system),
    Effect.withSpan("Worker.handle", { attributes: { job: job._tag, attempt } }),
  );

const workers: ReadonlyArray<readonly [Lane, number]> = [
  ["files", 2],
  ["intake", 2],
  ["mail", 4],
  ["news", 4],
  ["plugins", 4],
  ["upkeep", 2],
  ["work", 8],
];

const work = Effect.fnUntraced(function* (lane: Lane) {
  const jobs = yield* Jobs;
  return yield* jobs
    .take(lane)(handle)
    .pipe(
      Effect.catchTag("Unsettled", () => Effect.sleep("1 second")),
      Effect.catchCause((cause) =>
        Effect.andThen(Effect.logError("A job could not be taken up", cause), Effect.sleep("1 second")),
      ),
      Effect.forever,
    );
});

/** Orders the daily work when its hour has come. However many processes do so, it is done once a day. */
export const orderDaily = Effect.gen(function* () {
  const jobs = yield* Jobs;
  const { now, settings, today: day } = yield* office;
  const local = DateTime.setZone(now, settings.timeZone);
  if (DateTime.getPart(local, "hour") < settings.dailyHour) return;
  yield* jobs.offer({ _tag: "Daily", day }, { id: `daily:${day}`, once: true });
});

const everyMinute = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(Effect.repeat(Schedule.spaced(Duration.minutes(1))), Effect.forkScoped);

/** Does jobs as long as the program runs. */
export const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    yield* Effect.forEach(
      Array.flatMap(workers, ([lane, count]) => Array.replicate(lane, count)),
      (lane) => Effect.forkScoped(work(lane)),
      { discard: true },
    );
    yield* everyMinute(onItsOwn(orderDaily, "The daily work was not ordered"));
    yield* everyMinute(onItsOwn(Registration.orderSyncs, "No domain was ordered to be compared with its registrar"));
    yield* everyMinute(onItsOwn(Collecting.order, "No mailbox was ordered to be read"));
    yield* everyMinute(onItsOwn(Campaigns.advance, "No campaign went on"));
    yield* everyMinute(onItsOwn(Peppol.orderLooks, "No access point was ordered to be asked about deliveries"));
    yield* everyMinute(Automation.run);
    yield* everyMinute(Watching.run);
  }),
);
