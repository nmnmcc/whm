/** Two accounts that are to be one: what each of them has and says, and whose words count from then on. */
import { Array, Equal, Schema, Struct } from "effect";

import { CustomerTotals, CustomerView, HeldProducts } from "./Accounts.ts";
import { CalendarDate } from "./CalendarDate.ts";
import { FieldKey, type FilledField } from "./CustomFields.ts";
import { CustomerId } from "./Ids.ts";
import { Hit } from "./Search.ts";

/** One of the two: that by which they were asked for, or the other one. */
export const MergerSide = Schema.Literals(["this", "other"]);
export type MergerSide = typeof MergerSide.Type;

const chosen = Schema.optionalKey(MergerSide);
const facts = {
  name: chosen,
  company: chosen,
  address: chosen,
  phone: chosen,
  taxId: chosen,
  /** Where everything about the account is sent. */
  email: chosen,
  language: chosen,
  timeZone: chosen,
  /** The group of customers, with what is agreed with it. */
  groupId: chosen,
  /** How many mails with news and offers are welcome. */
  marketing: chosen,
};

/** What two accounts may say differently, and only one of them can be right about. */
export const MergerFact = Schema.Literals(Struct.keys(facts));
export type MergerFact = typeof MergerFact.Type;

/** Another account, which becomes one with this one. */
export const AccountMerger = Schema.Struct({
  otherId: CustomerId,
  /** Which of the two remains. The other one is no more. */
  remains: MergerSide,
  /** Whose words count. What is left out stays as the account that remains has it. */
  facts: Schema.Struct(facts),
  /** The same for custom fields, by their keys. */
  answers: Schema.Record(FieldKey, MergerSide),
});
export type AccountMerger = typeof AccountMerger.Type;

const ComparedAccount = Schema.Struct({
  customer: CustomerView,
  totals: CustomerTotals,
  /** For whoever may see services. */
  products: Schema.optionalKey(HeldProducts),
  /** How many mails it has got. */
  mails: Schema.Int,
});
export type ComparedAccount = typeof ComparedAccount.Type;

/** Two accounts beside each other. */
export const AccountComparison = Schema.Struct({ this: ComparedAccount, other: ComparedAccount });
export type AccountComparison = typeof AccountComparison.Type;

/** What the two do not say alike, in the order in which it is written down. */
export const factsApart = ({ other, this: one }: AccountComparison): ReadonlyArray<MergerFact> =>
  Array.filter(MergerFact.literals, (fact) => !Equal.equals(one.customer[fact], other.customer[fact]));

/** A custom field of which the two have something else. Nobody is shown a password, so nobody can choose between two. */
export const answersApart = ({
  other,
  this: one,
}: AccountComparison): ReadonlyArray<{ readonly this: FilledField; readonly other: FilledField }> =>
  Array.flatMap(Array.zip(one.customer.fields, other.customer.fields), ([mine, theirs]) =>
    mine.shape._tag === "Password" || Equal.equals(mine.value, theirs.value) ? [] : [{ this: mine, other: theirs }],
  );

/** For how many days two accounts that have become one can be split again. */
export const splittableFor = 7;

/** An account that has become part of another one, as long as they can still be split. */
export const OpenMerger = Schema.Struct({
  /** The name and the address of the account that is no more. */
  former: Schema.Struct({ name: Schema.String, email: Schema.String }),
  /** The last day on which they can be split. */
  until: CalendarDate,
  /** Why they cannot be split any more before that day, if there is a reason. */
  hindrance: Schema.NullOr(
    Schema.Struct({
      /** What has to do with both of them since, if it has a page and the one who asks may see it. */
      record: Schema.NullOr(Hit),
    }),
  ),
});
export type OpenMerger = typeof OpenMerger.Type;
