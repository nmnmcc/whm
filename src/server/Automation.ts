/**
 * What wsctl does with tickets by itself, every minute: what the rules of the
 * operator say about those that are left waiting, what somebody has planned,
 * and the closing of those to which nobody answers any more.
 */
import { and, eq, exists, gt, gte, inArray, not, or, sql } from "drizzle-orm";
import { Array, type Cause, DateTime, Duration, Effect, HashSet, Option, Predicate, Struct } from "effect";

import { type TicketAction, type TicketPlanInput } from "#domain/Automation";
import { Refused } from "#domain/Errors";
import type { AdminId, DepartmentId, TicketId, TicketPlanId, TicketRuleId } from "#domain/Ids";
import { ReminderReader } from "#domain/ReplyTimes";
import { withTags } from "#domain/Text";
import { soleDepartment } from "#domain/TicketConditions";
import { hitsDays, type TicketRuleInput, type TicketRuleView } from "#domain/TicketRules";

import { Actor, system } from "./Actor.ts";
import * as Colleagues from "./Colleagues.ts";
import { Database, Writer } from "./database/Database.ts";
import { last, placeIn } from "./database/Position.ts";
import * as tables from "./database/schema/index.ts";
import { changing } from "./Filing.ts";
import { mail, mailStaff } from "./Jobs.ts";
import { asked, audit, first, inquiry, known, Office, office, onItsOwn, operation } from "./Operation.ts";
import * as ReplyTimes from "./ReplyTimes.ts";
import {
  actionColumns,
  actionOf,
  amongWorkersAt,
  asStaff,
  fieldsChanged,
  isOpinionDue,
  latestEvent,
  locking,
  nextTaker,
  record,
  referenceOf,
  say,
  tellAmong,
  tellAssignee,
  tellRequester,
  tellWatchers,
  type Ticket,
  update,
} from "./Support.ts";
import { ofOpenTickets } from "./TicketConditions.ts";
import * as TicketFields from "./TicketFields.ts";
import { troubleOf } from "./Trouble.ts";

const { activities, departments, ticketPlans, ticketReplies, ticketRuleReaders, ticketRuleRuns, ticketRules, tickets } =
  tables;

/**
 * Does with a ticket what a rule or a plan says. A field is one of the
 * department that the ticket is in then. Whoever has planned it has written
 * what is written.
 */
const act = Effect.fnUntraced(function* (
  ticket: Ticket,
  { answer, assignment, departmentId, field, note, pinned, priority, status, tags }: TicketAction,
  adminId: AdminId | null,
) {
  const then = { ...ticket, departmentId: departmentId ?? ticket.departmentId };
  const assigneeId = Predicate.isNull(assignment)
    ? ticket.assigneeId
    : assignment._tag === "Person"
      ? ((yield* Colleagues.still(assignment.adminId, "Ticket")) ?? ticket.assigneeId)
      : (ticket.assigneeId ?? (yield* nextTaker(then.departmentId, assignment._tag)));
  yield* changing(
    ticket,
    update(ticket.id, {
      departmentId: then.departmentId,
      status: status ?? ticket.status,
      priority: priority ?? ticket.priority,
      assigneeId,
      pinned: pinned ?? ticket.pinned,
      tags: withTags(ticket.tags, tags),
    }),
  );
  if (Predicate.isNotNull(field)) yield* fieldsChanged(then, yield* TicketFields.set(then, field));
  if (Predicate.isNotNull(assigneeId) && assigneeId !== ticket.assigneeId) yield* tellAssignee(ticket.id, assigneeId);
  if (note !== "") yield* say(ticket, adminId, { message: note, internal: true }, []);
  if (answer !== "") {
    yield* say(ticket, adminId, { message: answer, ...(Predicate.isNull(status) ? {} : { status }) }, []);
  }
});

