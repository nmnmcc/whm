/**
 * Making two accounts one. Everything of the one goes to the other, as it is, and the first is no more. Nothing is asked
 * of a server, a panel or a registrar.
 */
import { and, eq, exists, inArray, max, or, sql } from "drizzle-orm";
import { alias, type PgColumn } from "drizzle-orm/pg-core";
import { Array, Effect, Option, Struct } from "effect";

import { allRights } from "#domain/ContactRights";
import type { FieldKey } from "#domain/CustomFields";
import type { CustomerId, UserId } from "#domain/Ids";
import { type AccountMerger, MergerFact, type MergerSide } from "#domain/Mergers";
import type { Email } from "#domain/Text";

import * as Accounts from "./Accounts.ts";
import * as Consequences from "./Consequences.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { Holders, setOf, together } from "./Erasure.ts";
import * as Invitations from "./Invitations.ts";
import * as Invoices from "./Invoices.ts";
import { Jobs, mail } from "./Jobs.ts";
import * as JobStore from "./JobStore.ts";
import * as Ledger from "./Ledger.ts";
import { isProven, proof } from "./Logins.ts";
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
  present,
  withAccount,
} from "./Operation.ts";
import { permitted } from "./Staff.ts";
import * as Support from "./Support.ts";
import * as Totals from "./Totals.ts";

const { contacts, customers } = tables;

/** What counts of an account that is no more: what is written down there, and what is filled in for its custom fields. */
interface Taken {
  readonly facts: ReadonlyArray<MergerFact>;
  readonly answers: ReadonlyArray<FieldKey>;
}
const nothing: Taken = { facts: [], answers: [] };

/**
 * Makes two accounts one, which cannot be undone. Everything of the account
 * that is merged becomes that of the one that remains, as it is, and the first
 * account is no more. Amounts are not converted: the database moves the books
 * only to an account of the same currency.
 */
export const merge = Effect.fn("Merging.merge")(function* (
  mergedId: CustomerId,
  remainingId: CustomerId,
  taken: Taken = nothing,
) {
  const writer = yield* Writer;
  const locked = yield* lockAccounts([mergedId, remainingId]);
  const lockedOf = (id: CustomerId) =>
    asked(Effect.succeed(Option.getOrUndefined(Array.findFirst(locked, (found) => found.id === id)))).pipe(
      Effect.flatMap(present),
    );
  const merged = yield* lockedOf(mergedId);
  const remaining = yield* lockedOf(remainingId);
  if (mergedId === remainingId) return yield* Ledger.refuse("accounts_same");
  if (remaining.status === "closed" && merged.status !== "closed") return yield* Ledger.refuse("account_closed");
  yield* together((holder) => holder.merge(mergedId, remainingId));
  yield* writer.update(customers).set({ payerId: null }).where(eq(customers.id, mergedId));
  const owners = yield* bringPeople(merged, remaining);
  yield* bringAffiliate(mergedId, remainingId);
  yield* makeRoom(mergedId, remainingId, taken.answers);
  yield* writer.select({ moved: sql`true` }).from(sql`move_account(${mergedId}, ${remainingId})`);
  yield* redirectCopies(mergedId, remainingId);
  yield* writer.delete(customers).where(eq(customers.id, mergedId));
  yield* audit({ _tag: "CustomersMerged", from: merged.name, fromId: mergedId }, remainingId);
  yield* withAccount(remainingId)(Effect.andThen(takeOver(merged, taken.facts), payOpen));
  const { email, name } = merged;
  const message = { _tag: "AccountsMerged", customerId: remainingId, former: name, email } as const;
  yield* Effect.forEach(owners, (id) => mail({ _tag: "Person", person: { _tag: "User", id } }, message), {
    discard: true,
  });
  return remainingId;
});

/** Writes down for the account what was written down for the one that it has taken in. */
const takeOver = Effect.fnUntraced(function* (merged: Customer, facts: ReadonlyArray<MergerFact>) {
  const told = Array.filter(facts, (fact) => fact !== "email");
  if (Array.isReadonlyArrayNonEmpty(told)) yield* Accounts.edit(Struct.pick(merged, told));
  if (Array.contains(facts, "email")) yield* Accounts.moveTo(merged.email);
});

