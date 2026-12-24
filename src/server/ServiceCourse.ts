/** What a service costs, when what happens with it, and what it is connected with, as its page tells staff. */
import { sql } from "drizzle-orm";
import { Array, DateTime, Effect, HashMap, Option, pipe, Struct } from "effect";

import type { ServiceAction } from "#domain/Activity";
import * as CalendarDate from "#domain/CalendarDate";
import type { InvoiceId, ServiceId } from "#domain/Ids";
import { grants } from "#domain/Permission";
import type { FlowStep } from "#domain/Pursuit";
import type { ServiceCourse, ServiceStep } from "#domain/ServiceCourse";
import { isLiveService, isRunningService } from "#domain/Vocabulary";

import * as Ahead from "./Ahead.ts";
import { Database } from "./database/Database.ts";
import { naming } from "./database/Search.ts";
import * as Ledger from "./Ledger.ts";
import { nameOf, whoActed } from "./Logs.ts";
import { addressesOf } from "./mail/Readers.ts";
import { Account, accountMoney, Office } from "./Operation.ts";
import * as Outlook from "./Outlook.ts";
import { ofInvoice } from "./Reference.ts";
import * as Services from "./Services.ts";
import { self } from "./Staff.ts";
import * as Support from "./Support.ts";

type Step = ServiceStep;

/** What is told of what the daily work does. A reminder before the due date changes nothing for the service. */
const told = {
  invoice: "invoice",
  charge: "charge",
  notice: "notice",
  late_fee: "late_fee",
  suspension: "suspension",
} as const satisfies Partial<Record<FlowStep, Step["kind"]>>;

const isTold = (step: FlowStep): step is keyof typeof told => step in told;

/** What was done about an invoice that is unpaid: the last charge that failed, and the last overdue notice. */
const doneAbout = Effect.fnUntraced(function* (id: InvoiceId) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  const dayOf = (at: DateTime.Utc) => CalendarDate.ofInstant(DateTime.setZone(at, settings.timeZone));
  const failed = yield* read.query.activities.findFirst({
    where: {
      customerId: customer.id,
      RAW: ({ activity, names }) => sql`${naming(names, [id])} and ${activity} ->> '_tag' = 'ChargeFailed'`,
    },
    columns: { activity: true, createdAt: true },
    orderBy: { id: "desc" },
  });
  const mail = yield* read.query.emailLogs.findFirst({
    where: {
      customerId: customer.id,
      message: "InvoiceOverdue",
      sentAt: { isNotNull: true },
      RAW: ({ names }) => naming(names, [id]),
    },
    columns: { sentAt: true },
    orderBy: { id: "desc" },
  });
  return [
    ...(failed?.activity._tag === "ChargeFailed"
      ? [{ kind: "declined", on: dayOf(failed.createdAt), amount: failed.activity.amount } as const]
      : []),
    ...(mail === undefined || mail.sentAt === null
      ? []
      : [{ kind: "notice", on: dayOf(mail.sentAt), amount: null } as const]),
  ];
});

/** When something was done to a service the last time, and by whom. */
const lastDone = Effect.fnUntraced(function* (id: ServiceId, action: ServiceAction) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  return yield* read.query.activities.findFirst({
    where: {
      customerId: customer.id,
      RAW: ({ activity, names }) =>
        sql`${naming(names, [id])} and ${activity} ->> '_tag' = 'ServiceActed' and ${activity} ->> 'action' = ${action}`,
    },
    columns: { actor: true, createdAt: true },
    with: whoActed,
    orderBy: { id: "desc" },
  });
});

/** The tickets about a service that are not done, as far as whoever asks sees them. */
const ticketsOf = Effect.fnUntraced(function* (id: ServiceId) {
  const { read } = yield* Database;
  const { permissions } = yield* self;
  if (!grants(permissions, "support")) return [];
  return yield* read.query.tickets.findMany({
    where: { serviceId: id, state: { meaning: { ne: "done" } }, ...Support.seenBy(yield* Support.colleague) },
    columns: { id: true, number: true },
    orderBy: { lastReplyAt: "desc" },
    limit: 3,
  });
});

