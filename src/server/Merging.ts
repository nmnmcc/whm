/**
 * Making two accounts one, and splitting them again. Everything of the one goes to the other, as it is, and the first is no
 * more. For some days it is known what came from where, so that it can go back; after that it is one account for good.
 * Nothing is asked of a server, a panel or a registrar.
 */
import {
  and,
  eq,
  getColumnTable,
  getTableName,
  inArray,
  isNotNull,
  isNull,
  max,
  notExists,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { alias, getTableConfig, type PgColumn, type PgTable } from "drizzle-orm/pg-core";
import { Array, Effect, Equal, HashMap, Option, Result, Schema, Struct } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import type { Consequence } from "#domain/Consequences";
import { allRights, common, isCopied, Rights } from "#domain/ContactRights";
import type { FieldKey } from "#domain/CustomFields";
import { type ContactId, type CustomerId, type MergerId, UserId } from "#domain/Ids";
import { type AccountMerger, MergerFact, type MergerSide, splittableFor } from "#domain/Mergers";
import type { OpenMessage } from "#domain/Message";
import { Email } from "#domain/Text";
import { AccountMailKind, type NewsChoice } from "#domain/Vocabulary";

import * as Accounts from "./Accounts.ts";
import * as Authors from "./Authors.ts";
import * as Consequences from "./Consequences.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { setOf } from "./Erasure.ts";
import * as Finality from "./Finality.ts";
import { Holders } from "./Holders.ts";
import * as Invitations from "./Invitations.ts";
import { Jobs, mail } from "./Jobs.ts";
import * as JobStore from "./JobStore.ts";
import * as Ledger from "./Ledger.ts";
import { isProven, proof } from "./Logins.ts";
import * as Mergers from "./Mergers.ts";
import {
  Account,
  asked,
  audit,
  type Customer,
  first,
  known,
  lockAccounts,
  ofAccount,
  Office,
  office,
  present,
  withAccount,
} from "./Operation.ts";
import * as Payments from "./Payments.ts";
import * as Search from "./Search.ts";
import { permitted } from "./Staff.ts";
import * as Totals from "./Totals.ts";

const { contacts, customers, formerAccounts, handovers, mergerRecords, mergers } = tables;

type MergedRecordKind = typeof mergerRecords.$inferSelect.kind;

/** What counts of an account that is no more: what is written down there, and what is filled in for its custom fields. */
interface Taken {
  readonly facts: ReadonlyArray<MergerFact>;
  readonly answers: ReadonlyArray<FieldKey>;
}
const nothing: Taken = { facts: [], answers: [] };

/** The primary key of a row, or all of it if the table has none. */
const keyOf = (table: PgTable) => {
  const { columns, primaryKeys } = getTableConfig(table);
  const named = Array.flatMap(primaryKeys, (key) => key.columns);
  const key = Array.isReadonlyArrayNonEmpty(named) ? named : Array.filter(columns, ({ primary }) => primary);
  return Array.isReadonlyArrayNonEmpty(key)
    ? sql`jsonb_build_object(${sql.join(
        Array.map(key, (column) => sql`${column.name}::text, ${column}`),
        sql`, `,
      )})`
    : sql`to_jsonb(${table})`;
};

/** Writes down of some rows whose they were, or what they say. */
const note = Effect.fnUntraced(function* (
  mergerId: MergerId,
  table: PgTable,
  kind: MergedRecordKind,
  row: SQL,
  which: SQL | undefined,
) {
  const writer = yield* Writer;
  yield* writer.insert(mergerRecords).select(
    writer
      .select({
        mergerId: sql`${mergerId}::uuid`.as("merger_id"),
        holder: sql`${getTableName(table)}::text`.as("holder"),
        key: keyOf(table).as("key"),
        kind: sql`${kind}::merged_record_kind`.as("kind"),
        row: row.as("row"),
      })
      .from(table)
      .where(which),
  );
});

/**
 * Takes rows out of their table, for which there is no room, and keeps them for whoever splits the two again, together
 * with whatever has to be known of them then.
 */
const putAside = Effect.fnUntraced(function* (
  mergerId: MergerId,
  table: PgTable,
  which: SQL | undefined,
  besides: SQL = sql`'{}'::jsonb`,
) {
  const writer = yield* Writer;
  yield* note(mergerId, table, "aside", sql`to_jsonb(${table}) || ${besides}`, which);
  yield* writer.delete(table).where(which);
});

/** Writes down what a column of some rows says, which is about to say something else. */
const noteChange = (mergerId: MergerId, column: PgColumn, became: SQL, which: SQL | undefined) =>
  note(
    mergerId,
    getColumnTable(column),
    "changed",
    sql`jsonb_build_object('was', jsonb_build_object(${column.name}::text, ${column}),
      'became', jsonb_build_object(${column.name}::text, ${became}))`,
    which,
  );

/** Does something to a row, and writes down whatever it says differently after that. */
const noting = <A, E, R>(mergerId: MergerId, table: PgTable, which: SQL | undefined, work: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const writer = yield* Writer;
    const [before] = yield* writer
      .select({ row: sql<string>`to_jsonb(${table})::text` })
      .from(table)
      .where(which);
    const result = yield* work;
    const changed = sql`(select jsonb_build_object('was', jsonb_object_agg(name, was -> name),
        'became', jsonb_object_agg(name, to_jsonb(${table}) -> name))
      from (select ${before?.row}::jsonb as was) as former, jsonb_object_keys(was) as name
      where was -> name is distinct from to_jsonb(${table}) -> name having count(*) > 0)`;
    yield* note(mergerId, table, "changed", changed, and(which, sql`${changed} is not null`));
    return result;
  });