/** Pays the open invoices with the credit, the one that is due first before all others, if new ones are paid so too. */
const payOpen = Effect.gen(function* () {
  if (!(yield* Invoices.appliesCredit)) return;
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const open = yield* writer.query.invoices.findMany({
    where: { customerId: customer.id, status: "unpaid" },
    with: Ledger.withLines,
    orderBy: { dueOn: "asc", id: "asc" },
  });
  yield* Effect.forEach(open, (invoice) => Invoices.payFromCredit(invoice), { discard: true });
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

/** What would come of that. What others keep elsewhere cannot be taken back, so they are not asked. */
export const foresee = (id: CustomerId, merger: AccountMerger) =>
  Consequences.foreseen([id, merger.otherId], mergeAs(id, merger)).pipe(Effect.provideService(Holders, []));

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
const bringPeople = Effect.fnUntraced(function* (merged: Customer, remaining: Customer) {
  const writer = yield* Writer;
  const { ticketReplies, tickets } = tables;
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
    if (place?.userId === null) yield* writer.update(contacts).set(letIn).where(eq(contacts.id, place.id));
    if (isTheirs) yield* Invitations.withdraw(contact.id);
    else if (contact.userId === null) yield* Invitations.send(contact);
    yield* Support.handOver(merged.id, contact.id);
  }

  const coming = yield* writer.select().from(contacts).where(eq(contacts.customerId, merged.id));
  yield* Effect.forEach(
    coming,
    Effect.fnUntraced(function* ({ email, id, userId }) {
      const place = placeOf(userId, email);
      const isOwner = userId === remaining.ownerId;
      if (place === undefined && !isOwner) return;
      const contactId = isOwner || place === undefined ? null : place.id;
      yield* writer.update(tickets).set({ contactId }).where(eq(tickets.contactId, id));
      yield* writer.update(ticketReplies).set({ contactId }).where(eq(ticketReplies.contactId, id));
      yield* writer.delete(contacts).where(eq(contacts.id, id));
    }),
    { discard: true },
  );
  return Array.dedupe([remaining.ownerId, ...(isTheirs ? [merged.ownerId] : [])]);
});

/** An account is one affiliate at most. If both are, what the merged one has earned is earned by the other. */
const bringAffiliate = Effect.fnUntraced(function* (mergedId: CustomerId, remainingId: CustomerId) {
  const writer = yield* Writer;
  const { affiliates, affiliateVisits, commissions, payouts, referrals } = tables;
  const affiliateOf = (customerId: CustomerId) =>
    first(writer.select().from(affiliates).where(eq(affiliates.customerId, customerId)));
  const from = yield* affiliateOf(mergedId);
  const into = yield* affiliateOf(remainingId);
  if (from === undefined || into === undefined) return;
  yield* Effect.forEach(
    [referrals, commissions, payouts],
    (table) => writer.update(table).set({ affiliateId: into.id }).where(eq(table.affiliateId, from.id)),
    { discard: true },
  );
  const visits = yield* writer
    .select({ month: affiliateVisits.month, visitors: affiliateVisits.visitors })
    .from(affiliateVisits)
    .where(eq(affiliateVisits.affiliateId, from.id));
  if (Array.isReadonlyArrayNonEmpty(visits)) {
    yield* writer
      .insert(affiliateVisits)
      .values(Array.map(visits, (visit) => ({ ...visit, affiliateId: into.id })))
      .onConflictDoUpdate({
        target: [affiliateVisits.affiliateId, affiliateVisits.month],
        set: { visitors: sql`${affiliateVisits.visitors} + excluded.visitors` },
      });
  }
  yield* writer.delete(affiliates).where(eq(affiliates.id, from.id));
});

/**
 * Takes away of the account that is merged what an account has only once and
 * the other has already: a payment method, what was filled in for a custom
 * field, a mail of a campaign, a line in the list of the daily work. Who is in
 * it signs in to the other from then on.
 */
const makeRoom = Effect.fnUntraced(function* (
  mergedId: CustomerId,
  remainingId: CustomerId,
  /** The custom fields of which that counts which is filled in for the merged one, be it nothing. */
  taken: ReadonlyArray<FieldKey>,
) {
  const writer = yield* Writer;
  const { handovers, ignoredDuplicates } = tables;
  // Neither was offered to anybody together with the other.
  yield* writer.delete(handovers).where(inArray(handovers.customerId, [mergedId, remainingId]));
  // Whom they were not the same as is to be asked anew of the one that they are now.
  yield* writer
    .delete(ignoredDuplicates)
    .where(or(eq(ignoredDuplicates.olderId, mergedId), eq(ignoredDuplicates.newerId, mergedId)));
  const {
    campaignExclusions,
    campaignRecipients,
    dailyEntries,
    fields,
    fieldValues,
    issueFollowings,
    payMethods,
    serverFollowings,
    sessionAccounts,
    sessions,
    tokens,
  } = tables;
  const [left, there, methods, entries, values] = [
    alias(campaignExclusions, "there"),
    alias(campaignRecipients, "there"),
    alias(payMethods, "there"),
    alias(dailyEntries, "there"),
    alias(fieldValues, "there"),
  ];
  yield* writer.delete(payMethods).where(
    and(
      eq(payMethods.customerId, mergedId),
      exists(
        writer
          .select()
          .from(methods)
          .where(
            and(
              eq(methods.customerId, remainingId),
              eq(methods.gateway, payMethods.gateway),
              eq(methods.digest, payMethods.digest),
            ),
          ),
      ),
    ),
  );
  // Those of the account that stays are charged before those that come to it.
  const last = writer
    .select({ position: max(methods.position) })
    .from(methods)
    .where(eq(methods.customerId, remainingId));
  yield* writer
    .update(payMethods)
    .set({ position: sql`${payMethods.position} + coalesce((${last}), -1) + 1` })
    .where(eq(payMethods.customerId, mergedId));
  yield* writer.delete(fieldValues).where(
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
  yield* writer.delete(fieldValues).where(
    and(
      eq(fieldValues.customerId, mergedId),
      exists(
        writer
          .select()
          .from(values)
          .where(and(eq(values.customerId, remainingId), eq(values.fieldId, fieldValues.fieldId))),
      ),
    ),
  );
  yield* writer.delete(campaignExclusions).where(
    and(
      eq(campaignExclusions.customerId, mergedId),
      exists(
        writer
          .select()
          .from(left)
          .where(and(eq(left.customerId, remainingId), eq(left.campaignId, campaignExclusions.campaignId))),
      ),
    ),
  );
  yield* writer.delete(campaignRecipients).where(
    and(
      eq(campaignRecipients.customerId, mergedId),
      exists(
        writer
          .select()
          .from(there)
          .where(and(eq(there.customerId, remainingId), eq(there.campaignId, campaignRecipients.campaignId))),
      ),
    ),
  );
  yield* writer.delete(dailyEntries).where(
    and(
      eq(dailyEntries.customerId, mergedId),
      exists(
        writer
          .select()
          .from(entries)
          .where(
            and(
              eq(entries.customerId, remainingId),
              eq(entries.runId, dailyEntries.runId),
              eq(entries.task, dailyEntries.task),
              ...Array.map(
                ["invoiceId", "orderId", "serviceId", "domainId"] as const,
                (subject) => sql`${entries[subject]} is not distinct from ${dailyEntries[subject]}`,
              ),
            ),
          ),
      ),
    ),
  );
  // What is followed of the network is what the account that stays has chosen.
  yield* writer.delete(serverFollowings).where(eq(serverFollowings.customerId, mergedId));
  yield* writer.delete(issueFollowings).where(eq(issueFollowings.customerId, mergedId));
  // Nobody comes into the other one unseen, also if they are in both already.
  yield* writer.delete(sessionAccounts).where(eq(sessionAccounts.customerId, mergedId));
  yield* writer.delete(sessions).where(eq(sessions.customerId, mergedId));
  yield* writer.delete(tokens).where(eq(tokens.customerId, mergedId));
});

/** Has the jobs and mails that name the account that is merged name the one that remains, so that they still go out. */
const redirectCopies = Effect.fnUntraced(function* (mergedId: CustomerId, remainingId: CustomerId) {
  const writer = yield* Writer;
  const { attempts, digestEntries, emailLogs, failures, hookDeliveries, todos, watches } = tables;
  const merged = setOf([mergedId]);
  const isWatched = (id: CustomerId) => sql`${watches.about} ->> 'id' = ${id}`;
  yield* writer
    .insert(watches)
    .select(
      writer
        .select({
          adminId: watches.adminId,
          about: sql`jsonb_build_object('_tag', 'Customer', 'id', ${remainingId}::text)`.as("about"),
          since: watches.since,
        })
        .from(watches)
        .where(isWatched(mergedId)),
    )
    .onConflictDoNothing();
  yield* writer.delete(watches).where(isWatched(mergedId));
  yield* writer
    .update(todos)
    .set({ about: { _tag: "Customer", id: remainingId } })
    .where(sql`${todos.about} ->> 'id' = ${mergedId}`);
  const renamed = (column: PgColumn) => sql`replace(${column}::text, ${mergedId}, ${remainingId})`;
  for (const log of [attempts, digestEntries, emailLogs]) {
    yield* writer
      .update(log)
      .set({ names: sql`${renamed(log.names)}::jsonb` })
      .where(sql`mentions(${log.names}, ${merged})`);
  }
  yield* writer
    .update(digestEntries)
    .set({ link: renamed(digestEntries.link) })
    .where(sql`position(${mergedId} in ${digestEntries.link}) > 0`);
  // An event may still be sent, or be sent again.
  yield* writer
    .update(hookDeliveries)
    .set({ event: sql`${renamed(hookDeliveries.event)}::jsonb` })
    .where(sql`mentions(${hookDeliveries.event}, ${merged})`);
  const failed = yield* writer
    .select({ id: failures.id, job: failures.job })
    .from(failures)
    .where(sql`mentions(${failures.names}, ${merged})`);
  yield* Effect.forEach(
    failed,
    Effect.fnUntraced(function* ({ id, job }) {
      yield* writer
        .update(failures)
        .set({
          ...(yield* JobStore.redirect(job, mergedId, remainingId)),
          matter: sql`${renamed(failures.matter)}::jsonb`,
        })
        .where(eq(failures.id, id));
    }),
    { discard: true },
  );
  yield* Jobs.use((jobs) => jobs.redirect(mergedId, remainingId));
});