/** The rules of the operator, or one of them, in the order in which they are followed. */
const rulesLike = Effect.fnUntraced(function* (where: { readonly id?: TicketRuleId }) {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const since = DateTime.subtractDuration(now, Duration.days(hitsDays));
  const found = yield* read.query.ticketRules.findMany({
    where,
    orderBy: { position: "asc", id: "asc" },
    with: { readers: true },
    extras: {
      hits: ({ id }) => sql<number>`(select count(distinct ${ticketRuleRuns.ticketId})::int from ${ticketRuleRuns}
        where ${ticketRuleRuns.ruleId} = ${id} and ${gte(ticketRuleRuns.ranAt, since)})`,
      lastAt: ({ id }) =>
        sql<DateTime.Utc | null>`(select max(${ticketRuleRuns.ranAt}) from ${ticketRuleRuns} where ${ticketRuleRuns.ruleId} = ${id})`.mapWith(
          ticketRuleRuns.ranAt,
        ),
    },
  });
  return Array.map(found, (rule) => ({
    ...Struct.pick(rule, ["id", "name", "enabled", "conditions", "hits", "lastAt", "since"]),
    does: actionOf(rule),
    tells: { adminIds: Array.map(rule.readers, Struct.get("adminId")), department: rule.tellsDepartment },
  })) satisfies ReadonlyArray<TicketRuleView>;
});
type Rule = Effect.Success<ReturnType<typeof rulesLike>>[number];

export const ruleList = rulesLike({}).pipe(Effect.withSpan("Automation.ruleList"));

export const ruleView = Effect.fn("Automation.ruleView")((id: TicketRuleId) =>
  asked(Effect.map(rulesLike({ id }), ([rule]) => rule)),
);

const columnsOf = ({ does, tells, ...rule }: TicketRuleInput) => ({
  ...actionColumns(does),
  ...rule,
  tellsDepartment: tells.department,
});

/** Writes down who is told by a rule. */
const bind = Effect.fnUntraced(function* (ruleId: TicketRuleId, { name, tells }: TicketRuleInput) {
  const writer = yield* Writer;
  yield* writer.delete(ticketRuleReaders).where(eq(ticketRuleReaders.ruleId, ruleId));
  if (Array.isReadonlyArrayNonEmpty(tells.adminIds)) {
    yield* writer.insert(ticketRuleReaders).values(Array.map(tells.adminIds, (adminId) => ({ ruleId, adminId })));
  }
  yield* audit({ _tag: "RecordSaved", record: "ticketRule", name });
});

/** Checks what an action writes and the field that it sets, in the department that the ticket is in then. */
const checkAction = Effect.fnUntraced(function* (
  { answer, field }: TicketAction,
  departmentId: Option.Option<DepartmentId>,
) {
  yield* TicketFields.checkPlaceholders(answer, "does.answer");
  if (Predicate.isNull(field)) return;
  yield* Option.match(departmentId, {
    onNone: () => Effect.fail(new Refused({ rule: "field_setting_department", part: "does.field" })),
    onSome: (id) => TicketFields.checkSetting(id, field),
  });
});

/** The department that the tickets of a rule are in when it has done with them, if that is one. */
const departmentAfter = ({ conditions, does }: TicketRuleInput): Option.Option<DepartmentId> =>
  Option.fromNullOr(does.departmentId ?? soleDepartment(conditions));

/** Adds a rule after all others, which is about the tickets that are opened from now on. */
export const addRule = Effect.fn("Automation.addRule")(function* (input: TicketRuleInput) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  yield* checkAction(input.does, departmentAfter(input));
  const { id } = yield* known(
    first(
      writer
        .insert(ticketRules)
        .values({ ...columnsOf(input), since: now, position: last(ticketRules.position) })
        .returning({ id: ticketRules.id }),
    ),
  );
  yield* bind(id, input);
  return id;
});

/**
 * Changes a rule. It looks anew at the tickets with which it was done, but not at those that were opened while it rested.
 */
export const editRule = Effect.fn("Automation.editRule")(function* (id: TicketRuleId, input: TicketRuleInput) {
  const { read } = yield* Database;
  const writer = yield* Writer;
  const { now } = yield* Office;
  yield* checkAction(input.does, departmentAfter(input));
  const { enabled: wasEnabled } = yield* asked(
    read.query.ticketRules.findFirst({ where: { id }, columns: { enabled: true } }),
  );
  yield* writer
    .update(ticketRules)
    .set({ ...columnsOf(input), ...(input.enabled && !wasEnabled ? { since: now } : {}) })
    .where(eq(ticketRules.id, id));
  yield* writer.update(ticketRuleRuns).set({ isOver: true }).where(eq(ticketRuleRuns.ruleId, id));
  yield* bind(id, input);
});