/**
 * Makes two accounts one. Everything of the account that is merged becomes that of the one that remains, as it is, and
 * the first account is no more. For some days they can be split again: until then it is known of each record whose it was.
 * Amounts are not converted: the database moves the books only to an account of the same currency.
 */
export const merge = Effect.fn("Merging.merge")(function* (
  mergedId: CustomerId,
  remainingId: CustomerId,
  taken: Taken = nothing,
) {
  const writer = yield* Writer;
  const { today } = yield* Office;
  // What either of them has taken in before is a part of it from now on.
  for (const { id } of yield* lockAccounts([mergedId, remainingId])) yield* withAccount(id)(Finality.finish());
  const accounts = yield* lockAccounts([mergedId, remainingId]);
  const accountOf = (id: CustomerId) =>
    asked(Effect.succeed(Option.getOrUndefined(Array.findFirst(accounts, (found) => found.id === id)))).pipe(
      Effect.flatMap(present),
    );
  const merged = yield* accountOf(mergedId);
  const remaining = yield* accountOf(remainingId);
  if (mergedId === remainingId) return yield* Ledger.refuse("accounts_same");
  if (remaining.status === "closed" && merged.status !== "closed") return yield* Ledger.refuse("account_closed");
  const { id } = yield* known(
    first(
      writer
        .insert(mergers)
        .select(
          writer
            .select({
              customerId: sql`${remainingId}::uuid`.as("customer_id"),
              formerId: sql`${customers.id}`.as("former_id"),
              ownerId: sql`${customers.ownerId}`.as("owner_id"),
              former: sql`to_jsonb(${customers})`.as("former"),
              until: sql`${CalendarDate.addDays(today, splittableFor)}::date`.as("until"),
            })
            .from(customers)
            .where(eq(customers.id, mergedId)),
        )
        .returning({ id: mergers.id }),
    ),
  );
  yield* writer.insert(mergerRecords).select(
    writer
      .select({
        mergerId: sql`${id}::uuid`.as("merger_id"),
        holder: sql`holder`.as("holder"),
        key: sql`key`.as("key"),
        kind: sql`'between'::merged_record_kind`.as("kind"),
        row: sql`null::jsonb`.as("row"),
      })
      .from(sql`crossings(${mergedId}, ${remainingId}, ${id})`),
  );
  yield* writer.select({ noted: sql`true` }).from(sql`note_records(${id}, ${remainingId}, 'own')`);
  yield* writer.update(customers).set({ payerId: null }).where(eq(customers.id, mergedId));
  const owners = yield* bringPeople(id, merged, remaining);
  yield* bringAffiliate(id, mergedId, remainingId);
  yield* makeRoom(id, mergedId, remainingId, taken.answers);
  yield* writer.select({ noted: sql`true` }).from(sql`note_records(${id}, ${mergedId}, 'moved')`);
  yield* writer.select({ moved: sql`true` }).from(sql`move_account(${mergedId}, ${remainingId})`);
  yield* redirectCopies(id, mergedId, remainingId);
  yield* writer.delete(customers).where(eq(customers.id, mergedId));
  yield* writer.insert(formerAccounts).values({ id: mergedId, customerId: remainingId });
  yield* note(id, formerAccounts, "made", sql`null::jsonb`, eq(formerAccounts.id, mergedId));
  yield* audit({ _tag: "CustomersMerged", from: merged.name, fromId: mergedId }, remainingId);
  yield* withAccount(remainingId)(noting(id, customers, eq(customers.id, remainingId), takeOver(merged, taken.facts)));
  yield* tell(owners, { _tag: "AccountsMerged", customerId: remainingId, other: merged.name, email: merged.email });
  return remainingId;
});

