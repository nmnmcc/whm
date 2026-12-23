/**
 * The exports that staff keep, and their files. A filter becomes a condition
 * on the same expression that computes its column, so that what a filter
 * finds is what the column shows.
 */
import { eq, inArray, type SQL, sql, type SQLWrapper, type Table } from "drizzle-orm";
import { Array, DateTime, Effect, Option, Record, Struct } from "effect";

import {
  columnOf,
  columnsOf,
  type ExportColumn,
  type ExportInput,
  type ExportKind,
  type Filter,
  kinds,
} from "#domain/Exports";
import type { CustomerId, ExportId } from "#domain/Ids";
import { companyCountry } from "#domain/Settings";

import { encode } from "./Csv.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { containing } from "./database/Search.ts";
import * as Modules from "./Modules.ts";
import { asked, audit, first, known, Office } from "./Operation.ts";
import { dayOf, money } from "./ReportQueries.ts";
import { tableOf } from "./Reports.ts";
import { type Reads, wordingFor } from "./Wording.ts";

const {
  allocations,
  currencies,
  customerGroups,
  customers,
  domains,
  exports,
  invoices,
  products,
  servers,
  services,
  transactions,
} = tables;

interface Query<Kind extends ExportKind> {
  readonly columns: Readonly<Record<ExportColumn<Kind>, SQLWrapper>>;
  /** The tables, joined so that each row is one record of the kind, and with the currency of its customer. */
  readonly from: SQL;
  readonly order: SQL;
  /** Rows of another nature, by the column that tells them apart. Without a filter of that column they are left out. */
  readonly apart?: Readonly<Partial<Record<ExportColumn<Kind>, SQL>>>;
}

const zoned = (zone: string): { readonly [Kind in ExportKind]: Query<Kind> } => {
  const day = (moment: SQLWrapper) => dayOf(moment, { zone });
  const customer = { customer: customers.name, email: customers.email, currency: customers.currency };
  const owned = (table: Table, owner: SQLWrapper) => sql`from ${table}
    join ${customers} on ${customers.id} = ${owner}
    join ${currencies} on ${currencies.code} = ${customers.currency}`;
  const isProforma = sql`(${invoices.number} is not null and not ${invoices.isFinal})`;
  const isPast = sql`(${invoices.past} is not null)`;
  return {
    customers: {
      columns: {
        ...customer,
        company: customers.company,
        phone: customers.phone,
        country: sql`${customers.address} ->> 'country'`,
        language: customers.language,
        group: customerGroups.name,
        vatNumber: customers.taxId,
        status: customers.status,
        credit: money(sql`${customers.credit}`),
        marketing: customers.marketing,
        registeredOn: day(customers.createdAt),
        lastSignIn: day(customers.lastLoginAt),
      },
      from: sql`from ${customers}
        join ${currencies} on ${currencies.code} = ${customers.currency}
        left join ${customerGroups} on ${customerGroups.id} = ${customers.groupId}`,
      order: sql`${customers.name}, ${customers.id}`,
    },
    domains: {
      columns: {
        ...customer,
        domain: domains.name,
        status: domains.status,
        registrar: domains.registrar,
        registeredOn: domains.registeredOn,
        expiresOn: domains.expiresOn,
        nextDue: domains.nextDue,
        autoRenew: domains.autoRenew,
        recurring: money(sql`${domains.recurringAmount}`),
      },
      from: owned(domains, domains.customerId),
      order: sql`${domains.name}, ${domains.id}`,
    },
    invoices: {
      columns: {
        ...customer,
        number: invoices.number,
        country: sql`${invoices.buyer} ->> 'country'`,
        vatNumber: sql`${invoices.buyer} ->> 'taxId'`,
        proforma: isProforma,
        past: isPast,
        status: invoices.status,
        issuedOn: invoices.issuedOn,
        dueOn: invoices.dueOn,
        paidOn: invoices.paidOn,
        subtotal: money(sql`${invoices.subtotal}`),
        taxes: money(sql`${invoices.tax1} + ${invoices.tax2}`),
        total: money(sql`${invoices.total}`),
        // Credit notes make it less, and debit notes more.
        adjusted: money(sql`${invoices.adjusted}`),
        paid: money(sql`${invoices.paid} + ${invoices.credit}`),
        balance: money(sql`case ${invoices.status} when 'unpaid'
          then ${invoices.payable} - ${invoices.paid} - ${invoices.credit} else 0 end`),
      },
      from: owned(invoices, invoices.customerId),
      order: sql`${invoices.issuedOn}, ${invoices.id}`,
      // Neither they nor drafts, which have no number, are invoices, and they would be in every sum of them. What an
      // earlier system has issued is in its own.
      apart: { proforma: isProforma, past: isPast, status: sql`${invoices.number} is null` },
    },
    services: {
      columns: {
        ...customer,
        // What staff sold without a product has a name of its own.
        product: sql`coalesce(${products.name}, ${services.custom} -> 'name')`,
        quantity: services.quantity,
        domain: services.domain,
        status: services.status,
        server: servers.name,
        cycle: services.cycle,
        recurring: money(sql`${services.recurringAmount}`),
        registeredOn: services.registeredOn,
        nextDue: services.nextDue,
        endsOn: services.endsOn,
      },
      from: sql`${owned(services, services.customerId)}
        left join ${products} on ${products.id} = ${services.productId}
        left join ${servers} on ${servers.id} = ${services.serverId}`,
      order: sql`${services.registeredOn}, ${services.id}`,
    },
    transactions: {
      columns: {
        ...customer,
        day: transactions.paidOn,
        // Money may be for several invoices at once.
        invoice: sql`(
          select string_agg(${invoices.number}, ', ' order by ${invoices.number}) from ${allocations}
          join ${invoices} on ${invoices.id} = ${allocations.invoiceId}
          where ${allocations.transactionId} = ${transactions.id}
        )`,
        gateway: transactions.gateway,
        reference: transactions.reference,
        amount: money(sql`${transactions.amount}`),
        fee: money(sql`${transactions.fee}`),
        past: transactions.isPast,
      },
      from: owned(transactions, transactions.customerId),
      order: sql`${transactions.paidOn}, ${transactions.id}`,
      apart: { past: sql`${transactions.isPast}` },
    },
  };
};

