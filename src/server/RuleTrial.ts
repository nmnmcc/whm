/**
 * Which tickets of the past a rule would have been about. Nothing happens to them. How a ticket was then is not known
 * for everything: it has got another status and another colleague since. What was said, and when, is still there.
 */
import { and, desc, eq, gte, type SQL, sql } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Number, Option, pipe, Predicate, Record, Schema, Struct } from "effect";

import type { DepartmentId, TicketId } from "#domain/Ids";
import { passing, type TicketCondition, type TicketConditions } from "#domain/TicketConditions";
import { type TicketRuleHits, type TicketRuleTrial, trialSize } from "#domain/TicketRules";
import { after } from "#domain/WorkTime";

import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { ofStaff } from "./mail/Readers.ts";
import { asked, Office } from "./Operation.ts";
import * as ReplyTimes from "./ReplyTimes.ts";
import { isSeen, workersIn } from "./Support.ts";
import { isPending, ofTickets } from "./TicketConditions.ts";

const { customers, ticketReplies, tickets } = tables;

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

/** Where a ticket is that a rule would have been about. */
interface Place {
  readonly id: TicketId;
  readonly departmentId: DepartmentId;
  readonly assigneeId: typeof tickets.$inferSelect.assigneeId;
}

/** How many mails go out about some tickets of one department and of one colleague, once the rule has moved them. */
const mailsAbout = Effect.fnUntraced(function* (
  { does, tells }: Pick<TicketRuleTrial, "does" | "tells">,
  some: Array.NonEmptyReadonlyArray<Place>,
) {
  const { read } = yield* Database;
  const [{ assigneeId, departmentId, id }] = some;
  const place = {
    departmentId: does.departmentId ?? departmentId,
    assigneeId: does.assignment?._tag === "Person" ? does.assignment.adminId : assigneeId,
  };
  const named = Array.isReadonlyArrayEmpty(tells.adminIds)
    ? []
    : Array.intersection(tells.adminIds, Array.map(yield* workersIn(place), Struct.get("id")));
  const told = tells.department
    ? yield* ofStaff(
        "tickets",
        { _tag: "StaffTicketRule", ticketId: id, rule: "" },
        {
          assigneeId: place.assigneeId,
          department: yield* asked(
            read.query.departments.findFirst({
              where: { id: place.departmentId },
              columns: { id: true, email: true },
            }),
          ),
        },
        named,
      )
    : named;
  return some.length * (told.length + (does.answer === "" ? 0 : 1));
});

/** Tries a rule with the tickets that were opened in the last days, beside what it says now. */
export const trial = Effect.fn("RuleTrial.trial")(function* ({
  conditions,
  days,
  does,
  ruleId,
  tells,
}: TicketRuleTrial) {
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
      ...Struct.pick(tickets, ["id", "number", "subject", "createdAt", "departmentId", "assigneeId", "customerId"]),
      name: sql<string>`coalesce(${customers.name}, ${tickets.guestName}, '')`,
      isOpen: sql<boolean>`${isPending(tickets)}`,
      isMeant: sql<boolean>`${next.isMeant}`,
      wasMeant: sql<boolean>`${before?.isMeant ?? sql`false`}`,
      times: sql<
        ReadonlyArray<number>
      >`array(select (extract(epoch from ${ticketReplies.createdAt}) * 1000)::float8 from ${ticketReplies}
        where ${ticketReplies.ticketId} = ${tickets.id} and not ${ticketReplies.internal} and not ${ticketReplies.held}
        order by ${ticketReplies.id})`,
      answeredAt: sql<DateTime.Utc | null>`(select min(${ticketReplies.createdAt}) from ${ticketReplies}
        where ${ticketReplies.ticketId} = ${tickets.id} and ${ticketReplies.author} = 'staff'
        and not ${ticketReplies.internal})`.mapWith(ticketReplies.createdAt),
    })
    .from(tickets)
    .leftJoin(customers, eq(customers.id, tickets.customerId))
    .where(and(gte(tickets.createdAt, DateTime.subtractDuration(now, Duration.days(days))), yield* isSeen))
    .orderBy(desc(tickets.id));

  /** The moment at which nobody had written for so long, if there was one. */
  const silentAt = ({ inWorkTime, minutes }: Silence, spans: ReadonlyArray<Span>) => {
    const distance = Duration.minutes(minutes);
    return Array.findFirst(spans, ({ from, to }) =>
      Option.filter(
        inWorkTime ? after(time, from, distance) : Option.some(DateTime.addDuration(from, distance)),
        DateTime.isLessThanOrEqualTo(to),
      ),
    );
  };
  /** From when on a ticket was as the conditions say, if it ever was. */
  const hitOf = (
    { needs, silences }: typeof next,
    isMeant: boolean,
    openedAt: DateTime.Utc,
    spans: ReadonlyArray<Span>,
  ): Option.Option<DateTime.Utc> => {
    const moments = Array.map(silences, (silence) => {
      const at = silentAt(silence, spans);
      return silence.isNot ? (Option.isNone(at) ? Option.some(openedAt) : Option.none()) : at;
    });
    if (needs === "all") {
      return isMeant
        ? Option.map(Option.all(moments), (all) => Array.max([openedAt, ...all], DateTime.Order))
        : Option.none();
    }
    const any = [...(isMeant ? [openedAt] : []), ...Array.getSomes(moments)];
    return Array.isReadonlyArrayNonEmpty(any) ? Option.some(Array.min(any, DateTime.Order)) : Option.none();
  };

  const hits = pipe(
    found,
    Array.map(({ customerId, isMeant, isOpen, name, times, wasMeant, ...ticket }) => {
      const said = Array.map(times, DateTime.makeUnsafe);
      // In one that is not done, nobody has written until now.
      const ends = [...Array.drop(said, 1), ...(isOpen ? [now] : [])];
      const spans = Array.zipWith(said, ends, (from, to) => ({ from, to }));
      const hit = hitOf(next, isMeant, ticket.createdAt, spans);
      const past = before === null ? Option.none() : hitOf(before, wasMeant, ticket.createdAt, spans);
      return Option.map(
        Option.orElse(hit, () => past),
        (hitAt) => ({
          ...ticket,
          requester: { name, customerId },
          hitAt,
          isHit: Option.isSome(hit),
          wasHit: Option.isSome(past),
        }),
      );
    }),
    Array.getSomes,
  );
  const mails = yield* pipe(
    hits,
    Array.filter(({ isHit }) => isHit),
    Array.groupBy(({ assigneeId, departmentId }): string => `${departmentId} ${assigneeId ?? ""}`),
    Record.values,
    Effect.forEach((some) => mailsAbout({ does, tells }, some)),
  );
  const leftOut = Array.map(conditions.of, ({ _tag }) => _tag);
  return {
    leftOut: Array.filter(passing, (tag) => Array.contains(leftOut, tag)),
    count: Array.countBy(hits, ({ isHit }) => isHit),
    countBefore: Array.countBy(hits, ({ wasHit }) => wasHit),
    mails: Number.sumAll(mails),
    tickets: Array.map(Array.take(hits, trialSize), Struct.omit(["assigneeId"])),
  } satisfies TicketRuleHits;
});