export const of = Effect.fn("ServiceCourse.of")(function* (id: ServiceId) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { settings, today } = yield* Office;
  const { permissions } = yield* self;
  const { registeredOn, status } = yield* Services.serviceOf(id);
  const { cost, next } = yield* Outlook.costOf(id);
  const { isCharged, paidUntil, steps, suspendAfter, unpaid, way } = yield* Ahead.ofService(id, next);
  const { late, suspensions, terminations } = yield* Ahead.stopsOf([customer.id]);

  const invoices = yield* read.query.invoices.findMany({
    where: { customerId: customer.id, items: { serviceId: id } },
    columns: { ...ofInvoice.columns, issuedOn: true },
    orderBy: { issuedOn: "desc", id: "desc" },
  });
  const last =
    unpaid ??
    Option.getOrUndefined(Array.findFirst(invoices, (each) => each.status !== "draft" && each.status !== "cancelled"));

  const invoice = unpaid === null ? null : Struct.pick(unpaid, ["id", "number", "status"]);
  const amount = unpaid === null ? (next?.amount ?? null) : yield* accountMoney(Ledger.balanceOf(unpaid));
  const dueOn = unpaid === null ? next?.day : unpaid.dueOn;

  /** The day on which it is suspended for what is invoiced, or deleted once it is suspended. */
  const stop = Option.getOrNull(HashMap.get(Ahead.earliest(isRunningService(status) ? suspensions : terminations), id));
  const done: ReadonlyArray<Step> = [
    ...(last === undefined
      ? []
      : [
          {
            kind: "invoice",
            on: last.issuedOn,
            invoice: Struct.pick(last, ["id", "number", "status"]),
            amount: null,
          } as const,
        ]),
    ...(unpaid === null ? [] : Array.map(yield* doneAbout(unpaid.id), (step) => ({ ...step, invoice }))),
  ];
  const ahead: ReadonlyArray<Step> = [
    ...pipe(
      steps,
      Array.flatMap(({ on, step }) => (isTold(step) && on > today ? [{ kind: told[step], on }] : [])),
      // Of what is done again and again the first time says enough.
      Array.dedupeWith((one, other) => one.kind === other.kind),
      Array.filter(({ kind }) => kind !== "suspension" || unpaid === null),
      Array.map((step) => ({ ...step, invoice, amount: step.kind === "charge" ? amount : null })),
    ),
    ...(isCharged || dueOn === undefined || dueOn <= today
      ? []
      : [{ kind: "due", on: dueOn, invoice, amount } as const]),
    ...(unpaid === null || stop === null
      ? []
      : [{ kind: isRunningService(status) ? "suspension" : "termination", on: stop, invoice, amount: null } as const]),
    ...(unpaid === null || next === null
      ? []
      : [{ kind: "renewal", on: next.day, invoice: null, amount: null } as const]),
  ];
  // Who has given another reason for it since answers for it.
  const suspended = status === "suspended" ? yield* lastDone(id, "suspend") : undefined;
  const isLate = Array.filter(late, ({ on }) => on < today);
  return {
    cost,
    way,
    paidUntil: paidUntil !== null && paidUntil > registeredOn ? paidUntil : null,
    suspendAfter,
    overdueSince: isLiveService(status) ? Option.getOrNull(HashMap.get(Ahead.earliest(isLate), id)) : null,
    steps: [...done, ...ahead],
    suspendedBy: suspended === undefined ? null : { kind: suspended.actor, name: nameOf(suspended) },
    readers: grants(permissions, "customers")
      ? { all: yield* addressesOf(customer.id, { _tag: "ServiceSuspended", serviceId: id }), owner: customer.email }
      : null,
    password: { changedAt: (yield* lastDone(id, "password"))?.createdAt ?? null, length: settings.panelPasswordLength },
    invoices: invoices.length,
    tickets: yield* ticketsOf(id),
  } satisfies ServiceCourse;
});