/** Has rules give tickets to another that they gave to somebody who has left. */
export const passOn = Effect.fn("Automation.passOn")(function* (from: AdminId, assigneeId: AdminId) {
  const writer = yield* Writer;
  const { assigneeId: given, name } = ticketRules;
  const changed = yield* writer.update(ticketRules).set({ assigneeId }).where(eq(given, from)).returning({ name });
  yield* Effect.forEach(changed, (rule) => audit({ _tag: "RecordSaved", record: "ticketRule", name: rule.name }), {
    discard: true,
  });
});

/** Puts the rules in another order. */
export const arrangeRules = Effect.fn("Automation.arrangeRules")(function* (ids: ReadonlyArray<TicketRuleId>) {
  const writer = yield* Writer;
  yield* writer
    .update(ticketRules)
    .set({ position: placeIn(ids, ticketRules.id) })
    .where(inArray(ticketRules.id, ids));
  yield* audit({ _tag: "RecordsArranged", record: "ticketRule" });
});

export const removeRule = Effect.fn("Automation.removeRule")(function* (id: TicketRuleId) {
  const writer = yield* Writer;
  const { name } = yield* asked(
    first(writer.delete(ticketRules).where(eq(ticketRules.id, id)).returning({ name: ticketRules.name })),
  );
  yield* audit({ _tag: "RecordDeleted", record: "ticketRule", name });
});

/** The tickets that a rule is about now. With each it is done once, until somebody writes there again. */
const matterOf = Effect.fnUntraced(function* ({ conditions, id, since }: Rule, only?: TicketId) {
  const writer = yield* Writer;
  const isDone = exists(
    writer
      .select({ id: ticketRuleRuns.id })
      .from(ticketRuleRuns)
      .where(
        and(eq(ticketRuleRuns.ruleId, id), eq(ticketRuleRuns.ticketId, tickets.id), eq(ticketRuleRuns.isOver, false)),
      ),
  );
  return yield* writer
    .select({ id: tickets.id })
    .from(tickets)
    .where(
      and(
        only === undefined ? undefined : eq(tickets.id, only),
        gt(tickets.createdAt, since),
        not(isDone),
        (yield* ofOpenTickets(conditions))(tickets),
      ),
    )
    .orderBy(tickets.lastReplyAt, tickets.id);
});

/** Follows a rule at one ticket, unless something has happened there in the meantime. */
const follow = (rule: Rule, id: TicketId) =>
  locking(
    id,
    Effect.fnUntraced(function* (ticket) {
      const writer = yield* Writer;
      const { now } = yield* Office;
      if (Array.isReadonlyArrayEmpty(yield* matterOf(rule, id))) return;
      yield* writer.insert(ticketRuleRuns).values({ ruleId: rule.id, ticketId: id, ranAt: now });
      yield* record(ticket, { _tag: "TicketRuled", ...referenceOf(ticket), rule: rule.name });
      yield* act(ticket, rule.does, null);
      const { adminIds, department } = rule.tells;
      const message = { _tag: "StaffTicketRule", ticketId: id, rule: rule.name } as const;
      yield* department
        ? mail({ _tag: "Staff", notice: "tickets", also: yield* amongWorkersAt(id, adminIds) }, message)
        : tellAmong(id, adminIds, message);
    }),
  );

const alone = <A, E, R>(effect: Effect.Effect<A, E, R>, name: string) =>
  onItsOwn(effect, `This did not work for tickets: ${name}`);

const followRules = Effect.gen(function* () {
  const rules = yield* inquiry(ruleList);
  yield* Effect.forEach(
    Array.filter(rules, ({ enabled }) => enabled),
    Effect.fnUntraced(function* (rule) {
      // What a rule before has done counts, so each of them looks for itself.
      const found = yield* operation(matterOf(rule));
      yield* Effect.forEach(found, ({ id }) => alone(operation(follow(rule, id)), rule.name), { discard: true });
    }),
    { discard: true },
  );
});

/**
 * Closes the tickets in which the side that asked has not answered for as long as the operator has set, be it for all of
 * them or for those of a department.
 */
