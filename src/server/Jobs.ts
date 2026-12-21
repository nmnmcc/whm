/**
 * Offers work that is done later and outside of transactions, such as
 * speaking to a panel. A job offered in a transaction exists if, and only if,
 * that commits.
 */
import { Context, Duration, Effect, Layer, Schedule } from "effect";
import { SecureRandom } from "effect/crypto";
import { PersistedQueue } from "effect/persistence";

import type { CalendarDate } from "#domain/CalendarDate";
import {
  type AdminId,
  type CustomerId,
  type DeliveryId,
  type DomainId,
  type InvoiceId,
  type MailAccountId,
  MailId,
  type ServerId,
  type ServiceId,
  type UpgradeId,
} from "#domain/Ids";
import { type DomainJob, Job, type Recipient, type ServiceJob } from "#domain/Job";
import { type Message, noticeOf, type OpenMessage, type StaffMessage } from "#domain/Message";
import type { AuthorityName } from "#domain/Modules";

/** Jobs of one lane do not wait for those of another: a mail does not wait until all domains are looked up. */
export type Lane = "files" | "intake" | "mail" | "upkeep" | "work";

const laneOf = Job.match({
  Provision: (): Lane => "work",
  Registrar: ({ work }): Lane => (work === "sync" ? "upkeep" : "work"),
  Charge: (): Lane => "work",
  Mail: (): Lane => "mail",
  TaxId: (): Lane => "work",
  TaxIds: (): Lane => "upkeep",
  TaxRates: (): Lane => "upkeep",
  Deliver: (): Lane => "work",
  Mailbox: (): Lane => "intake",
  Usage: (): Lane => "upkeep",
  Daily: (): Lane => "upkeep",
  Look: (): Lane => "upkeep",
  // Files take long to move, and nothing else waits for that.
  Move: (): Lane => "files",
  Backup: (): Lane => "files",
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
    /** Adds a mail, and answers with the ID that it gets here. */
    readonly mail: (recipient: Recipient, message: Message) => Effect.Effect<MailId>;
    /** Waits for a job of a lane and runs it. */
    readonly take: (lane: Lane) => Queue["take"];
  }
>()("wsctl/server/Jobs") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const queues = yield* Effect.all({
        files: laneQueue("files"),
        intake: laneQueue("intake"),
        mail: laneQueue("mail"),
        upkeep: laneQueue("upkeep"),
        work: laneQueue("work"),
      });
      return yield* make({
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

/** The jobs of a queue, which each mail enters with an ID of its own. */
export const make = (queue: Pick<Jobs["Service"], "offer" | "take">) =>
  Effect.map(SecureRandom.SecureRandom, (random) =>
    Jobs.of({
      ...queue,
      mail: (recipient, message) =>
        Effect.flatMap(random.uuidV7(), (uuid) => {
          const id = MailId.make(uuid);
          return Effect.as(queue.offer({ _tag: "Mail", id, recipient, message }), id);
        }),
    }),
  );

export const provision = (serviceId: ServiceId, work: Exclude<ServiceJob, "change">) =>
  Jobs.use((jobs) => jobs.offer({ _tag: "Provision", serviceId, work }, { id: `${work}:${serviceId}` }));

/** Tells the panel of a service about a change of plan. Each change is told, also if another one is on its way. */
export const changePlan = (serviceId: ServiceId, upgradeId: UpgradeId) =>
  Jobs.use((jobs) => jobs.offer({ _tag: "Provision", serviceId, work: "change" }, { id: `change:${upgradeId}` }));

export const registrar = (domainId: DomainId, work: DomainJob) =>
  Jobs.use((jobs) => jobs.offer({ _tag: "Registrar", domainId, work }, { id: `${work}:${domainId}` }));

export const charge = (invoiceId: InvoiceId) =>
  Jobs.use((jobs) => jobs.offer({ _tag: "Charge", invoiceId }, { id: `charge:${invoiceId}` }));

/** Asks an authority about the number of a customer. */
export const askAuthority = (customerId: CustomerId, number: string) =>
  Jobs.use((jobs) => jobs.offer({ _tag: "TaxId", customerId, number }, { id: `taxId:${customerId}:${number}` }));

/** Asks an authority about every number that waits for an answer. */
export const askAuthorityAll = (authority: AuthorityName) =>
  Jobs.use((jobs) => jobs.offer({ _tag: "TaxIds", authority }, { id: `taxIds:${authority}` }));

/** Has the panel of a server asked what its services use, once on a day. */
export const askUsage = (serverId: ServerId, day: CalendarDate) =>
  Jobs.use((jobs) => jobs.offer({ _tag: "Usage", serverId, day }, { id: `usage:${serverId}:${day}`, once: true }));

/** Has the tax rules follow the rates that are published. */
export const askTaxRates = Jobs.use((jobs) => jobs.offer({ _tag: "TaxRates" }, { id: "taxRates" }));
/** Has a delivery through Peppol go on, unless that is about to happen already. */
export const deliver = (deliveryId: DeliveryId, invoiceId: InvoiceId) =>
  Jobs.use((jobs) => jobs.offer({ _tag: "Deliver", deliveryId, invoiceId }, { id: `deliver:${deliveryId}` }));

/** Reads a mailbox, unless that is about to happen already. */
export const readMailbox = (accountId: MailAccountId) =>
  Jobs.use((jobs) => jobs.offer({ _tag: "Mailbox", accountId }, { id: `mailbox:${accountId}` }));

/** Sends a message. One that lets its reader into an account can only go to one person. */
export const mail: {
  (recipient: Extract<Recipient, { _tag: "Contact" | "Person" }>, message: Message): Effect.Effect<MailId, never, Jobs>;
  (recipient: Recipient, message: OpenMessage): Effect.Effect<MailId, never, Jobs>;
} = (recipient: Recipient, message: Message) => Jobs.use((jobs) => jobs.mail(recipient, message));

export const mailCustomer = (id: CustomerId, message: OpenMessage) => mail({ _tag: "Customer", id }, message);
export const mailStaff = (message: StaffMessage) => mail({ _tag: "Staff", notice: noticeOf[message._tag] }, message);
export const mailAdmin = (id: AdminId, message: OpenMessage) =>
  mail({ _tag: "Person", person: { _tag: "Admin", id } }, message);
