/** Finding accounts that may belong to the same customer, and remembering which of them do not. */
import { and, desc, eq, inArray, isNotNull, isNull, or, sql, type SQLWrapper } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Array, Effect, Option, Order, Record, Struct } from "effect";

import type { CustomerCountsFilter } from "#domain/Accounts";
import { type DuplicateEntry, type DuplicateFilter, type DuplicateTrait, mostAlike } from "#domain/Duplicates";
import type { CustomerId } from "#domain/Ids";
import { size } from "#domain/Page";
import { LiveDomainStatus } from "#domain/Vocabulary";

import * as Accounts from "./Accounts.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { folded } from "./database/Search.ts";
import { refuse } from "./Ledger.ts";
import { Account, asked, auditAccount } from "./Operation.ts";
import { postalOf } from "./Places.ts";
import { ofCustomer } from "./Reference.ts";
import { permitted, self } from "./Staff.ts";

const { admins, customers, domains, ignoredDuplicates } = tables;
const older = alias(customers, "older");
const newer = alias(customers, "newer");

/** What spaces, capitals, accents and widths make no difference to. */
const plain = (text: SQLWrapper) => sql`regexp_replace(${folded(text)}, '\\s', '', 'g')`;

/** All pairs that have something in common, or only those of which one matches. */
const pairs = Effect.fnUntraced(function* (
  {
    isIgnored,
    trait,
    ...filter
  }: CustomerCountsFilter & { readonly isIgnored: boolean; readonly trait?: DuplicateTrait },
  before?: DuplicateFilter["before"],
) {
  const { read } = yield* Database;
  const meant = Array.isReadonlyArrayEmpty(Struct.keys(filter)) ? undefined : yield* Accounts.whoMatch(filter);
  const alike = read
    .select({
      trait: sql<DuplicateTrait>`trait.name`.as("trait"),
      ids: sql`array_agg(${customers.id})`.as("ids"),
    })
    .from(customers)
    .crossJoin(
      sql`lateral (values ('email', ${customers.email}), ('phone', ${customers.phone}),
        ('address', case when ${customers.address} ? 'lines' then ${plain(sql`${customers.address}::text`)} end))
        as trait (name, value)`,
    )
    .where(sql`trait.value is not null`)
    .groupBy(sql`trait.name`, sql`trait.value`)
    .having(sql`count(*) between 2 and ${mostAlike}`)
    .as("alike");
  return read
    .select({
      older: older.id,
      newer: newer.id,
      found: sql<ReadonlyArray<DuplicateTrait>>`array_agg(${alike.trait} order by ${alike.trait})`.as("found"),
      hasOneName: sql<boolean>`${plain(older.name)} = ${plain(newer.name)}`.as("has_one_name"),
      ignoredAt: ignoredDuplicates.ignoredAt,
      ignoredBy: admins.name,
    })
    .from(alike)
    .innerJoin(older, sql`${older.id} = any(${alike.ids})`)
    .innerJoin(newer, sql`${newer.id} = any(${alike.ids}) and ${older.id} < ${newer.id}`)
    .leftJoin(ignoredDuplicates, and(eq(ignoredDuplicates.olderId, older.id), eq(ignoredDuplicates.newerId, newer.id)))
    .leftJoin(admins, eq(admins.id, ignoredDuplicates.adminId))
    .where(
      and(
        isIgnored ? isNotNull(ignoredDuplicates.ignoredAt) : isNull(ignoredDuplicates.ignoredAt),
        meant && or(inArray(older.id, meant), inArray(newer.id, meant)),
        before && sql`(${newer.id}, ${older.id}) < (${before[2]}, ${before[0]})`,
      ),
    )
    .groupBy(older.id, newer.id, ignoredDuplicates.ignoredAt, admins.name)
    .having(trait === undefined ? undefined : sql`bool_or(${alike.trait} = ${trait})`);
});

