/**
 * Work that is done later and outside of transactions, such as speaking to a
 * panel. A job offered in a transaction exists if, and only if, that commits.
 */
import { Context, Duration, Effect, Layer, Schedule, Schema } from "effect";
import { PersistedQueue } from "effect/persistence";

import { DomainAction, ServiceAction } from "#domain/Activity";
import { CalendarDate } from "#domain/CalendarDate";
import { CustomerId, DomainId, InvoiceId, ServiceId, type UpgradeId } from "#domain/Ids";
import { Message } from "#domain/Message";
import { Suspension } from "#domain/Suspension";
import { Email } from "#domain/Text";

/** What is done to the account of a service by itself, without anyone waiting for it. */
export const ServiceJob = ServiceAction.pick(["create", "unsuspend", "terminate", "change"]);
export type ServiceJob = typeof ServiceJob.Type;

/** What is done to a domain by itself. */
export const DomainJob = DomainAction.pick(["register", "transfer", "renew", "sync"]);
export type DomainJob = typeof DomainJob.Type;

/** Who gets a message: a customer and the contacts who asked for copies, or the addresses given. */
export const Recipient = Schema.TaggedUnion({
  Customer: { id: CustomerId },
  Addresses: { customerId: Schema.NullOr(CustomerId), to: Schema.Array(Email) },
  Staff: {},
});
export type Recipient = typeof Recipient.Type;

export const Job = Schema.TaggedUnion({
  Provision: { serviceId: ServiceId, action: ServiceJob },
  Suspend: { serviceId: ServiceId, suspension: Suspension },
  Registrar: { domainId: DomainId, action: DomainJob },
  /** Pays an invoice with the payment method kept for it. */
  Charge: { invoiceId: InvoiceId },
  Mail: { recipient: Recipient, message: Message },
  Daily: { day: CalendarDate },
});
export type Job = typeof Job.Type;

const queue = PersistedQueue.make({
  name: "jobs",
  schema: Job,
  maxAttempts: 8,
  retrySchedule: Schedule.exponential("10 seconds", 3).pipe(
    Schedule.modifyDelay(({ duration }) => Effect.succeed(Duration.min(duration, Duration.hours(6)))),
  ),
});

type Queue = Effect.Success<typeof queue>;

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
    /** Waits for a job and runs it. */
    readonly take: Queue["take"];
  }
>()("whm/server/Jobs") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const jobs = yield* queue;
      return Jobs.of({
        offer: (job, options) =>
          jobs
            .offer(
              job,
              options === undefined
                ? {}
                : { id: options.id, deduplicate: options.once === true ? "untilRemoved" : "untilExecuted" },
            )
            .pipe(Effect.orDie, Effect.asVoid),
        take: jobs.take,
      });
    }),
  );
}

export const provision = (serviceId: ServiceId, action: Exclude<ServiceJob, "change">) =>
  Jobs.use((jobs) => jobs.offer({ _tag: "Provision", serviceId, action }, { id: `${action}:${serviceId}` }));

/** Tells the panel of a service about a change of plan. Each change is told, also if another one is on its way. */
export const changePlan = (serviceId: ServiceId, upgradeId: UpgradeId) =>
  Jobs.use((jobs) => jobs.offer({ _tag: "Provision", serviceId, action: "change" }, { id: `change:${upgradeId}` }));

export const suspend = (serviceId: ServiceId, suspension: Suspension) =>
  Jobs.use((jobs) => jobs.offer({ _tag: "Suspend", serviceId, suspension }, { id: `suspend:${serviceId}` }));

export const registrar = (domainId: DomainId, action: DomainJob) =>
  Jobs.use((jobs) => jobs.offer({ _tag: "Registrar", domainId, action }, { id: `${action}:${domainId}` }));

export const charge = (invoiceId: InvoiceId) =>
  Jobs.use((jobs) => jobs.offer({ _tag: "Charge", invoiceId }, { id: `charge:${invoiceId}` }));

export const mail = (recipient: Recipient, message: Message) =>
  Jobs.use((jobs) => jobs.offer({ _tag: "Mail", recipient, message }));

export const mailCustomer = (id: CustomerId, message: Message) => mail({ _tag: "Customer", id }, message);
export const mailStaff = (message: Message) => mail({ _tag: "Staff" }, message);