const tell = (owners: ReadonlyArray<UserId>, message: OpenMessage) =>
  Effect.forEach(owners, (id) => mail({ _tag: "Person", person: { _tag: "User", id } }, message), { discard: true });

/** Writes down for the account what was written down for the one that it has taken in. */
const takeOver = Effect.fnUntraced(function* (merged: Customer, facts: ReadonlyArray<MergerFact>) {
  const told = Array.filter(facts, (fact) => fact !== "email");
  if (Array.isReadonlyArrayNonEmpty(told)) yield* Accounts.edit(Struct.pick(merged, told));
  if (Array.contains(facts, "email")) yield* Accounts.moveTo(merged.email);
  // Whoever wants one mail with news in a quarter gets no second one because of this.
  const writer = yield* Writer;
  const { customer } = yield* Account;
  yield* writer
    .update(customers)
    .set({ newsOn: sql`greatest(${customers.newsOn}, ${merged.newsOn}::date)` })
    .where(eq(customers.id, customer.id));
});

/** Has an account get no more mails with news than that. */
const limitNews = Effect.fnUntraced(function* (news: NewsChoice) {
  const { customer } = yield* Account;
  yield* Accounts.chooseNews(Mergers.fewest(customer.marketing, news));
});

/**
 * What was in both accounts is in the one that both have become only once, and the other is put aside. Whoever was shown
 * out of that one since, and whatever was removed there, is so in both.
 */
const forgetGone = Effect.fnUntraced(function* (mergerId: MergerId, { id, ownerId }: Customer) {
  const writer = yield* Writer;
  const { payMethods } = tables;
  const { holder, kind, row } = mergerRecords;
  const isPerson = or(
    sql`${contacts.userId}::text = ${row} ->> 'user_id'`,
    sql`${contacts.email} = ${row} ->> 'email'`,
    sql`${ownerId}::text = ${row} ->> 'user_id'`,
  );
  const person = writer
    .select({ id: customers.id })
    .from(customers)
    .leftJoin(contacts, eq(contacts.customerId, customers.id))
    .where(and(eq(customers.id, id), isPerson));
  const method = writer
    .select({ id: payMethods.id })
    .from(payMethods)
    .where(
      and(
        eq(payMethods.customerId, id),
        sql`${payMethods.gateway} = ${row} ->> 'gateway'`,
        sql`${payMethods.digest}::text = ${row} ->> 'digest'`,
      ),
    );
  yield* writer
    .delete(mergerRecords)
    .where(
      and(
        eq(mergerRecords.mergerId, mergerId),
        eq(kind, "aside"),
        or(
          and(eq(holder, getTableName(contacts)), notExists(person)),
          and(eq(holder, getTableName(payMethods)), notExists(method)),
        ),
      ),
    );
});

/** What was noted of a contact who was put aside, of whom a place stayed in the other account. */
const Paired = Schema.fromJsonString(
  Schema.Struct({
    user_id: Schema.NullOr(UserId),
    email: Email,
    rights: Schema.NullOr(Rights),
    beside: Schema.NullOr(Rights),
    copies: Schema.Array(AccountMailKind),
  }),
);

/** What such a contact says instead, who comes back with less. What was let for a while or asked for is over then. */
const Narrowed = Schema.fromJsonString(
  Schema.Struct({
    rights: Rights,
    copies: Schema.Array(AccountMailKind),
    grants: Schema.Tuple([]),
    request: Schema.Null,
  }),
);

/**
 * Whoever had a place in both has one since they are one. If something was taken from them there, they come back to the
 * other one with no more than that place still lets them do, and not at all if that is nothing.
 */
