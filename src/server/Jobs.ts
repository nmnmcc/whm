/**
 * Work that is done later and outside of transactions, such as speaking to a
 * panel. A job offered in a transaction exists if, and only if, that commits.
 */
import { Context, Duration, Effect, Layer, Schedule, Schema } from "effect";
import { PersistedQueue } from "effect/persistence";

import { CalendarDate } from "#domain/CalendarDate";
import { CustomerId, DomainId, InvoiceId, ServiceId } from "#domain/Ids";
import { Message } from "#domain/Message";
import { Email } from "#domain/Text";

/** What is done to the account of a service at its panel. */
export const ServiceAction = Schema.Literals(["create", "suspend", "unsuspend", "terminate", "change"]);
export type ServiceAction = typeof ServiceAction.Type;

/** What is done to a domain at its registrar. */
export const DomainAction = Schema.Literals(["register", "transfer", "renew", "sync"]);
export type DomainAction = typeof DomainAction.Type;

/** Who gets a message: a customer and the contacts who asked for copies, or the addresses given. */
export const Recipient = Schema.TaggedUnion({
  Customer: { id: CustomerId },
  Addresses: { customerId: Schema.NullOr(CustomerId), to: Schema.Array(Email) },
  Staff: {},
});
export type Recipient = typeof Recipient.Type;

export const Job = Schema.TaggedUnion({
  Provision: { serviceId: ServiceId, action: ServiceAction, reason: Schema.String },
  Registrar: { domainId: DomainId, action: DomainAction },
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

export const provision = (serviceId: ServiceId, action: ServiceAction, reason = "") =>
  Jobs.use((jobs) =>
    jobs.offer({ _tag: "Provision", serviceId, action, reason }, { id: `provision:${action}:${serviceId}` }),
  );

export const registrar = (domainId: DomainId, action: DomainAction) =>
  Jobs.use((jobs) => jobs.offer({ _tag: "Registrar", domainId, action }, { id: `registrar:${action}:${domainId}` }));

export const charge = (invoiceId: InvoiceId) =>
  Jobs.use((jobs) => jobs.offer({ _tag: "Charge", invoiceId }, { id: `charge:${invoiceId}` }));

export const mail = (recipient: Recipient, message: Message) =>
  Jobs.use((jobs) => jobs.offer({ _tag: "Mail", recipient, message }));

export const mailCustomer = (id: CustomerId, message: Message) => mail({ _tag: "Customer", id }, message);
export const mailStaff = (message: Message) => mail({ _tag: "Staff" }, message);