const closeSilent = Effect.gen(function* () {
  const { read } = yield* Database;
  const { now, settings } = yield* office;
  const silent = {
    state: { meaning: "resting" },
    RAW: ({ departmentId, lastReplyAt }: typeof tickets) => sql`${lastReplyAt} < ${sql.param(now, tickets.lastReplyAt)}
      - make_interval(hours => (select coalesce(${departments.closesAfter}, ${settings.closeTicketsAfter}::int)
        from ${departments} where ${departments.id} = ${departmentId}))`,
  } as const;
  const close = (id: TicketId) =>
    locking(
      id,
      Effect.fnUntraced(function* (ticket) {
        const writer = yield* Writer;
        const still = yield* writer.query.tickets.findFirst({ where: { id, ...silent }, columns: { id: true } });
        if (still === undefined) return;
        yield* update(id, { status: "closed" });
        yield* tellRequester(ticket, { _tag: "TicketClosed", ticketId: id, asksOpinion: yield* isOpinionDue(id) });
        yield* tellWatchers(id);
      }),
    );
  const found = yield* read.query.tickets.findMany({ where: silent, columns: { id: true } });
  yield* Effect.forEach(found, ({ id }) => alone(operation(close(id)), "closing"), { discard: true });
});

/** Reminds whoever the operator has named of an answer, unless it was given in the meantime. */
const remind = ({ reader, reminderId, replyId, ticketId }: ReplyTimes.Unreminded) =>
  locking(
    ticketId,
    Effect.fnUntraced(function* ({ assigneeId }) {
      const still = Array.findFirst(yield* ReplyTimes.unreminded(replyId), (each) => each.reminderId === reminderId);
      if (Option.isNone(still)) return;
      yield* ReplyTimes.remember(still.value);
      const message = { _tag: "StaffReplyDue", replyId, dueAt: still.value.dueAt } as const;
      yield* ReminderReader.match(reader, {
        Admin: ({ adminId }) => tellAmong(ticketId, [adminId], message),
        Department: () => mailStaff(message),
        Assignee: () =>
          Predicate.isNull(assigneeId) ? mailStaff(message) : tellAssignee(ticketId, assigneeId, message),
      });
    }),
  );

const remindOfAnswers = Effect.gen(function* () {
  const due = yield* inquiry(ReplyTimes.unreminded());
  yield* Effect.forEach(due, (each) => alone(operation(remind(each)), "reminding of an answer"), { discard: true });
});

/** Plans something for a ticket. */
export const plan = Effect.fn("Automation.plan")(function* (id: TicketId, { does, due, limit }: TicketPlanInput) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  return yield* asStaff(
    id,
    Effect.fnUntraced(function* (ticket, plannerId) {
      yield* checkAction(does, Option.some(does.departmentId ?? ticket.departmentId));
      yield* record(ticket, { _tag: "TicketPlanned", ...referenceOf(ticket) });
      const since = yield* known(Effect.map(latestEvent(id), (event) => event ?? undefined));
      yield* writer.insert(ticketPlans).values({
        ...actionColumns(does),
        ticketId: id,
        plannerId,
        limit,
        since,
        dueAt: due._tag === "At" ? due.at : DateTime.addDuration(now, Duration.hours(due.hours)),
      });
    }),
  );
});

/** Gives up something that was planned. */
export const drop = Effect.fn("Automation.drop")(function* (id: TicketId, planId: TicketPlanId) {
  const writer = yield* Writer;
  return yield* asStaff(
    id,
    Effect.fnUntraced(function* (ticket) {
      const isIt = and(eq(ticketPlans.id, planId), eq(ticketPlans.ticketId, id), eq(ticketPlans.state, "planned"));
      yield* asked(
        first(writer.update(ticketPlans).set({ state: "dropped" }).where(isIt).returning({ id: ticketPlans.id })),
      );
      yield* record(ticket, { _tag: "TicketPlanSettled", ...referenceOf(ticket), state: "dropped" });
    }),
  );
});

/**
 * Whether a plan is pointless, as someone has written since or somebody has
 * done something. What wsctl does by itself does not count, and neither does
 * planning more.
 */
const isPointless = or(
  and(
    eq(ticketPlans.limit, "until_reply"),
    sql`exists (select from ${ticketReplies} as said where said.ticket_id = ${ticketPlans.ticketId}
      and said.author <> 'staff' and said.id > ${ticketPlans.id})`,
  ),
  and(
    eq(ticketPlans.limit, "until_change"),
    sql`exists (select from ${activities} as event where event.names ? ${ticketPlans.ticketId}::text and event.id > ${ticketPlans.since}
      and event.actor <> 'system' and event.activity->>'_tag' not in ('TicketPlanned', 'TicketPlanSettled'))`,
  ),
);