const takeAlong = Effect.fnUntraced(function* (mergerId: MergerId, { id }: Customer) {
  const { read } = yield* Database;
  const writer = yield* Writer;
  const { holder, key, kind, row } = mergerRecords;
  const paired = yield* writer
    .select({ key: sql<string>`${key}::text`, row: sql<string>`${row}::text` })
    .from(mergerRecords)
    .where(
      and(
        eq(mergerRecords.mergerId, mergerId),
        eq(kind, "aside"),
        eq(holder, getTableName(contacts)),
        sql`${row} ? 'beside'`,
      ),
    );
  yield* Effect.forEach(
    paired,
    Effect.fnUntraced(function* (noted) {
      const { beside, copies, email, rights, user_id } = yield* Effect.orDie(Schema.decodeEffect(Paired)(noted.row));
      if (beside === null || rights === null) return;
      const places = yield* read.query.contacts.findMany({
        where: { customerId: id, OR: [{ email }, ...(user_id === null ? [] : [{ userId: user_id }])] },
        columns: { rights: true },
      });
      // Whoever has no place at all any more has been forgotten before.
      const now = Array.head(places).pipe(Option.flatMapNullishOr((place) => place.rights));
      const still = (held: Rights) => Option.flatMap(now, (current) => common(held, current));
      if (Equal.equals(still(beside), Option.some(beside))) return;
      const isIt = and(
        eq(mergerRecords.mergerId, mergerId),
        eq(holder, getTableName(contacts)),
        eq(kind, "aside"),
        sql`${key} = ${noted.key}::jsonb`,
      );
      const left = still(rights);
      if (Option.isNone(left)) {
        yield* writer.delete(mergerRecords).where(isIt);
      } else {
        const instead = yield* Effect.orDie(
          Schema.encodeEffect(Narrowed)({
            rights: left.value,
            copies: Array.filter(copies, isCopied(left.value)),
            grants: [],
            request: null,
          }),
        );
        yield* writer
          .update(mergerRecords)
          .set({ row: sql`${row} || ${instead}::jsonb` })
          .where(isIt);
      }
    }),
    { discard: true },
  );
});

/** Tells of a person whether they belong to the account that came to this one, and not to this one, or nothing if that is open. */
const belonging = Effect.fnUntraced(function* (mergerId: MergerId, theirOwner: UserId, { id, ownerId }: Customer) {
  const { read } = yield* Database;
  const noted = yield* read
    .select({ kind: mergerRecords.kind, contactId: sql<ContactId>`${mergerRecords.key} ->> 'id'` })
    .from(mergerRecords)
    .where(and(eq(mergerRecords.mergerId, mergerId), eq(mergerRecords.holder, getTableName(contacts))));
  const aside = yield* read
    .select({ userId: sql<UserId | null>`${mergerRecords.row} ->> 'user_id'` })
    .from(mergerRecords)
    .where(
      and(
        eq(mergerRecords.mergerId, mergerId),
        eq(mergerRecords.holder, getTableName(contacts)),
        eq(mergerRecords.kind, "aside"),
      ),
    );
  const came = new Set(
    Array.flatMap(noted, ({ contactId, kind }) => (kind === "moved" || kind === "made" ? [contactId] : [])),
  );
  const people = yield* read.query.contacts.findMany({
    where: { customerId: id },
    columns: { id: true, userId: true },
  });
  const [theirs, ours] = Array.partition(people, (contact) =>
    came.has(contact.id) ? Result.succeed(contact.userId) : Result.fail(contact.userId),
  );
  const members = { ours: new Set(ours), theirs: new Set([...theirs, ...Array.map(aside, Struct.get("userId"))]) };
  return (userId: UserId): Option.Option<boolean> => {
    // Whoever owns one of the two pays for that one, also if they are in the other one too.
    if ((userId === theirOwner) !== (userId === ownerId)) return Option.some(userId === theirOwner);
    const isTheirs = members.theirs.has(userId);
    return isTheirs === members.ours.has(userId) ? Option.none() : Option.some(isTheirs);
  };
});

/**
 * A payment method that was left with both accounts since they are one goes to that of whoever has left it. If that is
 * not known, or if they belong to both or to neither, nobody can say who would pay with it, so it is forgotten.
 */
const shareMethods = Effect.fnUntraced(function* (mergerId: MergerId, theirOwner: UserId, customer: Customer) {
  const { read } = yield* Database;
  const { payMethods } = tables;
  const isShared = yield* Mergers.sharedBy(customer.id);
  const kept = yield* read.query.payMethods.findMany({
    where: { customerId: customer.id },
    columns: { id: true, userId: true },
  });
  const isTheirs = yield* belonging(mergerId, theirOwner, customer);
  const shared = Array.map(
    Array.filter(kept, (method) => isShared(method.id)),
    ({ id, userId }) => ({ id, isTheirs: Option.flatMap(Option.fromNullOr(userId), isTheirs) }),
  );
  const those = (which: (isTheirs: Option.Option<boolean>) => boolean) =>
    Array.flatMap(shared, (method) => (which(method.isTheirs) ? [method.id] : []));
  const unknown = those(Option.isNone);
  if (Array.isReadonlyArrayNonEmpty(unknown)) yield* Payments.forgetSome(unknown);
  const moved = those(Option.contains(true));
  if (Array.isReadonlyArrayNonEmpty(moved))
    yield* note(mergerId, payMethods, "moved", sql`null::jsonb`, inArray(payMethods.id, moved));
});

