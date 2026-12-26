/** How long records are kept that grow without end, and how many of them are deleted next. */
import { Schema } from "effect";

/** The rules that say how long something is kept: in days, but for accounts, which are kept for months. */
export const KeepingRule = Schema.Literals([
  "deleteActivitiesAfter",
  "deleteMailsAfter",
  "keepIncomingMails",
  "keepModuleLogs",
  "deleteAttachmentsAfter",
  "deleteTicketsAfter",
  "eraseAccountsAfter",
]);
export type KeepingRule = typeof KeepingRule.Type;

/** For how many hours a rule for a shorter time than before is held back once it is published. */
export const regret = 24;

export const Kept = Schema.Struct({
  rule: KeepingRule,
  /** How many there are of what the rule is about. */
  count: Schema.Int,
  /** How many of them the next daily work deletes. */
  due: Schema.Int,
  /** How many it would delete by the draft, if that has another time and it held already. */
  drafted: Schema.NullOr(Schema.Int),
});
export type Kept = typeof Kept.Type;

export const Retention = Schema.Struct({
  /** When the daily work begins the next time. */
  nextAt: Schema.DateTimeUtc,
  /** How many records it has deleted the last time. */
  deleted: Schema.NullOr(Schema.Int),
  kept: Schema.Array(Kept),
  /** How many invoices, credit notes, debit notes and payments there are, which no rule deletes. */
  booked: Schema.Int,
});
export type Retention = typeof Retention.Type;
