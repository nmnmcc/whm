/** What the daily work will do for single records in the days ahead, and how staff put some of it off. */
import { Effect, Schema } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { DailySubject, DailyTask } from "./DailyWork.ts";
import { CustomerGroupId } from "./Ids.ts";
import { RecordId } from "./Matter.ts";
import { Money } from "./Money.ts";
import type { Permission } from "./Permission.ts";
import { InvoiceName } from "./Reference.ts";
import { Renewing } from "./Renewals.ts";
import { Refusals, some } from "./Several.ts";
import { Notes } from "./Text.ts";

/** What is done for one record after the other on a day that is known before. What is done every day for all is not. */
export const ScheduledTask = DailyTask.pick([
  "change_plan",
  "invoice",
  "lapse",
  "charge",
  "tell_charge",
  "warn_card",
  "forget_card",
  "remind",
  "late_fee",
  "give_up",
  "end",
  "last_day",
  "resume",
  "suspend",
  "terminate",
  "withdraw",
  "expire",
  "extra_end",
  "notice",
  "renew",
  "follow_up",
  "close",
  "erase",
]);
export type ScheduledTask = typeof ScheduledTask.Type;

/** What ends something that a customer has. */
export const isGrave = Schema.is(
  ScheduledTask.pick([
    "give_up",
    "end",
    "last_day",
    "suspend",
    "terminate",
    "withdraw",
    "expire",
    "extra_end",
    "close",
    "erase",
  ]),
);

/** What happens to a service or a domain on its day whether its invoices are paid or not. */
export const isRegardless = Schema.is(ScheduledTask.pick(["change_plan", "end", "last_day", "extra_end"]));

/**
 * What staff can put off to a later day. Everything else has a day that a customer was told or that somebody else has
 * set, and is changed where that is.
 */
export const PostponableTask = ScheduledTask.pick([
  "invoice",
  "charge",
  "remind",
  "late_fee",
  "give_up",
  "suspend",
  "terminate",
  "withdraw",
  "notice",
  "erase",
]);
export type PostponableTask = typeof PostponableTask.Type;

/** What can also be left out one time, as nothing stays open by that. */
export const SkippableTask = PostponableTask.pick(["charge", "remind", "late_fee"]);
export type SkippableTask = typeof SkippableTask.Type;
export const isSkippable = Schema.is(SkippableTask);

const isPostponableTask = Schema.is(PostponableTask);

const needs: Readonly<Record<PostponableTask, Permission>> = {
  invoice: "billing.change",
  charge: "billing.change",
  remind: "billing.change",
  late_fee: "billing.change",
  give_up: "billing.change",
  suspend: "services.change",
  terminate: "services.change",
  withdraw: "orders.change",
  notice: "services.change",
  erase: "customers.change",
};

/** What staff need to put something off: the same as for changing the record. Nobody can put off the rest. */
export const needOf = (task: ScheduledTask): Permission | null => (isPostponableTask(task) ? needs[task] : null);

/** A task and the record that it is done for. */
export const ScheduleId = Schema.TemplateLiteral([ScheduledTask, "~", RecordId]);
export type ScheduleId = typeof ScheduleId.Type;

const postponable = [PostponableTask, "~", RecordId] as const;

/** The same for what can be put off. */
export const PostponableId = Schema.TemplateLiteral(postponable);
export type PostponableId = typeof PostponableId.Type;
export const isPostponable = Schema.is(PostponableId);
const split = Schema.decodeEffect(Schema.TemplateLiteralParser(postponable));
/** The task and the record of such an ID. */
export const partsOf = (id: PostponableId) => Effect.map(split(id), ([task, , record]) => ({ task, record }));

/** Something that will be done, if nobody does anything about it before. */
export const ScheduleEntry = Schema.Struct({
  id: ScheduleId,
  task: ScheduledTask,
  /** The day whose work it is part of, and when that begins. */
  day: CalendarDate,
  at: Schema.DateTimeUtc,
  subject: DailySubject,
  /** What is renewed by an invoice that will be issued. */
  renews: Schema.Array(Renewing),
  /** The unpaid invoice that it is about. */
  invoice: Schema.NullOr(InvoiceName),
  /**
   * What is to be paid for that, or will be for what is renewed. It is not known before if something else is invoiced as
   * well, such as what was used.
   */
  amount: Schema.NullOr(Money),
  /** The day on which that is due, or was. */
  dueOn: Schema.NullOr(CalendarDate),
});
export type ScheduleEntry = typeof ScheduleEntry.Type;

/** For how many days it is told what will be done, if nobody says otherwise. */
export const usualDays = 7;

export const ScheduleFilter = Schema.Struct({
  /** Words that are in the name of the customer or of the record, or in the number of an invoice or order. */
  search: Schema.optionalKey(Schema.String),
  task: Schema.optionalKey(ScheduledTask),
  /** How often the daily work is done until then, at most 14 times. Without this it is a week. */
  days: Schema.optionalKey(
    Schema.FiniteFromString.check(Schema.isInt(), Schema.isBetween({ minimum: 1, maximum: 14 })),
  ),
  /** Only for customers of this group. */
  groupId: Schema.optionalKey(CustomerGroupId),
  before: Schema.optionalKey(ScheduleId),
});
export type ScheduleFilter = typeof ScheduleFilter.Type;

/** Says until when the daily work leaves something alone. */
export const Postponement = Schema.Struct({
  what: some(PostponableId),
  /** The first day on which it may be done, or `null` to leave out the next charge, reminder or late fee once. */
  until: Schema.NullOr(CalendarDate),
  /** Why, for the log of the customer. */
  note: Notes,
});
export type Postponement = typeof Postponement.Type;

export const PostponementRefusals = Refusals(PostponableId);
export type PostponementRefusals = typeof PostponementRefusals.Type;