/**
 * Makes two accounts again of one that has taken in another. Each gets back what it had, and what is new goes with what
 * it names, or stays. What names something of both cannot be told apart, so then they stay one. Answers which account is
 * there again.
 */
export const split = Effect.fn("Merging.split")(function* () {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { former, formerId, id, news, ownerId } = yield* asked(Mergers.openOf(customer.id));
  if (Option.isSome(yield* Mergers.hindranceOf(id))) return yield* Ledger.refuse("accounts_grown_together");
  yield* forgetGone(id, customer);
  yield* takeAlong(id, customer);
  yield* shareMethods(id, ownerId, customer);
  // Whoever it was offered to may be in the other one from now on.
  yield* writer.delete(handovers).where(eq(handovers.customerId, customer.id));
  // Staff who see it as its customer do not see what of it goes.
  const { sessions } = tables;
  yield* writer.delete(sessions).where(and(eq(sessions.customerId, customer.id), isNotNull(sessions.errandId)));
  const { theirs } = yield* known(
    first(writer.select({ theirs: sql<string>`theirs::text` }).from(sql`split_account(${id}) as theirs`)),
  );
  // What only names records of the other account names that one again.
  const isTheirs = (key: PgColumn, names: PgColumn) =>
    sql`(${theirs}::jsonb ? ${key}::text or mentions(${names}, ${theirs}::jsonb))`;
  yield* rename(customer.id, formerId, isTheirs);
  yield* Jobs.use((jobs) => jobs.redirect(customer.id, formerId, theirs));
  if (news !== null) yield* withAccount(formerId)(limitNews(news));
  yield* audit({ _tag: "CustomersSplit", from: former.name, fromId: formerId }, customer.id);
  yield* audit({ _tag: "CustomersSplit", from: customer.name, fromId: customer.id }, formerId);
  yield* tell([customer.ownerId], {
    _tag: "AccountsSplit",
    customerId: customer.id,
    other: former.name,
    email: former.email,
  });
  if (ownerId !== customer.ownerId)
    yield* tell([ownerId], {
      _tag: "AccountsSplit",
      customerId: formerId,
      other: customer.name,
      email: customer.email,
    });
  return formerId;
});

/** Whose words count is said by the sides of the two. What goes is taken only where that is the one that goes. */
const wanted = ({ answers, facts, remains }: AccountMerger): Taken => {
  const isGone = (side: MergerSide = remains) => side !== remains;
  return {
    facts: Array.filter(MergerFact.literals, (fact) => isGone(facts[fact])),
    answers: Array.filter(Struct.keys(answers), (key) => isGone(answers[key])),
  };
};

/** Makes one account of the one that a request is about and another one. */
export const mergeAs = (id: CustomerId, merger: AccountMerger) =>
  merger.remains === "this" ? merge(merger.otherId, id, wanted(merger)) : merge(id, merger.otherId, wanted(merger));

/**
 * What would come of that, at once and as soon as it cannot be taken back any more. What others keep elsewhere cannot be
 * taken back at all, so they are not asked.
 */
export const foresee = Effect.fn("Merging.foresee")(function* (id: CustomerId, merger: AccountMerger) {
  const { today } = yield* office;
  const until = CalendarDate.addDays(today, splittableFor);
  const on = CalendarDate.addDays(until, 1);
  const found = yield* Consequences.foreseen(
    [id, merger.otherId],
    Effect.flatMap(mergeAs(id, merger), (remainingId) => withAccount(remainingId)(Finality.finish())),
  ).pipe(Effect.provideService(Holders, []));
  return [
    ...Array.map(found, (each): Consequence => (each._tag === "Settled" ? { ...each, on } : each)),
    { _tag: "Splittable", until } as const,
  ];
});