/** What is shown of accounts beside each other, by their IDs. */
const sidesOf = Effect.fnUntraced(function* (ids: ReadonlyArray<CustomerId>) {
  const { read } = yield* Database;
  const may = yield* permitted;
  const products = may("services") ? yield* Accounts.productsOf(ids) : {};
  const found = yield* read.query.customers.findMany({
    where: { id: { in: [...ids] } },
    ...ofCustomer,
    columns: {
      ...ofCustomer.columns,
      company: true,
      status: true,
      email: true,
      phone: true,
      address: true,
      credit: true,
      createdAt: true,
      lastLoginAt: true,
    },
    extras: {
      domains: ({ id }) =>
        read.$count(domains, and(eq(domains.customerId, id), inArray(domains.status, LiveDomainStatus.literals))),
    },
  });
  return Record.fromIterableWith(
    Array.flatMap(found, ({ address, credit, domains: held, email, money, status, ...customer }) =>
      email === null || status === "erased"
        ? []
        : [
            {
              ...customer,
              email,
              status,
              postal: postalOf(address),
              currency: money.code,
              ...(may("billing") ? { credit: { amount: credit, currency: money } } : {}),
              ...(may("services") ? { holdings: { products: products[customer.id] ?? [], domains: held } } : {}),
            },
          ],
    ),
    (side) => [side.id, side],
  );
});

/** A part of the list, the latest of the newer accounts first. */
export const list = Effect.fn("Duplicates.list")(function* ({ before, state, ...filter }: DuplicateFilter) {
  const query = yield* pairs({ ...filter, isIgnored: state === "ignored" }, before);
  const found = yield* query.orderBy(desc(newer.id), desc(older.id)).limit(size + 1);
  const shown = Array.take(found, size);
  const sides = yield* sidesOf(Array.dedupe(Array.flatMap(shown, (pair) => [pair.older, pair.newer])));
  const entries = Array.flatMap(shown, ({ found: by, hasOneName, ignoredAt, ignoredBy, ...pair }) => {
    const [one, other] = [sides[pair.older], sides[pair.newer]];
    if (one === undefined || other === undefined) return [];
    return [
      {
        older: one,
        newer: other,
        found: by,
        alike: [
          ...(hasOneName ? (["name"] as const) : []),
          ...by,
          ...(one.currency === other.currency ? (["currency"] as const) : []),
        ],
        ignored: ignoredAt === null ? null : { by: ignoredBy, at: ignoredAt },
      } satisfies DuplicateEntry,
    ];
  });
  const last = found.length > size ? Array.last(shown) : Option.none();
  return { entries, next: Option.getOrNull(Option.map(last, (pair) => [pair.older, "~", pair.newer] as const)) };
});

/** How many there are that nobody has ignored. */
export const count = Effect.fn("Duplicates.count")(function* (filter: CustomerCountsFilter) {
  const { read } = yield* Database;
  return yield* read.$count((yield* pairs({ ...filter, isIgnored: false })).as("pairs"));
});

const between = (one: CustomerId, other: CustomerId) => {
  if (one === other) return refuse("accounts_same");
  return Effect.succeed(
    Order.String(one, other) < 0 ? { olderId: one, newerId: other } : { olderId: other, newerId: one },
  );
};

/** Says that another account belongs to somebody else, whatever is alike. */
export const ignore = Effect.fn("Duplicates.ignore")(function* (otherId: CustomerId) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { id: adminId } = yield* self;
  yield* asked(writer.query.customers.findFirst({ where: { id: otherId, status: { ne: "erased" } } }));
  const added = yield* writer
    .insert(ignoredDuplicates)
    .values({ ...(yield* between(customer.id, otherId)), adminId })
    .onConflictDoNothing()
    .returning({ at: ignoredDuplicates.ignoredAt });
  if (Array.isReadonlyArrayNonEmpty(added)) yield* auditAccount({ _tag: "DuplicateIgnored", otherId });
});

/** Lists the two again. */
export const restore = Effect.fn("Duplicates.restore")(function* (otherId: CustomerId) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { newerId, olderId } = yield* between(customer.id, otherId);
  const gone = yield* writer
    .delete(ignoredDuplicates)
    .where(and(eq(ignoredDuplicates.olderId, olderId), eq(ignoredDuplicates.newerId, newerId)))
    .returning({ at: ignoredDuplicates.ignoredAt });
  if (Array.isReadonlyArrayNonEmpty(gone)) yield* auditAccount({ _tag: "DuplicateRestored", otherId });
});
