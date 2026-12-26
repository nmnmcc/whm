/** When each task of the daily work does something for a record, and which rules of the operator say so. */
import { Array, Schema, Struct } from "effect";

import { DailyCount, DailyTask } from "./DailyWork.ts";
import { daysAhead } from "./Following.ts";
import { DailyRunId } from "./Ids.ts";
import { splittableFor } from "./Mergers.ts";
import { chargedOn } from "./Pursuit.ts";
import type { sectionOf, Settings, SettingsChange } from "./Settings.ts";

/** What the tasks are about. */
export const TaskTopic = Schema.Literals(["billing", "prices", "customers", "services", "domains", "system"]);
export type TaskTopic = typeof TaskTopic.Type;

export const topicOf: Readonly<Record<DailyTask, TaskTopic>> = {
  tax_rates: "prices",
  exchange_rates: "prices",
  costs: "prices",
  settlements: "billing",
  reprice: "prices",
  price_change: "prices",
  change_plan: "services",
  merge: "customers",
  meter: "billing",
  invoice: "billing",
  lapse: "billing",
  charge: "billing",
  tell_charge: "billing",
  warn_card: "billing",
  forget_card: "billing",
  remind: "billing",
  remind_quote: "billing",
  late_fee: "billing",
  give_up: "billing",
  remind_last_day: "services",
  end: "services",
  last_day: "services",
  resume: "services",
  suspend: "services",
  terminate: "services",
  withdraw: "services",
  expire: "domains",
  extra_end: "domains",
  notice: "domains",
  renew: "domains",
  findings: "domains",
  look: "domains",
  free_names: "domains",
  rest: "customers",
  tax_ids: "customers",
  usage: "services",
  compare: "services",
  test: "system",
  check_files: "system",
  announce_work: "customers",
  follow_up: "customers",
  affiliate_month: "customers",
  statement: "billing",
  figures: "system",
  delete: "system",
  close: "customers",
  erase: "customers",
  sweep: "system",
  move: "system",
  backup: "system",
};

/** From which day on something counts. */
export const TaskMark = Schema.Literals(["renewal", "due", "expiry", "end", "sign_in", "entry", "begin", "merger"]);
export type TaskMark = typeof TaskMark.Type;

/** When a task does something for a record. */
export const TaskCondition = Schema.TaggedUnion({
  Daily: {},
  /** On the first of each month, for the one that is over. */
  Monthly: {},
  /** On a day that each record has for itself, such as the last one of a service. */
  OwnDay: {},
  /** On this day of the month in which something ends. */
  MonthDay: { day: Schema.Int },
  /** So many days after another one, or before it with a number below zero. */
  Around: { mark: TaskMark, days: Schema.Array(Schema.Int) },
  /** So many months after the last payment. */
  Months: { months: Schema.Int },
});
export type TaskCondition = typeof TaskCondition.Type;

const daily: TaskCondition = { _tag: "Daily" };
const ownDay: TaskCondition = { _tag: "OwnDay" };
const monthly: TaskCondition = { _tag: "Monthly" };

const around = (mark: TaskMark, days: ReadonlyArray<number>): TaskCondition | null =>
  Array.isReadonlyArrayEmpty(days)
    ? null
    : // There is no zero below zero.
      { _tag: "Around", mark, days: Array.dedupe(Array.map(days, (day) => day + 0)) };
const after = (mark: TaskMark, days: number | null) => around(mark, Array.fromNullishOr(days));
const before = (mark: TaskMark, days: number | null) => around(mark, days === null ? [] : [-days]);