/** The account that this one has taken in, as long as that can be taken back, and what is in the way of it. */
export const view = Effect.gen(function* () {
  const { customer } = yield* Account;
  const merger = yield* Mergers.openOf(customer.id);
  if (merger === undefined) return null;
  const { former, id, until } = merger;
  const hindrance = yield* Mergers.hindranceOf(id);
  if (Option.isNone(hindrance)) return { former, until, hindrance: null };
  const { about } = hindrance.value;
  const shown = yield* Search.shownAll(about === null ? [] : [about]);
  return { former, until, hindrance: { record: Option.getOrNull(Array.head(HashMap.toValues(shown))) } };
});

const side = Effect.gen(function* () {
  const { read } = yield* Database;
  const {
    customer: { id },
  } = yield* Account;
  const may = yield* permitted;
  return {
    customer: yield* Accounts.staffView,
    totals: yield* Totals.ofCustomer,
    ...(may("services")
      ? { products: Array.map((yield* Accounts.productsOf([id]))[id] ?? [], Struct.pick(["name", "count"])) }
      : {}),
    mails: yield* read.$count(tables.emailLogs, eq(tables.emailLogs.customerId, id)),
  };
});

/** Two accounts beside each other. */
export const compare = Effect.fn("Merging.compare")(function* (id: CustomerId, otherId: CustomerId) {
  return { this: yield* ofAccount(id)(side), other: yield* ofAccount(otherId)(side) };
});

/**
 * Lets the people of the account that is merged into the one that remains. Its
 * owner becomes a contact with every right, and comes in by a mail if nothing
 * has shown yet that their address is theirs: anybody can sign up with the name
 * and the address of a customer. Who has a place there already keeps that, and
 * what they have asked and said follows them. Answers with the owners who come in as they are.
 */
const bringPeople = Effect.fnUntraced(function* (mergerId: MergerId, merged: Customer, remaining: Customer) {
  const writer = yield* Writer;
  const { invitations } = tables;
  const there = yield* writer.select().from(contacts).where(eq(contacts.customerId, remaining.id));
  const placeOf = (userId: UserId | null, email: Email) =>
    Option.getOrUndefined(
      Array.findFirst(there, (each) => (userId !== null && each.userId === userId) || each.email === email),
    );

  const { read } = yield* Database;
  const owner = yield* known(
    read.query.users.findFirst({
      ...proof,
      columns: { ...proof.columns, name: true, language: true },
      where: { id: merged.ownerId },
    }),
  );
  const isTheirs = isProven(owner);
  if (merged.ownerId !== remaining.ownerId) {
    const place = placeOf(owner.id, owner.email);
    const { now } = yield* Office;
    const letIn = {
      userId: isTheirs ? owner.id : null,
      joinedAt: isTheirs ? now : null,
      rights: allRights,
    };
    const contact =
      place ??
      (yield* known(
        first(
          writer
            .insert(contacts)
            .values({
              ...letIn,
              ...Struct.pick(owner, ["email", "language", "name"]),
              customerId: remaining.id,
              copies: [],
            })
            .returning(),
        ),
      ));
    const isIt = eq(contacts.id, contact.id);
    if (place === undefined) yield* note(mergerId, contacts, "made", sql`null::jsonb`, isIt);
    if (place?.userId === null) yield* noting(mergerId, contacts, isIt, writer.update(contacts).set(letIn).where(isIt));
    if (isTheirs) yield* putAside(mergerId, invitations, eq(invitations.contactId, contact.id));
    else if (contact.userId === null) yield* Invitations.send(contact);
    const theirs = sql`${contact.id}::uuid`;
    for (const { table, which } of yield* Authors.ofOwner(merged.id))
      yield* noteChange(mergerId, table.contactId, theirs, which);
    yield* Authors.handOver(merged.id, contact.id);
  }

  const coming = yield* writer.select().from(contacts).where(eq(contacts.customerId, merged.id));
  yield* Effect.forEach(
    coming,
    Effect.fnUntraced(function* ({ email, id, userId }) {
      const place = placeOf(userId, email);
      const isOwner = userId === remaining.ownerId;
      if (place === undefined && !isOwner) return;
      const contactId = isOwner || place === undefined ? null : place.id;
      yield* writer.select({ passed: sql`true` }).from(sql`pass_on(${mergerId}, 'contacts', ${id}, ${contactId})`);
      yield* putAside(mergerId, invitations, eq(invitations.contactId, id));
      // What the place that stays lets them do now tells later whether something was taken from them there.
      const beside =
        contactId === null
          ? undefined
          : sql`jsonb_build_object('beside', ${writer.select({ rights: contacts.rights }).from(contacts).where(eq(contacts.id, contactId))})`;
      yield* putAside(mergerId, contacts, eq(contacts.id, id), beside);
    }),
    { discard: true },
  );
  return Array.dedupe([remaining.ownerId, ...(isTheirs ? [merged.ownerId] : [])]);
});

