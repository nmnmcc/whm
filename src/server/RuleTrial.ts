/**
 * Which tickets of the past a rule would have been about. Nothing happens to them. How a ticket was then is not known
 * for everything: it has got another status and another colleague since. What was said, and when, is still there.
 */
import { and, desc, gte, type SQL, sql } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Option, pipe, Predicate, Schema, Struct } from "effect";

import { passing, type TicketCondition, type TicketConditions } from "#domain/TicketConditions";
import { type TicketRuleHits, type TicketRuleTrial, trialSize } from "#domain/TicketRules";
import { after } from "#domain/WorkTime";

import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { asked, Office } from "./Operation.ts";
import * as ReplyTimes from "./ReplyTimes.ts";
import { isSeen } from "./Support.ts";
import { isPending, ofTickets } from "./TicketConditions.ts";

const { ticketReplies, tickets } = tables;

type Silence = Extract<TicketCondition, { readonly _tag: "Silence" }>;

const isPassing = Schema.is(Schema.Literals(passing));
const isSilence = (condition: TicketCondition): condition is Silence => condition._tag === "Silence";
const isOther = (condition: TicketCondition) => !isPassing(condition._tag) && !isSilence(condition);

/** What of the conditions the database can tell, and what is found out from when the messages were written. */
const partsOf = Effect.fnUntraced(function* ({ needs, of }: TicketConditions) {
  const silences = Array.filter(of, isSilence);
  const others = Array.filter(of, isOther);
  // If anything is enough, nothing is not.
  const isMeant: SQL =
    needs === "any" && Array.isReadonlyArrayEmpty(others) && Array.isReadonlyArrayNonEmpty(silences)
      ? sql`false`
      : (yield* ofTickets({ needs, of: others }))(tickets);
  return { needs, isMeant, silences };
});

interface Span {
  readonly from: DateTime.Utc;
  readonly to: DateTime.Utc;
}

/** Tries conditions with the tickets that were opened in the last days, beside those that a rule has now. */
export const trial = Effect.fn("RuleTrial.trial")(function* ({ conditions, days, ruleId }: TicketRuleTrial) {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const time = yield* ReplyTimes.rules;
  const kept = Predicate.isNull(ruleId)
    ? null
    : yield* asked(read.query.ticketRules.findFirst({ where: { id: ruleId }, columns: { conditions: true } }));
  const next = yield* partsOf(conditions);
  const before = Predicate.isNull(kept) ? null : yield* partsOf(kept.conditions);
  const found = yield* read
    .select({
      ...Struct.pick(tickets, ["id", "number", "subject", "createdAt"]),
      isOpen: sql<boolean>`${isPending(tickets)}`,
      isMeant: sql<boolean>`${next.isMeant}`,
      wasMeant: sql<boolean>`${before?.isMeant ?? sql`false`}`,
      times: sql<
        ReadonlyArray<number>
      >`array(select (extract(epoch from ${ticketReplies.createdAt}) * 1000)::float8 from ${ticketReplies}
        where ${ticketReplies.ticketId} = ${tickets.id} and not ${ticketReplies.internal} and not ${ticketReplies.held}
        order by ${ticketReplies.id})`,
    })
    .from(tickets)
    .where(and(gte(tickets.createdAt, DateTime.subtractDuration(now, Duration.days(days))), yield* isSeen))
    .orderBy(desc(tickets.id));

  const isLong = ({ inWorkTime, minutes }: Silence, { from, to }: Span) => {
    const distance = Duration.minutes(minutes);
    return inWorkTime
      ? Option.exists(after(time, from, distance), DateTime.isLessThanOrEqualTo(to))
      : DateTime.isLessThanOrEqualTo(DateTime.addDuration(from, distance), to);
  };
  const holds = (parts: typeof next, isMeant: boolean, spans: ReadonlyArray<Span>) => {
    const wasSilent = (silence: Silence) => Array.some(spans, (span) => isLong(silence, span)) !== silence.isNot;
    return parts.needs === "all"
      ? isMeant && Array.every(parts.silences, wasSilent)
      : isMeant || Array.some(parts.silences, wasSilent);
  };

  const hits = pipe(
    found,
    Array.map(({ isMeant, isOpen, times, wasMeant, ...ticket }) => {
      const said = Array.map(times, DateTime.makeUnsafe);
      // In one that is not done, nobody has written until now.
      const ends = [...Array.drop(said, 1), ...(isOpen ? [now] : [])];
      const spans = Array.zipWith(said, ends, (from, to) => ({ from, to }));
      return {
        ...ticket,
        isHit: holds(next, isMeant, spans),
        wasHit: before !== null && holds(before, wasMeant, spans),
      };
    }),
    Array.filter(({ isHit, wasHit }) => isHit || wasHit),
  );
  const leftOut = Array.map(conditions.of, ({ _tag }) => _tag);
  return {
    leftOut: Array.filter(passing, (tag) => Array.contains(leftOut, tag)),
    count: Array.countBy(hits, ({ isHit }) => isHit),
    countBefore: Array.countBy(hits, ({ wasHit }) => wasHit),
    tickets: Array.take(hits, trialSize),
  } satisfies TicketRuleHits;
});
