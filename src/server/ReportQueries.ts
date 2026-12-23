/**
 * What the database is asked for each report. It computes them, so that they
 * are quick however much there is. Days and months are those of the operator.
 */
import { and, type AnyColumn, eq, inArray, lt, type SQL, sql, type SQLWrapper } from "drizzle-orm";
import { Array, Struct } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import { monthsOf, Recurring } from "#domain/Cycle";
import { Language } from "#domain/Language";
import * as Rate from "#domain/Rate";
import { Age, type ColumnName, type ReportName } from "#domain/Reports";
import { LiveDomainStatus, LiveServiceStatus, OpenCustomerStatus, RunningServiceStatus } from "#domain/Vocabulary";

import { isOwnCredit } from "./Books.ts";
import * as tables from "./database/schema/index.ts";
import type { Relieved } from "./Taxes.ts";

const {
  activities,
  admins,
  affiliates,
  cancelRequests,
  commissions,
  corrections,
  creditEntries,
  creditedItems,
  currencies,
  customerGroups,
  customers,
  departments,
  domainExtras,
  domainNotices,
  domains,
  emailLogs,
  fieldValues,
  fields,
  hostedLooks,
  invoiceItems,
  invoices,
  looks,
  meters,
  orders,
  payouts,
  products,
  projectStatuses,
  projectTasks,
  projects,
  promotions,
  referrals,
  servers,
  services,
  ticketOpinions,
  ticketReplies,
  ticketScores,
  ticketStatuses,
  tickets,
  timeEntries,
  transactions,
  upgrades,
  usageDays,
} = tables;

/** What a report is about. */
export interface Question {
  readonly from: CalendarDate.CalendarDate;
  readonly until: CalendarDate.CalendarDate;
  readonly today: CalendarDate.CalendarDate;
  /** The time zone of the operator. */
  readonly zone: string;
  readonly areDomainsTaxed: boolean;
  /** The language of the operator. */
  readonly language: Language;
  /** Who does not pay the taxes that prices contain, if anyone is asked what they pay. */
  readonly relieved: Relieved;
}

export interface Query<Name extends ReportName> {
  /** Tables to begin with, for `with`. */
  readonly given?: SQL;
  readonly columns: Readonly<Record<ColumnName<Name>, SQLWrapper>>;
  /** Where the rows come from, how they are grouped, and their order. */
  readonly from: SQL;
}

/** Whether a moment is in the period. Written so that an index on the column is of use. */
export const within = (moment: SQLWrapper, { from, until, zone }: Pick<Question, "from" | "until" | "zone">) =>
  sql`(${moment} >= ${from}::date::timestamp at time zone ${zone}
    and ${moment} < (${until}::date + 1)::timestamp at time zone ${zone})`;

export const dayOf = (moment: SQLWrapper, { zone }: Pick<Question, "zone">) =>
  sql`(${moment} at time zone ${zone})::date`;
const monthOf = (moment: SQLWrapper, { zone }: Question) =>
  sql`date_trunc('month', ${moment} at time zone ${zone})::date`;

/** Every month of the period, so that those without any entry are not missing. */
const months = ({ from, until }: Question) =>
  sql`months as (
    select generate_series(
      date_trunc('month', ${from}::date::timestamp), ${until}::date::timestamp, interval '1 month'
    )::date as month
  )`;

/** An amount in the currency of the row. Nothing at all is zero. */
export const money = (amount: SQL) =>
  sql`jsonb_build_object(
    'amount', coalesce(${amount}, 0)::bigint,
    'currency', jsonb_build_object('code', ${currencies.code}, 'decimals', ${currencies.decimals})
  )`;

/** What an amount of the row is worth, by the rates of the operator, so that amounts can be put in an order. */
const worth = (amount: SQL) => sql`${amount} / (10::float8 ^ ${currencies.decimals} * ${currencies.rate})`;

/**
 * The payments of the period, and what was paid back, as negative amounts.
 * Those that an earlier system has booked are in its reports.
 * What takes a payment out of the books makes less of what came in, and is
 * none that went back.
 */
const movements = (question: Question) =>
  sql`movements as (
    select date_trunc('month', ${transactions.paidOn})::date as month, ${customers.currency} as currency,
      ${customers.id} as customer_id, ${transactions.gateway} as gateway,
      ${transactions.amount} as amount, ${transactions.fee} as fee,
      (${transactions.amount} > 0) = (${transactions.strikeOf} is null) as is_income,
      case when ${transactions.strikeOf} is null then 1 else -1 end as count
    from ${transactions}
    join ${customers} on ${customers.id} = ${transactions.customerId}
    where not ${transactions.isPast} and ${transactions.paidOn} between ${question.from} and ${question.until}
  )`;

const flows = {
  payments: sql`coalesce(sum(movements.count) filter (where movements.is_income), 0)`,
  received: money(sql`sum(movements.amount) filter (where movements.is_income)`),
  refunded: money(sql`-sum(movements.amount) filter (where not movements.is_income)`),
  fees: money(sql`sum(movements.fee)`),
  net: money(sql`sum(movements.amount - movements.fee)`),
};

/**
 * The lines of what was paid in the period. What a debit note added or a
 * credit note took back counts on its own day, but not before the invoice was
 * paid. So what was reported for a month stays true whatever comes later.
 * What an earlier system has settled is in its reports, but not what corrects it here.
 */
const entries = (question: Question) => {
  const on = sql`greatest(${invoices.paidOn}, ${corrections.issuedOn})`;
  const isMeant = sql`${invoices.paidOn} is not null and ${on} between ${question.from} and ${question.until}`;
  const month = sql`date_trunc('month', ${on})::date`;
  return sql`entries as (
    select ${invoiceItems.id} as item_id, ${invoiceItems.invoiceId} as invoice_id, ${corrections.id} as correction_id,
      ${invoiceItems.amount} as amount, ${invoiceItems.taxable} as taxable, ${month} as month
    from ${invoiceItems}
    join ${invoices} on ${invoices.id} = ${invoiceItems.invoiceId}
    left join ${corrections} on ${corrections.id} = ${invoiceItems.correctionId}
    where ${isMeant} and (${invoices.past} is distinct from 'settled' or ${corrections.id} is not null)
    union all
    select ${invoiceItems.id}, ${invoiceItems.invoiceId}, ${corrections.id},
      -${creditedItems.amount}, ${invoiceItems.taxable}, ${month}
    from ${creditedItems}
    join ${corrections} on ${corrections.id} = ${creditedItems.correctionId}
    join ${invoiceItems} on ${invoiceItems.id} = ${creditedItems.itemId}
    join ${invoices} on ${invoices.id} = ${corrections.invoiceId}
    where ${isMeant}
  )`;
};