/** An account is one affiliate at most. If both are, what the merged one has earned is earned by the other. */
const bringAffiliate = Effect.fnUntraced(function* (mergerId: MergerId, mergedId: CustomerId, remainingId: CustomerId) {
  const writer = yield* Writer;
  const { affiliates, affiliateVisits, commissions, payouts, referrals } = tables;
  const affiliateOf = (customerId: CustomerId) =>
    first(writer.select().from(affiliates).where(eq(affiliates.customerId, customerId)));
  const from = yield* affiliateOf(mergedId);
  const into = yield* affiliateOf(remainingId);
  if (from === undefined || into === undefined) return;
  yield* Effect.forEach(
    [referrals, commissions, payouts],
    Effect.fnUntraced(function* (table) {
      const theirs = eq(table.affiliateId, from.id);
      yield* noteChange(mergerId, table.affiliateId, sql`${into.id}::uuid`, theirs);
      yield* writer.update(table).set({ affiliateId: into.id }).where(theirs);
    }),
    { discard: true },
  );
  yield* putAside(mergerId, affiliateVisits, eq(affiliateVisits.affiliateId, from.id));
  yield* putAside(mergerId, affiliates, eq(affiliates.id, from.id));
});

/**
 * Takes away of the account that is merged what an account has only once and
 * the other has already: a payment method, what was filled in for a custom
 * field, a mail of a campaign, a line in the list of the daily work. The
 * database knows what that is, and here is what else has to give way. Who is
 * in it signs in to the other from then on.
 */
const makeRoom = Effect.fnUntraced(function* (
  mergerId: MergerId,
  mergedId: CustomerId,
  remainingId: CustomerId,
  /** The custom fields of which that counts which is filled in for the merged one, be it nothing. */
  taken: ReadonlyArray<FieldKey>,
) {
  const writer = yield* Writer;
  const {
    fields,
    fieldValues,
    ignoredDuplicates,
    issueFollowings,
    payMethods,
    serverFollowings,
    sessionAccounts,
    sessions,
    stockWaits,
    tokens,
  } = tables;
  // Neither was offered to anybody together with the other. That ends for good, as nobody sees it in the meantime.
  yield* writer.delete(handovers).where(inArray(handovers.customerId, [mergedId, remainingId]));
  // What both wait for is waited for by the one that stays, and what was kept for the other is for whoever comes next.
  const theirs = alias(stockWaits, "theirs");
  yield* writer
    .delete(stockWaits)
    .where(
      and(
        eq(stockWaits.customerId, mergedId),
        inArray(
          stockWaits.productId,
          writer.select({ productId: theirs.productId }).from(theirs).where(eq(theirs.customerId, remainingId)),
        ),
      ),
    );
  // Whom they were not the same as is to be asked anew of the one that they are now.
  yield* putAside(
    mergerId,
    ignoredDuplicates,
    or(eq(ignoredDuplicates.olderId, mergedId), eq(ignoredDuplicates.newerId, mergedId)),
  );
  const methods = alias(payMethods, "there");
  // Those of the account that stays are charged before those that come to it.
  const last = writer
    .select({ position: max(methods.position) })
    .from(methods)
    .where(eq(methods.customerId, remainingId));
  const position = sql`${payMethods.position} + coalesce((${last}), -1) + 1`;
  const isTheirMethod = eq(payMethods.customerId, mergedId);
  yield* noteChange(mergerId, payMethods.position, position, isTheirMethod);
  yield* writer.update(payMethods).set({ position }).where(isTheirMethod);
  yield* putAside(
    mergerId,
    fieldValues,
    and(
      eq(fieldValues.customerId, remainingId),
      inArray(
        fieldValues.fieldId,
        writer
          .select({ id: fields.id })
          .from(fields)
          .where(inArray(fields.key, [...taken])),
      ),
    ),
  );
  // What is followed of the network is what the account that stays has chosen.
  yield* putAside(mergerId, serverFollowings, eq(serverFollowings.customerId, mergedId));
  yield* putAside(mergerId, issueFollowings, eq(issueFollowings.customerId, mergedId));
  // Nobody comes into the other one unseen, also if they are in both already.
  yield* writer.delete(sessionAccounts).where(eq(sessionAccounts.customerId, mergedId));
  yield* writer.delete(sessions).where(eq(sessions.customerId, mergedId));
  yield* writer.delete(tokens).where(eq(tokens.customerId, mergedId));
  yield* writer.select({ made: sql`true` }).from(sql`make_way(${mergerId}, ${mergedId}, ${remainingId})`);
});

