/**
 * Offers work that is done later and outside of transactions, such as
 * speaking to a panel. A job offered in a transaction exists if, and only if,
 * that commits.
 */
import { Context, Duration, Effect, Layer, Schedule } from "effect";
import { PersistedQueue } from "effect/persistence";

import type { CustomerId, DomainId, InvoiceId, ServiceId, UpgradeId } from "#domain/Ids";
import { type DomainJob, Job, type Recipient, type ServiceJob } from "#domain/Job";
import type { Message } from "#domain/Message";

/** Jobs of one lane do not wait for those of another: a mail does not wait until all domains are looked up. */
export type Lane = "mail" | "upkeep" | "work";

const laneOf = Job.match({
  Provision: (): Lane => "work",
  Registrar: ({ work }): Lane => (work === "sync" ? "upkeep" : "work"),
  Charge: (): Lane => "work",
  Mail: (): Lane => "mail",
  Daily: (): Lane => "upkeep",
});

export const maxAttempts = 8;

const laneQueue = (name: Lane) =>
  PersistedQueue.make({
    name,
    schema: Job,
    maxAttempts,
    retrySchedule: Schedule.exponential("10 seconds", 3).pipe(
      Schedule.modifyDelay(({ duration }) => Effect.succeed(Duration.min(duration, Duration.hours(6)))),
    ),
  });

type Queue = Effect.Success<ReturnType<typeof laneQueue>>;

export class Jobs extends Context.Service<
  Jobs,
  {
    /**
     * Adds a job. One with an `id` is not added again before it is done, nor,
     * if it is to run only `once`, after that.
     */
    readonly offer: (
      job: Job,
      options?: { readonly id: string; readonly once?: boolean | undefined },
    ) => Effect.Effect<void>;
    /** Waits for a job of a lane and runs it. */
    readonly take: (lane: Lane) => Queue["take"];
  }
>()("whm/server/Jobs") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const queues = yield* Effect.all({
        mail: laneQueue("mail"),
        upkeep: laneQueue("upkeep"),
        work: laneQueue("work"),
      });
      return Jobs.of({
        offer: (job, options) =>
          queues[laneOf(job)]
            .offer(
              job,
              options === undefined
                ? {}
                : { id: options.id, deduplicate: options.once === true ? "untilRemoved" : "untilExecuted" },
            )
            .pipe(Effect.orDie, Effect.asVoid),
        take: (lane) => queues[lane].take,
      });
    }),
  );
}

export const provision = (serviceId: ServiceId, work: Exclude<ServiceJob, "change">) =>
  Jobs.use((jobs) => jobs.offer({ _tag: "Provision", serviceId, work }, { id: `${work}:${serviceId}` }));

/** Tells the panel of a service about a change of plan. Each change is told, also if another one is on its way. */
export const changePlan = (serviceId: ServiceId, upgradeId: UpgradeId) =>
  Jobs.use((jobs) => jobs.offer({ _tag: "Provision", serviceId, work: "change" }, { id: `change:${upgradeId}` }));

export const registrar = (domainId: DomainId, work: DomainJob) =>
  Jobs.use((jobs) => jobs.offer({ _tag: "Registrar", domainId, work }, { id: `${work}:${domainId}` }));

export const charge = (invoiceId: InvoiceId) =>
  Jobs.use((jobs) => jobs.offer({ _tag: "Charge", invoiceId }, { id: `charge:${invoiceId}` }));

export const mail = (recipient: Recipient, message: Message) =>
  Jobs.use((jobs) => jobs.offer({ _tag: "Mail", recipient, message }));

export const mailCustomer = (id: CustomerId, message: Message) => mail({ _tag: "Customer", id }, message);
export const mailStaff = (message: Message) => mail({ _tag: "Staff" }, message);
