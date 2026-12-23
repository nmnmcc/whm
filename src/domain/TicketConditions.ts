/** The language in which staff say which tickets they mean, for the rules that wsctl follows and for lists that they keep. */
import { Array, Option, Schema } from "effect";

import { AdminId, CustomerGroupId, DepartmentId, ProductId } from "./Ids.ts";
import { Language } from "./Language.ts";
import { Line, Tag } from "./Text.ts";
import { TicketStatusId } from "./TicketStatus.ts";
import { Priority, TicketMeaning, TicketSource } from "./Vocabulary.ts";

const some = <S extends Schema.Constraint>(one: S) =>
  Schema.Array(one).check(Schema.isMinLength(1), Schema.isMaxLength(50));

/** How long something is ago, at most a year. */
const time = {
  minutes: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 525_600 })),
  /** Whether only the time counts in which somebody is there to answer. */
  inWorkTime: Schema.Boolean,
};

/** Whether everything is meant for which it is not so. */
const isNot = { isNot: Schema.Boolean };

/** What can be said of any ticket. Of a list of names, one has to be right. */
const cases = {
  Department: { ...isNot, departments: some(DepartmentId) },
  Status: { ...isNot, ticketStatuses: some(TicketStatusId) },
  /** What its status means, whatever the operator calls it. */
  Meaning: { ...isNot, meanings: some(TicketMeaning) },
  Priority: { ...isNot, priorities: some(Priority) },
  /** Nobody takes care of it. */
  Unassigned: isNot,
  /** The group of its customer. */
  Group: { ...isNot, groups: some(CustomerGroupId) },
  /** What the service is that it is about. */
  Product: { ...isNot, products: some(ProductId) },
  Tag: { ...isNot, tags: some(Tag) },
  /** The language of whoever asked. */
  Language: { ...isNot, languages: some(Language) },
  Source: { ...isNot, sources: some(TicketSource) },
  /** What stands in its subject, or in what the side that asked has written. All the words of an entry have to be there. */
  Words: { ...isNot, words: some(Line) },
  /** Staff have answered in it. */
  Answered: isNot,
  /** An answer was due before now. */
  Late: isNot,
  /** So many tickets of the same customer or guest are not done, with this one. */
  Open: { ...isNot, atLeast: Schema.Int.check(Schema.isBetween({ minimum: 2, maximum: 1000 })) },
  /** For so long nobody has written. */
  Silence: { ...isNot, ...time },
  /** It was opened so long ago. */
  Age: { ...isNot, ...time },
} as const;

/** Whether all of it has to be so, or anything of it. */
const needs = { needs: Schema.Literals(["all", "any"]) };

const most = Schema.isMaxLength(20);

export const TicketCondition = Schema.TaggedUnion({
  ...cases,
  /** One of these takes care of it. */
  Assignee: { ...isNot, admins: some(AdminId) },
});
export type TicketCondition = typeof TicketCondition.Type;

/** Which tickets a rule is about. Unless it asks for their status, they are those that are not done. */
export const TicketConditions = Schema.Struct({ ...needs, of: Schema.Array(TicketCondition).check(most) });
export type TicketConditions = typeof TicketConditions.Type;

export const everyTicket: TicketConditions = { needs: "all", of: [] };

/**
 * The department of every ticket that is meant, if that is one. Only then can a rule set a field without moving the
 * tickets somewhere.
 */
export const soleDepartment = ({ needs: which, of }: TicketConditions): DepartmentId | null =>
  which === "any"
    ? null
    : Option.getOrNull(
        Array.findFirst(of, (condition) =>
          condition._tag === "Department" && !condition.isNot && condition.departments.length === 1
            ? Array.head(condition.departments)
            : Option.none(),
        ),
      );

/** What nobody knows of the tickets of the past, as they have gone on since. */
export const passing = ["Status", "Meaning", "Unassigned", "Assignee", "Answered", "Late", "Open", "Age"] as const;