/** By the rules of the operator, or nothing if they switch it off. */
export const conditionOf: Readonly<Record<DailyTask, (rules: Settings) => TaskCondition | null>> = {
  tax_rates: () => daily,
  exchange_rates: ({ ratesDaily }) => (ratesDaily ? daily : null),
  costs: () => daily,
  settlements: () => daily,
  reprice: () => daily,
  price_change: () => ownDay,
  change_plan: () => ownDay,
  merge: () => after("merger", splittableFor + 1),
  meter: () => monthly,
  invoice: ({ invoiceDaysBefore: { domains, months, years } }) => around("renewal", [-months, -years, -domains]),
  lapse: () => ownDay,
  charge: (rules) => around("due", chargedOn(rules)),
  tell_charge: () => ownDay,
  warn_card: ({ endingNoticeDay }) => (endingNoticeDay === null ? null : { _tag: "MonthDay", day: endingNoticeDay }),
  forget_card: ({ keepExpiredMethods }) => (keepExpiredMethods ? null : ownDay),
  remind: ({ overdueNoticeDays, remindDaysBefore }) =>
    around("due", [...(remindDaysBefore === null ? [] : [-remindDaysBefore]), ...overdueNoticeDays]),
  remind_quote: ({ remindQuotes }) => before("end", remindQuotes),
  late_fee: ({ lateFee }) => after("due", lateFee?.after ?? null),
  give_up: ({ cancelInvoicesAfter }) => after("due", cancelInvoicesAfter),
  remind_last_day: ({ remindLastDay }) => before("end", remindLastDay),
  end: () => ownDay,
  last_day: () => ownDay,
  resume: () => ownDay,
  suspend: ({ suspendAfter }) => after("due", suspendAfter),
  terminate: ({ terminateAfter }) => after("due", terminateAfter),
  withdraw: ({ cancelOrdersAfter }) => after("due", cancelOrdersAfter),
  expire: () => ownDay,
  extra_end: () => ownDay,
  notice: ({ domainNoticesAfter, domainNoticesBefore }) =>
    around("expiry", [...Array.map(domainNoticesBefore, (days) => -days), ...domainNoticesAfter]),
  renew: () => daily,
  findings: () => daily,
  look: ({ lookAtDomains }) => (lookAtDomains ? daily : null),
  free_names: () => daily,
  rest: ({ restAfter }) => after("sign_in", restAfter),
  tax_ids: () => daily,
  usage: ({ watchServers }) => (watchServers ? daily : null),
  compare: () => daily,
  test: () => daily,
  check_files: () => daily,
  announce_work: () =>
    around(
      "begin",
      Array.map(daysAhead, (days) => -days),
    ),
  follow_up: () => ownDay,
  affiliate_month: ({ affiliates }) => (affiliates ? monthly : null),
  statement: () => monthly,
  figures: () => daily,
  delete: ({ keepModuleLogs }) => after("entry", keepModuleLogs),
  close: () => ownDay,
  // Those that have closed can have a day of their own besides.
  erase: ({ eraseAccountsAfter }) =>
    eraseAccountsAfter === null ? ownDay : { _tag: "Months", months: eraseAccountsAfter },
  sweep: () => daily,
  move: () => daily,
  backup: () => daily,
};

/**
 * Those that rules of their own switch off, and what these are then. How long accounts are kept is not among them, as it
 * is asked again who somebody is before that is changed.
 */
export const offOf = {
  exchange_rates: { ratesDaily: false },
  warn_card: { endingNoticeDay: null },
  forget_card: { keepExpiredMethods: true },
  remind: { remindDaysBefore: null, overdueNoticeDays: [] },
  remind_quote: { remindQuotes: null },
  late_fee: { lateFee: null },
  give_up: { cancelInvoicesAfter: null },
  remind_last_day: { remindLastDay: null },
  suspend: { suspendAfter: null },
  terminate: { terminateAfter: null },
  withdraw: { cancelOrdersAfter: null },
  notice: { domainNoticesBefore: [], domainNoticesAfter: [] },
  look: { lookAtDomains: false },
  rest: { restAfter: null },
} as const satisfies Partial<Record<DailyTask, SettingsChange>>;

/** The rule that says when a task does something, for those that have one. */
export const ruleOf: { readonly [Task in DailyTask]?: keyof typeof sectionOf } = {
  exchange_rates: "ratesDaily",
  invoice: "invoiceDaysBefore",
  charge: "chargeDaysBefore",
  warn_card: "endingNoticeDay",
  forget_card: "keepExpiredMethods",
  remind: "overdueNoticeDays",
  remind_quote: "remindQuotes",
  late_fee: "lateFee",
  give_up: "cancelInvoicesAfter",
  remind_last_day: "remindLastDay",
  suspend: "suspendAfter",
  terminate: "terminateAfter",
  withdraw: "cancelOrdersAfter",
  notice: "domainNoticesBefore",
  look: "lookAtDomains",
  rest: "restAfter",
  usage: "watchServers",
  affiliate_month: "affiliates",
  delete: "keepModuleLogs",
  erase: "eraseAccountsAfter",
};

/** The tasks that staff can switch on and off. */
export const SwitchableTask = DailyTask.pick([
  "exchange_rates",
  "warn_card",
  "forget_card",
  "remind",
  "remind_quote",
  "late_fee",
  "give_up",
  "remind_last_day",
  "suspend",
  "terminate",
  "withdraw",
  "notice",
  "look",
  "rest",
]);
export type SwitchableTask = typeof SwitchableTask.Type;

/** What the daily work consists of, and when it is done. */
export const DailyPlan = Schema.Struct({
  /** When all of it begins the next time by itself. */
  nextAt: Schema.DateTimeUtc,
  tasks: Schema.Array(
    Schema.Struct({
      task: DailyTask,
      /** When it does something for a record, or `null` if the rules of the operator switch it off. */
      condition: Schema.NullOr(TaskCondition),
      /** For how much it does something the next time, by what is known now. It is `null` for what is not counted before. */
      next: Schema.NullOr(Schema.Int),
      /** For how much it may do something by itself, if there is a limit. */
      limit: Schema.NullOr(Schema.Int),
      /** How it went the last time, if that is not too long ago to be known. */
      last: Schema.NullOr(
        Schema.Struct({
          runId: DailyRunId,
          endedAt: Schema.DateTimeUtc,
          ...Struct.omit(DailyCount.fields, ["task"]),
        }),
      ),
    }),
  ),
});
export type DailyPlan = typeof DailyPlan.Type;
