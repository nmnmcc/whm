/** The accounts that somebody gets into, with what waits in each. Of what they may not see there nothing is said. */
import { and, count, eq, gte, inArray, max, or, sql } from "drizzle-orm";
import { Array, Effect, HashMap, Option } from "effect";

import type { UserSession } from "#domain/Access";
import { kindsOfAccount } from "#domain/Accounts";
import type { Activity } from "#domain/Activity";
import * as Amount from "#domain/Amount";
import { permissionsAt } from "#domain/ContactRights";
import { NotFound } from "#domain/Errors";
import type { CustomerId, UserId } from "#domain/Ids";
import type { Leaving, OwnMembership } from "#domain/Users";
import { AccountMailKind, ContactPermission, OpenServiceStatus } from "#domain/Vocabulary";

import { otherReaders } from "./Accounts.ts";
import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as InvoiceList from "./InvoiceList.ts";
import { Account, ofAccount, Office } from "./Operation.ts";
import * as Reach from "./Reach.ts";
import * as Sessions from "./Sessions.ts";

const { activities, invoices, quotes, services } = tables;

/** Finds the row of each account. */
const byCustomer = <A extends { readonly customerId: CustomerId | null }>(rows: ReadonlyArray<A>) => {
  const found = HashMap.fromIterable(Array.map(rows, (row) => [row.customerId, row] as const));
  return (id: CustomerId) => Option.getOrUndefined(HashMap.get(found, id));
};

/** How somebody gets into their accounts, in the order of the names of these. */
const placesOf = Effect.fnUntraced(function* (userId: UserId, isKeptOut: boolean) {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const memberships = yield* Sessions.memberships(userId);
  const customers = yield* read.query.customers.findMany({
    where: { id: { in: Array.map(memberships, ({ id }) => id) } },
    columns: { id: true },
    with: {
      owner: { columns: { name: true } },
      money: { columns: { code: true, decimals: true } },
      contacts: { where: { userId }, columns: { id: true, lastLoginAt: true, rights: true, grants: true } },
    },
  });
  return Array.flatMap(memberships, (membership) =>
    Array.map(
      Array.filter(customers, ({ id }) => id === membership.id),
      ({ contacts, money, owner }) => {
        const contact = membership.isOwner ? null : (contacts[0] ?? null);
        const rights = contact?.rights ?? null;
        const permissions = contact === null ? ContactPermission.literals : permissionsAt(contact, now);
        return {
          membership,
          owner: owner?.name ?? null,
          money,
          rights,
          limit: contact === null ? null : Reach.limitOf(contact.id, rights),
          lastLoginAt: contact?.lastLoginAt ?? null,
          // Whoever has still to set up a second step sees nothing there before.
          permissions: isKeptOut || membership.needsSecondStep ? [] : permissions,
        };
      },
    ),
  );
});

type Place = Effect.Success<ReturnType<typeof placesOf>>[number];

const seeing = (places: ReadonlyArray<Place>, permission: ContactPermission) =>
  Array.filter(places, ({ permissions }) => Array.contains(permissions, permission));
const idsOf = (places: ReadonlyArray<Place>) => Array.map(places, ({ membership }) => membership.id);

/** What waits in the accounts, by which each finds its own. */
const waiting = Effect.fnUntraced(function* (userId: UserId, places: ReadonlyArray<Place>) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const reached = yield* Effect.forEach(seeing(places, "services"), ({ limit, membership }) =>
    Effect.map(Effect.provideService(Reach.ofServices, Reach.OnlyWebsite, limit), (within) =>
      and(eq(services.customerId, membership.id), within(services)),
    ),
  );
  return {
    services: byCustomer(
      yield* read
        .select({ customerId: services.customerId, count: count() })
        .from(services)
        .where(and(or(sql`false`, ...reached), inArray(services.status, OpenServiceStatus.literals)))
        .groupBy(services.customerId),
    ),
    invoices: byCustomer(
      yield* read
        .select({
          customerId: invoices.customerId,
          count: count(),
          overdue: sql<number>`(count(*) filter (where ${InvoiceList.shelves(today).overdue}))::int`,
          owed: sql`sum(${InvoiceList.open})`.mapWith(invoices.payable),
        })
        .from(invoices)
        .where(and(inArray(invoices.customerId, idsOf(seeing(places, "billing"))), InvoiceList.shelves(today).unpaid))
        .groupBy(invoices.customerId),
    ),
    quotes: byCustomer(
      yield* read
        .select({ customerId: quotes.customerId, count: count() })
        .from(quotes)
        .where(
          and(
            inArray(quotes.customerId, idsOf(seeing(places, "quotes"))),
            eq(quotes.stage, "delivered"),
            gte(quotes.validUntil, today),
          ),
        )
        .groupBy(quotes.customerId),
    ),
    // Of whoever owns an account only the log knows when they came.
    entries: byCustomer(
      yield* read
        .select({ customerId: activities.customerId, at: max(activities.createdAt) })
        .from(activities)
        .where(
          and(
            eq(activities.userId, userId),
            inArray(activities.customerId, idsOf(places)),
            inArray(sql`${activities.activity} ->> '_tag'`, ["AccountEntered", "SignedIn"] satisfies ReadonlyArray<
              Activity["_tag"]
            >),
          ),
        )
        .groupBy(activities.customerId),
    ),
  };
});

/** Whoever asks, and whether the operator wants a second step of them that is missing. */
type Asking = Pick<UserSession, "id" | "needsSecondStep">;

/** All accounts that somebody gets into, in the order of their names. */
export const list = Effect.fn("OwnAccounts.list")(function* ({ id: userId, needsSecondStep }: Asking) {
  const places = yield* placesOf(userId, needsSecondStep);
  const found = yield* waiting(userId, places);
  return Array.map(places, ({ lastLoginAt, membership, money, owner, permissions, rights }): OwnMembership => {
    const { id } = membership;
    const owed = found.invoices(id);
    const sees = (permission: ContactPermission) => Array.contains(permissions, permission);
    return {
      ...membership,
      owner,
      rights,
      services: sees("services") ? (found.services(id)?.count ?? 0) : null,
      unpaid: sees("billing")
        ? {
            count: owed?.count ?? 0,
            overdue: owed?.overdue ?? 0,
            amount: { amount: owed?.owed ?? Amount.zero, currency: money },
          }
        : null,
      quotes: sees("quotes") ? (found.quotes(id)?.count ?? 0) : null,
      enteredAt: lastLoginAt ?? found.entries(id)?.at ?? null,
    };
  });
});

/** The mails of an account that go to its address once somebody has left it, as nobody else gets them. */
export const leaving = Effect.fn("OwnAccounts.leaving")(function* (
  { id: userId, needsSecondStep }: Asking,
  id: CustomerId,
) {
  const membership = yield* Sessions.membershipOf(userId, id);
  if (membership.isOwner) return yield* new NotFound();
  if (needsSecondStep || membership.needsSecondStep) return { email: null, kinds: [] } satisfies Leaving;
  return yield* ofAccount(id)(
    Effect.gen(function* () {
      const { customer } = yield* Account;
      const { settings } = yield* Office;
      const readers = yield* otherReaders;
      const kindsWith = (others: typeof readers) =>
        settings.chooseMails ? kindsOfAccount(customer.mailKinds, others) : AccountMailKind.literals;
      const others = Array.filter(readers, (reader) => reader.userId !== userId);
      return {
        email: customer.email,
        kinds: Array.difference(kindsWith(others), kindsWith(readers)),
      } satisfies Leaving;
    }),
  );
});