const dropPointless = operation(
  Effect.gen(function* () {
    const writer = yield* Writer;
    const dropped = yield* writer
      .update(ticketPlans)
      .set({ state: "dropped" })
      .where(and(eq(ticketPlans.state, "planned"), isPointless))
      .returning({ ticketId: ticketPlans.ticketId });
    yield* Effect.forEach(
      dropped,
      Effect.fnUntraced(function* ({ ticketId }) {
        const ticket = yield* known(writer.query.tickets.findFirst({ where: { id: ticketId } }));
        yield* record(ticket, { _tag: "TicketPlanSettled", ...referenceOf(ticket), state: "dropped" });
      }),
      { discard: true },
    );
  }),
);

/** For how long something planned is tried again if it does not work. */
const patience = Duration.hours(1);

/** Does what is planned, if it still is. */
const doPlan = (ticketId: TicketId, id: TicketPlanId) =>
  locking(
    ticketId,
    Effect.fnUntraced(function* (ticket) {
      const writer = yield* Writer;
      const isOpen = and(eq(ticketPlans.id, id), eq(ticketPlans.state, "planned"));
      const planned = yield* first(writer.select().from(ticketPlans).where(isOpen).for("update"));
      if (planned === undefined) return;
      yield* act(ticket, actionOf(planned), planned.plannerId);
      yield* writer.update(ticketPlans).set({ state: "done", trouble: null }).where(isOpen);
      yield* record(ticket, { _tag: "TicketPlanSettled", ...referenceOf(ticket), state: "done" });
    }),
  );

/** Writes down why something planned did not work. Answers whether it is tried again. */
const regret = (ticketId: TicketId, id: TicketPlanId, cause: Cause.Cause<unknown>) =>
  locking(
    ticketId,
    Effect.fnUntraced(function* (ticket) {
      const writer = yield* Writer;
      const { now } = yield* Office;
      const { triedAt } = yield* asked(writer.query.ticketPlans.findFirst({ where: { id } }));
      const since = triedAt ?? now;
      const isOver = DateTime.isGreaterThanOrEqualTo(now, DateTime.addDuration(since, patience));
      yield* writer
        .update(ticketPlans)
        .set({ triedAt: since, trouble: troubleOf(cause), state: isOver ? "failed" : "planned" })
        .where(eq(ticketPlans.id, id));
      if (isOver) yield* record(ticket, { _tag: "TicketPlanSettled", ...referenceOf(ticket), state: "failed" });
      return !isOver;
    }),
  );

const doDue = Effect.gen(function* () {
  const { read } = yield* Database;
  const { now } = yield* office;
  const due = yield* read.query.ticketPlans.findMany({
    where: { state: "planned", dueAt: { lte: now } },
    orderBy: { dueAt: "asc", id: "asc" },
    columns: { id: true, ticketId: true },
  });
  // What comes later at a ticket waits until what comes before it has worked or failed.
  yield* Effect.reduce(
    due,
    () => HashSet.empty<TicketId>(),
    (stuck, { id, ticketId }) =>
      HashSet.has(stuck, ticketId)
        ? Effect.succeed(stuck)
        : operation(doPlan(ticketId, id)).pipe(
            Effect.as(false),
            Effect.catchCause((cause) =>
              Effect.logWarning("What was planned for a ticket did not work", cause).pipe(
                Effect.annotateLogs({ ticketId }),
                Effect.andThen(operation(regret(ticketId, id, cause))),
              ),
            ),
            Effect.map((isStuck) => (isStuck ? HashSet.add(stuck, ticketId) : stuck)),
            Effect.catchTag("NotFound", () => Effect.succeed(stuck)),
          ),
  );
});

const parts = [
  ["what is planned", Effect.andThen(dropPointless, doDue)],
  ["the rules", followRules],
  ["what is to be answered", remindOfAnswers],
  ["closing", closeSilent],
] as const;

/** Does what is to be done now. */
export const run = Effect.forEach(parts, ([name, part]) => alone(part, name), { discard: true }).pipe(
  Effect.provideService(Actor, system),
  Effect.withSpan("Automation.run"),
);
