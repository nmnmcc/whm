/** Names with an @ in what staff write to each other. */
import { Array, Order, pipe, RegExp, Schema, String } from "effect";

import { ProjectId, TicketId } from "./Ids.ts";
import { CustomerName } from "./Reference.ts";
import { TicketNumber } from "./Support.ts";

interface Named {
  readonly name: string;
}

const longestFirst = Order.mapInput(Order.flip(Order.Number), ({ name }: Named) => name.length);

/**
 * Those of some people whom a text names with an @ before their name.
 *
 * **Example** (A longer name is not taken for a shorter one)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import { mentionedIn } from "#domain/Mentions";
 *
 * const ann = { name: "Ann" };
 * const annLee = { name: "Ann Lee" };
 *
 * deepStrictEqual(mentionedIn("Can you have a look, @ann lee?", [ann, annLee]), [annLee]);
 * deepStrictEqual(mentionedIn("Write to info@ann.example.", [ann, annLee]), []);
 * ```
 */
export const mentionedIn = <A extends Named>(text: string, people: ReadonlyArray<A>): ReadonlyArray<A> =>
  pipe(
    Array.sort(people, longestFirst),
    Array.mapAccum(text, (rest, person): readonly [string, ReadonlyArray<A>] => {
      // What stands before an @ within an address is a letter, a digit or a sign that addresses have.
      const named = new RegExp.RegExp(`(?<![\\w.+-])@${RegExp.escape(person.name)}`, "gi");
      const left = String.replaceAll(named, "")(rest);
      return [left, left === rest ? [] : [person]];
    }),
    ([, found]) => Array.flatten(found),
  );

/** What the note or the message is about in which somebody was named. */
export const MentionPlace = Schema.TaggedUnion({
  Ticket: { id: TicketId, number: TicketNumber, subject: Schema.String },
  Project: { id: ProjectId, title: Schema.String },
  Customer: { customer: CustomerName },
});
export type MentionPlace = typeof MentionPlace.Type;