const currency = currencies.code;

/** What was used, as a rate of its limit. A limit of nothing, or none at all, has no share. */
const shareOfLimit = (used: SQLWrapper, limit: SQLWrapper) =>
  sql`round(${used} * 100000.0 / nullif(${limit}, 0))::bigint`;

/** What a customer pays of what was agreed, after the discount of their group and without taxes that they do not pay. */
const due = (agreed: AnyColumn, taxable: SQLWrapper, { customers: ids, share }: Relieved) =>
  sql`(${agreed} - round(${agreed}::numeric * coalesce(${customerGroups.discount}, 0) / ${Rate.whole}::int))
    * case when ${taxable} and ${customers.id} = any(${sql.param(ids)}::uuid[]) then ${share}::float8 else 1 end`;

/** A name in the language of the operator, or else in any other. By that they know a tax in whatever language it was written. */
const ownName = (name: SQL, { language }: Question) =>
  sql`coalesce(${sql.join(
    Array.map([language, ...Language.literals], (each) => sql`${name} ->> ${each}::text`),
    sql`, `,
  )})`;

/** What the newest of some invoices has. Whoever has renamed something since wants to read the newer name. */
const newest = (value: SQL) => sql`(array_agg(${value} order by charged.invoice_id desc))[1]`;

/**
 * The taxes on the invoices that were paid in the period, and on what corrected
 * a paid invoice in it, each with the amount that it was charged on. A credit
 * note takes its taxes back.
 */
const charged = (question: Question) => sql`${entries(question)},
  papers as (
    select month, invoice_id, correction_id, coalesce(sum(amount) filter (where taxable), 0) as amount
    from entries
    group by month, invoice_id, correction_id
  ),
  charged as (
    select papers.month, ${customers.currency} as currency, papers.invoice_id, ${customers.id} as customer_id,
      ${invoices.reverseCharge} as reverse_charge, ${invoices.buyer} as buyer, ${invoices.buyer} ->> 'country' as country,
      upper(regexp_replace(${invoices.buyer} ->> 'taxId', '[^[:alnum:]+*]', '', 'g')) as number,
      level.name, ${ownName(sql`level.name`, question)} as own_name, level.rate, level.amount,
      papers.amount + level.more - case when ${invoices.taxInclusive} then tax.one + tax.two else 0 end as base
    from papers
    join ${invoices} on ${invoices.id} = papers.invoice_id
    join ${customers} on ${customers.id} = ${invoices.customerId}
    left join ${corrections} on ${corrections.id} = papers.correction_id
    cross join lateral (
      select case ${corrections.kind} when 'credit_note' then -1 else 1 end as sign
    ) as direction
    cross join lateral (
      select sign * coalesce(${corrections.tax1}, ${invoices.tax1}) as one,
        sign * coalesce(${corrections.tax2}, ${invoices.tax2}) as two
    ) as tax
    cross join lateral (values
      (${invoices.tax1Name}, ${invoices.tax1Rate}, tax.one, 0),
      (${invoices.tax2Name}, ${invoices.tax2Rate}, tax.two, case when ${invoices.taxCompound} then tax.one else 0 end)
    ) as level (name, rate, amount, more)
    where level.name <> '{}' and papers.amount <> 0
  )`;

const theirTaxes = {
  invoices: sql`count(distinct charged.invoice_id)`,
  base: money(sql`sum(charged.base)`),
  charged: money(sql`sum(charged.amount)`),
};

const theirGroup = sql`left join ${customerGroups} on ${customerGroups.id} = ${customers.groupId}`;

/** What something that recurs costs in a month. */
const monthly = (
  { cycle, recurringAmount }: Readonly<Record<"cycle" | "recurringAmount", AnyColumn>>,
  taxable: SQLWrapper,
  { relieved }: Question,
) =>
  sql`${due(recurringAmount, taxable, relieved)} / case ${cycle} ${sql.join(
    Array.map(Recurring.literals, (each) => sql`when ${each} then ${monthsOf(each)}::int`),
    sql` `,
  )} end`;

/** What a service is called, and whether it is taxed: after its product, or as staff have written it. */
const itemName = sql`coalesce(${products.name}, ${services.custom} -> 'name')`;
const itemTaxable = sql`coalesce(${products.taxable}, (${services.custom} ->> 'taxable')::boolean)`;

const isRecurring = ({ cycle, status }: Readonly<Record<"cycle" | "status", AnyColumn>>) =>
  and(eq(status, "active"), inArray(cycle, Recurring.literals));

/** How long a billing cycle is. */
const every = (cycle: AnyColumn) =>
  sql`make_interval(months => case ${cycle} ${sql.join(
    Array.map(Recurring.literals, (each) => sql`when ${each} then ${monthsOf(each)}::int`),
    sql` `,
  )} end)`;

/** A service that its customer asked to end. */
const isEnding = (service: AnyColumn) =>
  sql`exists (select from ${cancelRequests} where ${cancelRequests.serviceId} = ${service} and not ${cancelRequests.done})`;

/** The days on which something is due again, from its next due date until a day. */
const renewing = (nextDue: AnyColumn, step: SQL, until: SQL) =>
  sql`cross join lateral generate_series(${nextDue}::timestamp, ${until}::timestamp, ${step}) as renewal (day)`;

/** The same month a year later. */
const later = (month: SQL) => sql`(${month} + interval '1 year')::date`;

/** The same question about the year before. */
const yearBefore = (question: Question): Question => ({
  ...question,
  from: CalendarDate.addYears(question.from, -1),
  until: CalendarDate.addYears(question.until, -1),
});

/** How many of the tickets are not done. */
const stillOpen = sql`count(*) filter (where ${ticketStatuses.meaning} <> 'done')`;

/** Hours of time that has ended, from whole minutes as time is billed. */
const hoursOf = (isCounted: SQL = sql`true`) =>
  sql`round(coalesce(sum(round(extract(epoch from ${timeEntries.endedAt} - ${timeEntries.startedAt}) / 60))
    filter (where ${isCounted}), 0) / 60, 2)`;