/** Has mails that were sent, and jobs that were tried or given up, name one account in the place of another. */
const rename = Effect.fnUntraced(function* (
  from: CustomerId,
  to: CustomerId,
  isMeant: (key: PgColumn, names: PgColumn) => SQL,
) {
  const writer = yield* Writer;
  const { attempts, digestEntries, emailLogs, failures, hookDeliveries } = tables;
  const renamed = (column: PgColumn) => sql`replace(${column}::text, ${from}, ${to})`;
  const json = (column: PgColumn) => sql`${renamed(column)}::jsonb`;
  yield* writer
    .update(emailLogs)
    .set({ names: json(emailLogs.names), content: json(emailLogs.content) })
    .where(isMeant(emailLogs.id, emailLogs.names));
  yield* writer
    .update(attempts)
    .set({ names: json(attempts.names) })
    .where(isMeant(attempts.jobId, attempts.names));
  yield* writer
    .update(digestEntries)
    .set({ names: json(digestEntries.names), link: renamed(digestEntries.link) })
    .where(isMeant(digestEntries.id, digestEntries.names));
  // An event may still be sent, or be sent again.
  yield* writer
    .update(hookDeliveries)
    .set({ event: json(hookDeliveries.event) })
    .where(isMeant(hookDeliveries.id, hookDeliveries.event));
  const failed = yield* writer
    .select({ id: failures.id, job: failures.job })
    .from(failures)
    .where(isMeant(failures.id, failures.names));
  yield* Effect.forEach(
    failed,
    Effect.fnUntraced(function* ({ id, job }) {
      yield* writer
        .update(failures)
        .set({
          ...(yield* JobStore.redirect(job, from, to)),
          matter: json(failures.matter),
        })
        .where(eq(failures.id, id));
    }),
    { discard: true },
  );
});

/** Has the jobs and mails that name the account that is merged name the one that remains, so that they still go out. */
const redirectCopies = Effect.fnUntraced(function* (mergerId: MergerId, mergedId: CustomerId, remainingId: CustomerId) {
  const writer = yield* Writer;
  const { attempts, digestEntries, emailLogs, failures, hookDeliveries, staffNotes, todos, watches } = tables;
  const merged = setOf([mergedId]);
  const isWatched = sql`${watches.about} ->> 'id' = ${mergedId}`;
  const watchers = yield* writer.select().from(watches).where(isWatched);
  yield* putAside(mergerId, watches, isWatched);
  const about = { _tag: "Customer", id: remainingId } as const;
  if (Array.isReadonlyArrayNonEmpty(watchers)) {
    const added = yield* writer
      .insert(watches)
      .values(Array.map(watchers, ({ adminId, since }) => ({ adminId, about, since })))
      .onConflictDoNothing()
      .returning({ adminId: watches.adminId });
    const admins = Array.map(added, Struct.get("adminId"));
    yield* note(
      mergerId,
      watches,
      "made",
      sql`null::jsonb`,
      and(inArray(watches.adminId, admins), sql`${watches.about} ->> 'id' = ${remainingId}`),
    );
  }
  yield* Effect.forEach(
    [staffNotes, todos],
    Effect.fnUntraced(function* (table) {
      const isAbout = sql`${table.about} ->> 'id' = ${mergedId}`;
      const became = sql`jsonb_build_object('_tag', 'Customer', 'id', ${remainingId}::text)`;
      yield* noteChange(mergerId, table.about, became, isAbout);
      yield* writer.update(table).set({ about }).where(isAbout);
    }),
    { discard: true },
  );
  for (const names of [attempts.names, digestEntries.names, failures.names, hookDeliveries.event])
    yield* note(mergerId, getColumnTable(names), "moved", sql`null::jsonb`, sql`mentions(${names}, ${merged})`);
  // A mail to staff can be about an account and belong to none.
  const isToOthers = and(isNull(emailLogs.customerId), sql`mentions(${emailLogs.names}, ${merged})`);
  yield* note(mergerId, emailLogs, "moved", sql`null::jsonb`, isToOthers);
  yield* rename(mergedId, remainingId, (_, names) => sql`mentions(${names}, ${merged})`);
  yield* Jobs.use((jobs) => jobs.redirect(mergedId, remainingId));
});