/** A value as text, whatever it is: a name in several languages is found in any of them. */
const asText = (value: SQLWrapper) => sql`(to_jsonb(${value}) #>> '{}')`;

/** An amount in its whole units, as people write it in a filter, or a number. */
const asNumber = (value: SQLWrapper, isMoney: boolean) =>
  isMoney
    ? sql`((${value} ->> 'amount')::numeric / 10::numeric ^ (${value} -> 'currency' ->> 'decimals')::int)`
    : sql`(${value})::numeric`;

const conditionOf = (value: SQLWrapper, isMoney: boolean, filter: Filter): SQL => {
  switch (filter.test) {
    case "contains":
      return sql`${asText(value)} ilike ${containing(filter.value)}`;
    case "is":
      return sql`${asText(value)} = ${filter.value}`;
    case "atLeast":
      return sql`${asNumber(value, isMoney)} >= ${filter.value}`;
    case "atMost":
      return sql`${asNumber(value, isMoney)} <= ${filter.value}`;
    case "from":
      return sql`(${value})::date >= ${filter.value}::date`;
    default:
      return sql`(${value})::date <= ${filter.value}::date`;
  }
};

/** The rows of an export, each with the cells of its columns. */
const rowsOf = Effect.fnUntraced(function* (
  { columns, filters, kind }: Pick<ExportInput, "columns" | "filters" | "kind">,
  ...only: ReadonlyArray<SQL>
) {
  const { settings } = yield* Office;
  const query: Query<ExportKind> = zoned(DateTime.zoneToString(settings.timeZone))[kind];
  const values: Readonly<Record<string, SQLWrapper>> = query.columns;
  const conditions = Array.getSomes(
    Array.map(filters, (filter) =>
      Option.map(Record.get(values, filter.column), (value) =>
        conditionOf(value, Option.contains(columnOf(kind, filter.column), "Money"), filter),
      ),
    ),
  );
  const apart: Readonly<Record<string, SQL>> = query.apart ?? {};
  const hidden = Record.filter(apart, (_, column) => !Array.some(filters, (filter) => filter.column === column));
  const all = [...conditions, ...Array.map(Record.values(hidden), (isApart) => sql`not (${isApart})`), ...only];
  const where = Array.isReadonlyArrayNonEmpty(all) ? sql`where ${sql.join(all, sql` and `)}` : sql``;
  return yield* tableOf(columnsOf(kind, columns), values, sql`${query.from} ${where} order by ${query.order}`);
});

export const list = Database.use(({ read }) => read.query.exports.findMany({ orderBy: { name: "asc", id: "asc" } }));

export const get = (id: ExportId) => asked(Database.use(({ read }) => read.query.exports.findFirst({ where: { id } })));

const saved = (name: string) => audit({ _tag: "RecordSaved", record: "export", name });

export const add = Effect.fn("Exports.add")(function* (input: ExportInput) {
  const writer = yield* Writer;
  const { id } = yield* known(first(writer.insert(exports).values(input).returning({ id: exports.id })));
  yield* saved(input.name);
  return id;
});

export const edit = Effect.fn("Exports.edit")(function* (id: ExportId, input: ExportInput) {
  const writer = yield* Writer;
  yield* asked(first(writer.update(exports).set(input).where(eq(exports.id, id)).returning({ id: exports.id })));
  yield* saved(input.name);
});

export const remove = Effect.fn("Exports.remove")(function* (id: ExportId) {
  const writer = yield* Writer;
  const { name } = yield* asked(
    first(writer.delete(exports).where(eq(exports.id, id)).returning({ name: exports.name })),
  );
  yield* audit({ _tag: "RecordDeleted", record: "export", name });
});

/** What an export finds as a file for the spreadsheet of whoever asks, who writes numbers like the country they work in. */
const written = Effect.fnUntraced(function* (
  wanted: Pick<ExportInput, "columns" | "filters" | "kind" | "name">,
  { language, timeZone }: Omit<Reads, "region">,
  ...only: ReadonlyArray<SQL>
) {
  const { settings, today } = yield* Office;
  const wording = wordingFor({ language, timeZone, region: companyCountry(settings) }, settings);
  return {
    name: `${wanted.name} ${today}.csv`,
    type: "text/csv; charset=utf-8",
    content: encode(
      Array.map(columnsOf(wanted.kind, wanted.columns), ([column]) => wording.messages.report.column[column]),
      yield* rowsOf(wanted, ...only),
      wording,
      yield* Modules.named,
    ),
  };
});

export const file = Effect.fn("Exports.file")(function* (id: ExportId, reader: Omit<Reads, "region">) {
  return yield* written(yield* get(id), reader);
});

/** Everything that an export can tell of some customers. */
export const ofCustomers = Effect.fn("Exports.ofCustomers")(function* (
  ids: ReadonlyArray<CustomerId>,
  reader: Omit<Reads, "region">,
) {
  return yield* written(
    { name: "customers", kind: "customers", columns: Struct.keys(kinds.customers), filters: [] },
    reader,
    inArray(customers.id, ids),
  );
});