/** A month as long as months are on average, in days. */
const daysInMonth = sql`30.4375`;

/**
 * An answer to the field that asks customers where they found the operator, as
 * the report of origins counts it. A value that is not kept is no answer, and
 * a choice that is gone since is known by its value.
 */
const originOf = (shape: SQL, value: AnyColumn) => {
  const text = sql`${value} #>> '{}'`;
  return sql`case
    when ${value} is null then jsonb_build_object('_tag', 'None')
    when ${shape} ->> '_tag' = 'Choice' then jsonb_build_object('_tag', 'Chosen', 'value', ${text}, 'text', coalesce(
      (select choice -> 'text' from jsonb_array_elements(${shape} -> 'choices') as choice where choice ->> 'value' = ${text}),
      '{}'::jsonb))
    when ${shape} ->> '_tag' = 'Country' then jsonb_build_object('_tag', 'Country', 'country', ${text})
    when ${shape} ->> '_tag' = 'Tick' then jsonb_build_object('_tag', 'Ticked')
    else jsonb_build_object('_tag', 'Written', 'text', ${text})
  end`;
};

export const queries: { readonly [Name in ReportName]: (question: Question) => Query<Name> } = {
  income: (question) => ({
    given: sql`${months(question)}, ${movements(question)}`,
    columns: { month: sql`month`, currency, ...flows },
    from: sql`from months
      cross join (select distinct currency from movements) as used
      join ${currencies} on ${currencies.code} = used.currency
      left join movements using (month, currency)
      group by month, ${currencies.code}
      order by month, ${currencies.code}`,
  }),
  gateways: (question) => ({
    given: movements(question),
    columns: { gateway: sql`movements.gateway`, currency, ...flows },
    from: sql`from movements
      join ${currencies} on ${currencies.code} = movements.currency
      group by movements.gateway, ${currencies.code}
      order by ${currencies.code}, sum(movements.amount) desc, movements.gateway`,
  }),
  products: (question) => ({
    given: sql`${entries(question)},
      sold as (
        select ${services.productId}::text as product_id, ${itemName} as name, ${customers.currency} as currency,
          count(*) as sold, count(*) filter (where ${inArray(services.status, RunningServiceStatus.literals)}) as active,
          sum(${services.firstAmount}) as amount
        from ${services}
        join ${customers} on ${customers.id} = ${services.customerId}
        left join ${products} on ${products.id} = ${services.productId}
        where ${services.status} <> 'fraud' and ${within(services.createdAt, question)}
        group by 1, 2, 3
      ),
      invoiced as (
        select coalesce(${meters.productId}, ${services.productId})::text as product_id, ${itemName} as name, ${customers.currency} as currency,
          sum(entries.amount) as amount
        from entries
        join ${invoiceItems} on ${invoiceItems.id} = entries.item_id
        left join ${upgrades} on ${upgrades.id} = ${invoiceItems.upgradeId}
        left join ${meters} on ${meters.id} = ${invoiceItems.meterId}
        join ${services} on ${services.id} =
          coalesce(${invoiceItems.serviceId}, ${upgrades.serviceId}, ${meters.serviceId})
        join ${customers} on ${customers.id} = ${services.customerId}
        left join ${products} on ${products.id} = coalesce(${meters.productId}, ${services.productId})
        group by 1, 2, 3
      )`,
    columns: {
      product: sql`name`,
      currency,
      sold: sql`coalesce(sold.sold, 0)`,
      stillActive: sql`coalesce(sold.active, 0)`,
      firstAmounts: money(sql`sold.amount`),
      invoiced: money(sql`invoiced.amount`),
    },
    from: sql`from sold
      full join invoiced using (product_id, name, currency)
      join ${currencies} on ${currencies.code} = currency
      order by ${currencies.code}, coalesce(invoiced.amount, 0) desc, product_id, name`,
  }),
  recurring: (question) => ({
    given: sql`lines as (
      select case when ${services.parentId} is null then 'product' else 'addon' end as source, ${itemName} as name,
        ${customers.currency} as currency, ${monthly(services, itemTaxable, question)} as amount
      from ${services}
      left join ${products} on ${products.id} = ${services.productId}
      join ${customers} on ${customers.id} = ${services.customerId}
      ${theirGroup}
      where ${isRecurring(services)}
      union all
      select 'domain', to_jsonb(${domains.extension}), ${customers.currency},
        ${due(domains.recurringAmount, sql`${question.areDomainsTaxed}::boolean`, question.relieved)} / (12 * ${domains.years}) + coalesce((
          select sum(${due(domainExtras.recurringAmount, sql`${question.areDomainsTaxed}::boolean`, question.relieved)}) / 12
          from ${domainExtras}
          where ${domainExtras.domainId} = ${domains.id} and ${domainExtras.status} = 'active' and ${domainExtras.endsOn} is null
        ), 0)
      from ${domains}
      join ${customers} on ${customers.id} = ${domains.customerId}
      ${theirGroup}
      where ${domains.status} = 'active' and ${domains.autoRenew}
    )`,
    columns: {
      source: sql`lines.source`,
      product: sql`lines.name`,
      currency,
      active: sql`count(*)`,
      monthly: money(sql`round(sum(lines.amount))`),
    },
    from: sql`from lines
      join ${currencies} on ${currencies.code} = lines.currency
      group by lines.source, lines.name, ${currencies.code}
      order by ${currencies.code}, sum(lines.amount) desc, lines.name`,
  }),
  forecast: (question) => {
    const start = sql`date_trunc('month', ${question.today}::date)::date`;
    const until = sql`(${start} + interval '12 months' - interval '1 day')::date`;
    return {
      given: sql`renewals as (
        select date_trunc('month', renewal.day)::date as month, ${customers.currency} as currency,
          ${due(services.recurringAmount, itemTaxable, question.relieved)} as amount
        from ${services}
        left join ${products} on ${products.id} = ${services.productId}
        join ${customers} on ${customers.id} = ${services.customerId}
        ${theirGroup}
        ${renewing(services.nextDue, every(services.cycle), until)}
        -- An add-on ends with the service that it is for.
        where ${isRecurring(services)} and not ${isEnding(services.id)} and not ${isEnding(services.parentId)}
          and (${services.completesOn} is null or renewal.day < ${services.completesOn})
          and (${services.endsOn} is null or renewal.day < ${services.endsOn})
        union all
        select date_trunc('month', renewal.day)::date, ${customers.currency},
          ${due(domains.recurringAmount, sql`${question.areDomainsTaxed}::boolean`, question.relieved)}
        from ${domains}
        join ${customers} on ${customers.id} = ${domains.customerId}
        ${theirGroup}
        ${renewing(domains.nextDue, sql`make_interval(years => ${domains.years})`, until)}
        where ${domains.status} = 'active' and ${domains.autoRenew}
      )`,
      columns: {
        month: sql`renewals.month`,
        currency,
        renewals: sql`count(*)`,
        expected: money(sql`round(sum(renewals.amount))`),
      },
      // What was due before this month is owed already, and among the unpaid invoices.
      from: sql`from renewals
        join ${currencies} on ${currencies.code} = renewals.currency
        where renewals.month >= ${start}
        group by renewals.month, ${currencies.code}
        order by renewals.month, ${currencies.code}`,
    };
  },
  year_on_year: (question) => {
    const before = yearBefore(question);
    const paidMonth = sql`date_trunc('month', ${transactions.paidOn})::date`;
    const theirs = (table: typeof transactions | typeof orders) =>
      sql`join ${customers} on ${customers.id} = ${table.customerId}`;
    return {
      given: sql`${months(question)},
        facts (month, currency, net, net_before, joined, joined_before, placed, placed_before) as (
          select ${paidMonth}, ${customers.currency}, ${transactions.amount} - ${transactions.fee}, 0, 0, 0, 0, 0
          from ${transactions} ${theirs(transactions)}
          where not ${transactions.isPast} and ${transactions.paidOn} between ${question.from} and ${question.until}
          union all
          select ${later(paidMonth)}, ${customers.currency}, 0, ${transactions.amount} - ${transactions.fee}, 0, 0, 0, 0
          from ${transactions} ${theirs(transactions)}
          where not ${transactions.isPast} and ${transactions.paidOn} between ${before.from} and ${before.until}
          union all
          select ${monthOf(customers.createdAt, question)}, ${customers.currency}, 0, 0, 1, 0, 0, 0
          from ${customers} where ${within(customers.createdAt, question)}
          union all
          select ${later(monthOf(customers.createdAt, question))}, ${customers.currency}, 0, 0, 0, 1, 0, 0
          from ${customers} where ${within(customers.createdAt, before)}
          union all
          select ${monthOf(orders.createdAt, question)}, ${customers.currency}, 0, 0, 0, 0, 1, 0
          from ${orders} ${theirs(orders)} where ${within(orders.createdAt, question)}
          union all
          select ${later(monthOf(orders.createdAt, question))}, ${customers.currency}, 0, 0, 0, 0, 0, 1
          from ${orders} ${theirs(orders)} where ${within(orders.createdAt, before)}
        )`,
      columns: {
        month: sql`month`,
        currency,
        net: money(sql`sum(facts.net)`),
        netYearBefore: money(sql`sum(facts.net_before)`),
        newCustomers: sql`coalesce(sum(facts.joined), 0)`,
        newCustomersYearBefore: sql`coalesce(sum(facts.joined_before), 0)`,
        orders: sql`coalesce(sum(facts.placed), 0)`,
        ordersYearBefore: sql`coalesce(sum(facts.placed_before), 0)`,
      },
      from: sql`from months
        cross join (select distinct currency from facts) as used
        join ${currencies} on ${currencies.code} = used.currency
        left join facts using (month, currency)
        group by month, ${currencies.code}
        order by month, ${currencies.code}`,
    };
  },
  taxes: (question) => ({
    given: charged(question),
    columns: {
      month: sql`charged.month`,
      tax: newest(sql`charged.name`),
      rate: sql`charged.rate`,
      currency,
      ...theirTaxes,
    },
    from: sql`from charged
      join ${currencies} on ${currencies.code} = charged.currency
      group by charged.month, charged.own_name, charged.rate, ${currencies.code}
      order by charged.month, charged.own_name, charged.rate, ${currencies.code}`,
  }),
  tax_by_country: (question) => ({
    given: charged(question),
    columns: { country: sql`charged.country`, rate: sql`charged.rate`, currency, ...theirTaxes },
    from: sql`from charged
      join ${currencies} on ${currencies.code} = charged.currency
      where not charged.reverse_charge
      group by charged.country, charged.rate, ${currencies.code}
      order by charged.country, charged.rate desc, ${currencies.code}`,
  }),
  reverse_charge: (question) => ({
    given: charged(question),
    columns: {
      customer: newest(sql`coalesce(nullif(charged.buyer ->> 'company', ''), charged.buyer ->> 'name')`),
      vatNumber: sql`charged.number`,
      country: sql`charged.country`,
      currency,
      ...Struct.pick(theirTaxes, ["invoices", "base"]),
    },
    from: sql`from charged
      join ${currencies} on ${currencies.code} = charged.currency
      where charged.reverse_charge
      group by charged.customer_id, charged.number, charged.country, ${currencies.code}
      order by charged.number, charged.country, ${currencies.code}`,
  }),
  aging: ({ today }) => ({
    given: sql`ages (place, age) as (values ${sql.join(
      Array.map(Age.literals, (age, place) => sql`(${place}::int, ${age}::text)`),
      sql`, `,
    )}),
      unpaid as (
        select case when days <= 0 then 0 when days <= 90 then (days + 29) / 30 else 4 end as place, currency, amount
        from (
          select ${today}::date - ${invoices.dueOn} as days, ${customers.currency} as currency,
            ${invoices.payable} - ${invoices.paid} - ${invoices.credit} as amount
          from ${invoices}
          join ${customers} on ${customers.id} = ${invoices.customerId}
          where ${invoices.status} = 'unpaid'
        ) as open
      )`,
    columns: {
      age: sql`ages.age`,
      currency,
      invoices: sql`count(unpaid.amount)`,
      outstanding: money(sql`sum(unpaid.amount)`),
    },
    from: sql`from ages
      cross join (select distinct currency from unpaid) as used
      join ${currencies} on ${currencies.code} = used.currency
      left join unpaid using (place, currency)
      group by place, ages.age, ${currencies.code}
      order by place, ${currencies.code}`,
  }),
  customers: (question) => ({
    given: sql`${months(question)},
      joined as (
        select ${monthOf(customers.createdAt, question)} as month, count(*) as customers,
          count(*) filter (where exists (
            select from ${services} where ${services.customerId} = ${customers.id} and ${inArray(services.status, RunningServiceStatus.literals)}
          )) as served
        from ${customers}
        where ${within(customers.createdAt, question)}
        group by 1
      ),
      placed as (
        select ${monthOf(orders.createdAt, question)} as month, count(*) as orders
        from ${orders}
        where ${within(orders.createdAt, question)}
        group by 1
      )`,
    columns: {
      month: sql`month`,
      newCustomers: sql`coalesce(joined.customers, 0)`,
      withService: sql`coalesce(joined.served, 0)`,
      orders: sql`coalesce(placed.orders, 0)`,
    },
    from: sql`from months left join joined using (month) left join placed using (month) order by month`,
  }),
  countries: () => {
    const country = sql`${customers.address} ->> 'country'`;
    return {
      given: sql`running as (
        select ${services.customerId} as customer_id, count(*) as services
        from ${services}
        where ${services.parentId} is null and ${inArray(services.status, RunningServiceStatus.literals)}
        group by 1
      )`,
      columns: {
        country,
        customers: sql`count(*)`,
        withService: sql`count(running.customer_id)`,
        services: sql`coalesce(sum(running.services), 0)`,
      },
      from: sql`from ${customers}
        left join running on running.customer_id = ${customers.id}
        where ${inArray(customers.status, OpenCustomerStatus.literals)}
        group by ${country} order by count(running.customer_id) desc, count(*) desc, ${country} nulls last`,
    };
  },
  origins: (question) => ({
    given: sql`asked as (select ${fields.id} as id, ${fields.shape} as shape from ${fields} where ${fields.origin}),
      answered as (
        select ${monthOf(customers.createdAt, question)} as month, ${originOf(sql`asked.shape`, fieldValues.value)} as origin
        from ${customers}
        cross join asked
        left join ${fieldValues} on ${fieldValues.fieldId} = asked.id and ${fieldValues.customerId} = ${customers.id}
        where ${within(customers.createdAt, question)} and ${customers.status} <> 'erased'
      )`,
    columns: { month: sql`month`, origin: sql`origin`, customers: sql`count(*)` },
    from: sql`from answered group by month, origin
      order by month, origin ->> '_tag' = 'None', count(*) desc, origin::text`,
  }),
  lifetimes: () => ({
    given: sql`lives (source, name, cycle, is_live, began, ended) as (
      select case when ${services.parentId} is null then 'product' else 'addon' end, ${itemName},
        to_jsonb(${services.cycle}), ${inArray(services.status, LiveServiceStatus.literals)},
        ${services.registeredOn}, ${services.terminatedOn}
      from ${services}
      left join ${products} on ${products.id} = ${services.productId}
      where ${inArray(services.status, LiveServiceStatus.literals)}
        or ${inArray(services.status, ["terminated", "cancelled"])} and ${services.terminatedOn} is not null
      union all
      select 'domain', to_jsonb(${domains.extension}), to_jsonb(${domains.years}),
        ${inArray(domains.status, LiveDomainStatus.literals)}, ${domains.registeredOn},
        least(${domains.endedOn}, ${domains.expiresOn})
      from ${domains}
      where ${inArray(domains.status, LiveDomainStatus.literals)}
        or ${inArray(domains.status, ["expired", "cancelled", "transferred_away"])} and ${domains.endedOn} is not null
    ),
    lived as (
      select *, greatest(lives.ended - lives.began, 0) / ${daysInMonth} as months from lives
    )`,
    columns: {
      source: sql`lived.source`,
      product: sql`lived.name`,
      cycle: sql`lived.cycle`,
      live: sql`count(*) filter (where lived.is_live)`,
      ended: sql`count(*) filter (where not lived.is_live)`,
      averageMonths: sql`round(avg(lived.months) filter (where not lived.is_live), 1)`,
      medianMonths: sql`round((percentile_cont(0.5) within group (order by lived.months)
        filter (where not lived.is_live))::numeric, 1)`,
    },
    from: sql`from lived group by lived.source, lived.name, lived.cycle
      order by array_position(array['product', 'addon', 'domain'], lived.source), count(*) desc, lived.name::text,
        lived.cycle::text`,
  }),
  top_customers: (question) => ({
    given: movements(question),
    columns: {
      customer: customers.name,
      email: customers.email,
      currency,
      payments: flows.payments,
      net: money(sql`sum(movements.amount)`),
    },
    from: sql`from movements
      join ${customers} on ${customers.id} = movements.customer_id
      join ${currencies} on ${currencies.code} = movements.currency
      group by ${customers.id}, ${currencies.code}
      order by ${worth(sql`sum(movements.amount)`)} desc, ${customers.id}
      limit 100`,
  }),
  credit: () => ({
    columns: { customer: customers.name, email: customers.email, currency, credit: money(sql`${customers.credit}`) },
    from: sql`from ${customers}
      join ${currencies} on ${currencies.code} = ${customers.currency}
      where ${customers.credit} > 0
      order by ${worth(sql`${customers.credit}`)} desc, ${customers.id}`,
  }),
  promotions: (question) => ({
    columns: {
      code: promotions.code,
      currency,
      orders: sql`count(*)`,
      ordered: money(sql`sum(${orders.total})`),
    },
    from: sql`from ${orders}
      join ${promotions} on ${promotions.id} = ${orders.promotionId}
      join ${customers} on ${customers.id} = ${orders.customerId}
      join ${currencies} on ${currencies.code} = ${customers.currency}
      where ${orders.status} in ('pending', 'active') and ${within(orders.createdAt, question)}
      group by ${promotions.id}, ${currencies.code}
      order by count(*) desc, ${promotions.code}, ${currencies.code}`,
  }),
  affiliates: () => ({
    columns: {
      customer: customers.name,
      email: customers.email,
      currency,
      visitors: affiliates.visitors,
      referrals: sql`(select count(*) from ${referrals} where ${referrals.affiliateId} = ${affiliates.id})`,
      earned: money(sql`earned.amount`),
      paidOut: money(
        sql`(select sum(${payouts.amount}) from ${payouts} where ${payouts.affiliateId} = ${affiliates.id})`,
      ),
    },
    from: sql`from ${affiliates}
      join ${customers} on ${customers.id} = ${affiliates.customerId}
      join ${currencies} on ${currencies.code} = ${customers.currency}
      cross join lateral (
        select coalesce(sum(${commissions.amount}), 0) as amount
        from ${commissions}
        where ${commissions.affiliateId} = ${affiliates.id} and not ${commissions.reversed}
      ) as earned
      order by ${worth(sql`earned.amount`)} desc, ${affiliates.id}`,
  }),
  cancellations: (question) => ({
    columns: {
      requestedOn: dayOf(cancelRequests.createdAt, question),
      customer: customers.name,
      product: itemName,
      domain: services.domain,
      ending: cancelRequests.kind,
      reason: cancelRequests.reason,
    },
    from: sql`from ${cancelRequests}
      join ${services} on ${services.id} = ${cancelRequests.serviceId}
      join ${customers} on ${customers.id} = ${services.customerId}
      left join ${products} on ${products.id} = ${services.productId}
      where ${within(cancelRequests.createdAt, question)}
      order by ${cancelRequests.id}`,
  }),
  domains: ({ today }) => ({
    columns: {
      domain: domains.name,
      customer: customers.name,
      registrar: domains.registrar,
      expiresOn: domains.expiresOn,
      autoRenew: domains.autoRenew,
    },
    from: sql`from ${domains}
      join ${customers} on ${customers.id} = ${domains.customerId}
      where ${and(
        inArray(domains.status, LiveDomainStatus.literals),
        lt(domains.expiresOn, CalendarDate.addDays(today, 60)),
      )}
      order by ${domains.expiresOn}, ${domains.name}`,
  }),
  daily: (question) => ({
    given: sql`days as (
        select generate_series(${question.from}::date, ${question.until}::date, interval '1 day')::date as day
      ),
      events (day, kind) as (
        select ${dayOf(orders.createdAt, question)}, 'placed' from ${orders} where ${within(orders.createdAt, question)}
        union all
        select ${dayOf(activities.createdAt, question)}, 'accepted' from ${activities}
        where ${activities.activity} ->> '_tag' = 'OrderAccepted' and ${within(activities.createdAt, question)}
        union all
        select ${invoices.issuedOn}, 'issued' from ${invoices}
        where ${invoices.status} <> 'draft' and ${invoices.past} is null
          and ${invoices.issuedOn} between ${question.from} and ${question.until}
        union all
        select ${invoices.paidOn}, 'paid' from ${invoices}
        where ${invoices.past} is distinct from 'settled' and ${invoices.paidOn} between ${question.from} and ${question.until}
        union all
        select ${dayOf(tickets.createdAt, question)}, 'opened' from ${tickets} where ${within(tickets.createdAt, question)}
        union all
        select answered.day, 'answered' from (
          select distinct ${dayOf(ticketReplies.createdAt, question)} as day, ${ticketReplies.ticketId}
          from ${ticketReplies}
          where ${ticketReplies.author} = 'staff' and not ${ticketReplies.internal}
            and ${within(ticketReplies.createdAt, question)}
        ) as answered
        union all
        select ${dayOf(cancelRequests.createdAt, question)}, 'cancellation' from ${cancelRequests}
        where ${within(cancelRequests.createdAt, question)}
      )`,
    columns: {
      day: sql`day`,
      newOrders: sql`count(*) filter (where events.kind = 'placed')`,
      acceptedOrders: sql`count(*) filter (where events.kind = 'accepted')`,
      invoicesIssued: sql`count(*) filter (where events.kind = 'issued')`,
      invoicesPaid: sql`count(*) filter (where events.kind = 'paid')`,
      ticketsOpened: sql`count(*) filter (where events.kind = 'opened')`,
      ticketsAnswered: sql`count(*) filter (where events.kind = 'answered')`,
      cancellations: sql`count(*) filter (where events.kind = 'cancellation')`,
    },
    from: sql`from days left join events using (day) group by day order by day`,
  }),
  domain_notices: (question) => ({
    columns: {
      domain: domains.name,
      customer: customers.name,
      expiresOn: domainNotices.expiresOn,
      daysFromExpiry: domainNotices.days,
      recipient: emailLogs.recipient,
      sentOn: dayOf(emailLogs.sentAt, question),
    },
    from: sql`from ${domainNotices}
      join ${domains} on ${domains.id} = ${domainNotices.domainId}
      join ${customers} on ${customers.id} = ${domains.customerId}
      left join ${emailLogs} on ${emailLogs.mailId} = ${domainNotices.mailId}
      where ${within(domainNotices.createdAt, question)}
      order by ${domainNotices.id}, ${emailLogs.recipient}`,
  }),
  suspended: (question) => ({
    columns: {
      since: dayOf(sql`suspended.at`, question),
      customer: customers.name,
      product: itemName,
      domain: services.domain,
      reason: services.suspension,
    },
    // The last suspension that the log knows of. Services suspended before there was a log have none.
    from: sql`from ${services}
      join ${customers} on ${customers.id} = ${services.customerId}
      left join ${products} on ${products.id} = ${services.productId}
      cross join lateral (
        select max(${activities.createdAt}) as at
        from ${activities}
        where ${activities.customerId} = ${services.customerId}
          and ${activities.activity} ->> '_tag' = 'ServiceActed'
          and ${activities.activity} ->> 'action' = 'suspend'
          and ${activities.activity} ->> 'serviceId' = ${services.id}::text
      ) as suspended
      where ${services.status} = 'suspended'
      order by suspended.at nulls first, ${services.id}`,
  }),
  credit_given: (question) => ({
    columns: {
      day: dayOf(creditEntries.createdAt, question),
      customer: customers.name,
      reason: creditEntries.reason,
      currency,
      amount: money(sql`${creditEntries.amount}`),
    },
    from: sql`from ${creditEntries}
      join ${customers} on ${customers.id} = ${creditEntries.customerId}
      join ${currencies} on ${currencies.code} = ${customers.currency}
      where ${creditEntries.amount} > 0 and ${isOwnCredit} and ${within(creditEntries.createdAt, question)}
      order by ${creditEntries.createdAt}, ${creditEntries.id}`,
  }),
  hosted_domains: (question) => ({
    columns: {
      domain: hostedLooks.domain,
      customer: customers.name,
      server: servers.name,
      leading: hostedLooks.leading,
      addresses: sql`array_to_string(array(select jsonb_array_elements_text(${looks.addresses})), ' ')`,
      certificate: looks.certificateState,
      issuer: sql`${looks.certificate}->>'issuer'`,
      validUntil: dayOf(sql`(${looks.certificate}->>'validUntil')::timestamptz`, question),
      checkedOn: dayOf(looks.checkedAt, question),
    },
    // What leads elsewhere comes first, then the certificates that need care.
    from: sql`from ${hostedLooks}
      join ${looks} on ${looks.name} = ${hostedLooks.domain}
      join ${services} on ${services.id} = ${hostedLooks.serviceId}
      join ${customers} on ${customers.id} = ${services.customerId}
      left join ${servers} on ${servers.id} = ${services.serverId}
      order by ${hostedLooks.leading} = 'here', ${looks.certificateState} = 'valid', ${hostedLooks.domain}`,
  }),
  /**
   * The services of each server, and what they bring in a month against what
   * it costs, in the currency of the operator. An add-on in the account of its
   * service counts for the server of that service.
   */
  servers: (question) => ({
    given: sql`income as (
      select coalesce(
          ${services.serverId},
          (select parent.server_id from ${services} as parent where parent.id = ${services.parentId})
        ) as server_id,
        sum(${worth(monthly(services, itemTaxable, question))}) as worth
      from ${services}
      left join ${products} on ${products.id} = ${services.productId}
      join ${customers} on ${customers.id} = ${services.customerId}
      ${theirGroup}
      join ${currencies} on ${currencies.code} = ${customers.currency}
      where ${isRecurring(services)}
      group by 1
    )`,
    columns: {
      server: servers.name,
      module: servers.module,
      active: sql`count(*) filter (where ${inArray(services.status, RunningServiceStatus.literals)})`,
      suspended: sql`count(*) filter (where ${services.status} = 'suspended')`,
      pending: sql`count(*) filter (where ${services.status} = 'pending')`,
      limit: servers.maxAccounts,
      income: money(sql`round(income.worth * 10::float8 ^ ${currencies.decimals})`),
      cost: sql`case when ${servers.monthlyCost} is not null then ${money(sql`${servers.monthlyCost}`)} end`,
      margin: sql`case when ${servers.monthlyCost} is not null then ${money(
        sql`round(coalesce(income.worth, 0) * 10::float8 ^ ${currencies.decimals}) - ${servers.monthlyCost}`,
      )} end`,
    },
    from: sql`from ${servers}
      join ${currencies} on ${currencies.isDefault}
      left join ${services} on ${services.serverId} = ${servers.id}
      left join income on income.server_id = ${servers.id}
      group by ${servers.id}, ${currencies.code}, income.worth
      order by ${servers.name}, ${servers.id}`,
  }),
  /** What each running service used when it was last asked, in the last week, the fullest first. */
  usage: ({ today }) => ({
    given: sql`latest as (
      select distinct on (${usageDays.serviceId}) ${usageDays.serviceId}, ${usageDays.day},
        max(${usageDays.amount}) filter (where ${usageDays.metric} = 'disk') as disk_megabytes,
        max(${usageDays.quota}) filter (where ${usageDays.metric} = 'disk') as disk_limit,
        max(${usageDays.counter}) filter (where ${usageDays.metric} = 'traffic') as traffic_megabytes,
        max(${usageDays.quota}) filter (where ${usageDays.metric} = 'traffic') as traffic_limit
      from ${usageDays}
      where ${usageDays.day} >= ${CalendarDate.addDays(today, -7)}
      group by ${usageDays.serviceId}, ${usageDays.day}
      order by ${usageDays.serviceId}, ${usageDays.day} desc
    )`,
    columns: {
      customer: customers.name,
      product: products.name,
      domain: services.domain,
      server: servers.name,
      day: sql`latest.day`,
      disk: sql`latest.disk_megabytes`,
      diskShare: shareOfLimit(sql`latest.disk_megabytes`, sql`latest.disk_limit`),
      traffic: sql`latest.traffic_megabytes`,
      trafficShare: shareOfLimit(sql`latest.traffic_megabytes`, sql`latest.traffic_limit`),
    },
    from: sql`from latest
      join ${services} on ${services.id} = latest.service_id
      join ${customers} on ${customers.id} = ${services.customerId}
      join ${products} on ${products.id} = ${services.productId}
      left join ${servers} on ${servers.id} = ${services.serverId}
      where ${inArray(services.status, RunningServiceStatus.literals)}
      order by greatest(
        ${shareOfLimit(sql`latest.disk_megabytes`, sql`latest.disk_limit`)},
        ${shareOfLimit(sql`latest.traffic_megabytes`, sql`latest.traffic_limit`)}
      ) desc nulls last, latest.disk_megabytes desc nulls last, ${services.id}`,
  }),
  support: (question) => ({
    columns: {
      department: departments.name,
      tickets: sql`count(*)`,
      stillOpen,
      // Half of the first replies came sooner.
      firstReplyHours: sql`round((percentile_cont(0.5) within group (
        order by extract(epoch from answers.first_at - ${tickets.createdAt})
      ) / 3600)::numeric, 1)`,
      rating: sql`round(avg(answers.rating), 1)`,
    },
    from: sql`from ${tickets}
      join ${departments} on ${departments.id} = ${tickets.departmentId}
      join ${ticketStatuses} on ${ticketStatuses.id} = ${tickets.status}
      cross join lateral (
        select min(${ticketReplies.createdAt}) as first_at, avg(${ticketReplies.rating}) as rating
        from ${ticketReplies}
        where ${ticketReplies.ticketId} = ${tickets.id}
          and ${ticketReplies.author} = 'staff' and not ${ticketReplies.internal}
      ) as answers
      where ${within(tickets.createdAt, question)}
      group by ${departments.id}
      order by ${departments.position}, ${departments.id}`,
  }),
  tags: (question) => ({
    columns: { tag: sql`tag`, tickets: sql`count(*)`, stillOpen },
    from: sql`from ${tickets}
      join ${ticketStatuses} on ${ticketStatuses.id} = ${tickets.status}
      cross join lateral jsonb_array_elements_text(${tickets.tags}) as tag
      where ${within(tickets.createdAt, question)}
      group by tag
      order by count(*) desc, tag`,
  }),
  answers: (question) => ({
    columns: {
      month: sql`answered.month`,
      administrator: admins.name,
      answers: sql`count(*)`,
      tickets: sql`count(distinct answered.ticket_id)`,
    },
    from: sql`from (
        select ${monthOf(ticketReplies.createdAt, question)} as month, ${ticketReplies.adminId} as admin_id,
          ${ticketReplies.ticketId} as ticket_id
        from ${ticketReplies}
        where ${ticketReplies.author} = 'staff' and not ${ticketReplies.internal}
          and ${within(ticketReplies.createdAt, question)}
      ) as answered
      join ${admins} on ${admins.id} = answered.admin_id
      group by answered.month, ${admins.id}
      order by answered.month, count(*) desc, ${admins.id}`,
  }),
  scores: (question) => ({
    columns: {
      administrator: admins.name,
      opinions: sql`count(*)`,
      rating: sql`round(avg(${ticketScores.score}), 1)`,
    },
    from: sql`from ${ticketScores}
      join ${ticketOpinions} on ${ticketOpinions.ticketId} = ${ticketScores.ticketId}
      join ${admins} on ${admins.id} = ${ticketScores.adminId}
      where ${within(ticketOpinions.createdAt, question)}
      group by ${admins.id}
      order by avg(${ticketScores.score}) desc, count(*) desc, ${admins.id}`,
  }),
  opinions: (question) => ({
    columns: {
      givenOn: dayOf(ticketOpinions.createdAt, question),
      ticket: tickets.number,
      customer: sql`coalesce(${customers.name}, ${tickets.guestName})`,
      rating: sql`(select round(avg(${ticketScores.score}), 1) from ${ticketScores}
        where ${ticketScores.ticketId} = ${tickets.id})`,
      comment: ticketOpinions.comment,
    },
    from: sql`from ${ticketOpinions}
      join ${tickets} on ${tickets.id} = ${ticketOpinions.ticketId}
      left join ${customers} on ${customers.id} = ${tickets.customerId}
      where ${within(ticketOpinions.createdAt, question)}
      order by ${ticketOpinions.createdAt} desc, ${tickets.id}`,
  }),
  low_scores: (question) => ({
    columns: {
      givenOn: dayOf(ticketOpinions.createdAt, question),
      ticket: tickets.number,
      administrator: admins.name,
      score: ticketScores.score,
      comment: ticketOpinions.comment,
      answer: sql`answered.message`,
    },
    from: sql`from ${ticketScores}
      join ${ticketOpinions} on ${ticketOpinions.ticketId} = ${ticketScores.ticketId}
      join ${tickets} on ${tickets.id} = ${ticketScores.ticketId}
      join ${admins} on ${admins.id} = ${ticketScores.adminId}
      left join lateral (
        select ${ticketReplies.message} as message
        from ${ticketReplies}
        where ${ticketReplies.ticketId} = ${ticketScores.ticketId} and ${ticketReplies.adminId} = ${ticketScores.adminId}
          and ${ticketReplies.author} = 'staff' and not ${ticketReplies.internal}
          and ${ticketReplies.createdAt} <= ${ticketOpinions.createdAt}
        order by ${ticketReplies.createdAt} desc, ${ticketReplies.id} desc
        limit 1
      ) as answered on true
      where ${ticketScores.score} <= 2 and ${within(ticketOpinions.createdAt, question)}
      order by ${ticketOpinions.createdAt} desc, ${tickets.id}, ${admins.id}`,
  }),
  projects: (question) => ({
    columns: {
      project: projects.title,
      customer: customers.name,
      responsible: admins.name,
      createdOn: dayOf(projects.createdAt, question),
      dueOn: projects.dueOn,
      isDone: sql`${projectStatuses.meaning} = 'done'`,
      tasks: sql`(select count(*) from ${projectTasks} where ${projectTasks.projectId} = ${projects.id})`,
      tasksDone: sql`(select count(*) from ${projectTasks}
        where ${projectTasks.projectId} = ${projects.id} and ${projectTasks.doneAt} is not null)`,
      hours: sql`(select ${hoursOf()} from ${timeEntries} where ${timeEntries.projectId} = ${projects.id})`,
    },
    from: sql`from ${projects}
      join ${projectStatuses} on ${projectStatuses.id} = ${projects.status}
      left join ${customers} on ${customers.id} = ${projects.customerId}
      left join ${admins} on ${admins.id} = ${projects.assigneeId}
      where ${within(projects.createdAt, question)}
      order by ${projects.createdAt} desc, ${projects.id}`,
  }),
  project_time: (question) => ({
    columns: {
      administrator: admins.name,
      project: projects.title,
      hours: hoursOf(),
      billedHours: hoursOf(sql`${timeEntries.billableId} is not null`),
    },
    from: sql`from ${timeEntries}
      join ${projects} on ${projects.id} = ${timeEntries.projectId}
      left join ${admins} on ${admins.id} = ${timeEntries.adminId}
      where ${timeEntries.endedAt} is not null and ${within(timeEntries.startedAt, question)}
      group by ${admins.id}, ${projects.id}
      order by ${admins.name}, ${admins.id}, ${hoursOf()} desc, ${projects.id}`,
  }),
  project_money: (question) => ({
    // Each billable item of time belongs to one project.
    given: sql`${entries(question)},
      billed as (
        select distinct ${timeEntries.billableId} as billable_id, ${timeEntries.projectId} as project_id
        from ${timeEntries}
        where ${timeEntries.billableId} is not null
      )`,
    columns: {
      project: projects.title,
      customer: customers.name,
      currency,
      invoices: sql`count(distinct entries.invoice_id)`,
      paid: money(sql`sum(entries.amount)`),
    },
    from: sql`from entries
      join ${invoiceItems} on ${invoiceItems.id} = entries.item_id
      join billed on billed.billable_id = ${invoiceItems.billableId}
      join ${projects} on ${projects.id} = billed.project_id
      join ${customers} on ${customers.id} = ${projects.customerId}
      join ${currencies} on ${currencies.code} = ${customers.currency}
      group by ${projects.id}, ${customers.id}, ${currencies.code}
      order by ${currencies.code}, sum(entries.amount) desc, ${projects.id}`,
  }),
};
