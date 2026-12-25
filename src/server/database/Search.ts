/** Looking for records by what someone types, and by what they have filled in of a filter. */
import { type AnyColumn, and, EmptyFilter, or, type SQL, sql, type SQLWrapper } from "drizzle-orm";
import { Array, pipe, String } from "effect";
import { IpNetwork } from "effect/net";

import type { CalendarDate } from "#domain/CalendarDate";
import { toAscii } from "#domain/Text";
import { normalized } from "#domain/Unicode";

/** A pattern for `like` that finds a text anywhere, in which `%` and `_` mean themselves. */
export const containing = (text: string): string => `%${String.replace(/[\\%_]/g, "\\$&")(text)}%`;

/**
 * What texts are compared by: without capitals, without accents, and without
 * the widths that letters have in East Asia. It is a function of the
 * database, so that its indexes know it too.
 */
export const folded = (text: SQLWrapper | string) => sql`folded(${text})`;

/** What several texts say together. */
export const joined = (...columns: ReadonlyArray<SQLWrapper>) =>
  folded(
    sql.join(
      Array.map(columns, (column) => sql`coalesce(${column}, '')`),
      sql` || ' ' || `,
    ),
  );

/** A text of the operator in all its languages. */
export const inAnyLanguage = (translated: SQLWrapper): SQL =>
  folded(sql`jsonb_path_query_array(${translated}, '$.*')::text`);

type Columns<Name extends string> = Readonly<Record<Name, AnyColumn>>;

/** What each kind of record is found by. The table has an index of the same, in which the database finds parts of words. */
export const searchable = {
  /** All that an entry of the log says, without what its parts are called. */
  activity: ({ activity }: Columns<"activity">) =>
    folded(sql`jsonb_path_query_array(${activity}, 'strict $.** ? (@.type() == "string")')::text`),
  affiliate: ({ code }: Columns<"code">) => joined(code),
  bankEntry: ({ party, partyAccount, text }: Columns<"party" | "partyAccount" | "text">) =>
    joined(party, partyAccount, text),
  billable: ({ description }: Columns<"description">) => joined(description),
  contact: ({ email, name, phone }: Columns<"email" | "name" | "phone">) => joined(name, email, phone),
  customer: ({ company, email, name, phone, taxId }: Columns<"company" | "email" | "name" | "phone" | "taxId">) =>
    joined(name, company, email, phone, taxId),
  /** The provider writes it in a mail about the dispute. */
  dispute: ({ reference }: Columns<"reference">) => joined(reference),
  domain: ({ name }: Columns<"name">) => joined(name),
  invoice: ({ number }: Columns<"number">) => joined(number),
  /** A mail that went out. */
  mail: ({ recipient, subject }: Columns<"recipient" | "subject">) => joined(subject, recipient),
  /** A mail that came in. */
  incoming: ({ recipient, sender, senderName, subject }: Columns<"recipient" | "sender" | "senderName" | "subject">) =>
    joined(subject, sender, senderName, recipient),
  mistake: ({ trace }: Columns<"trace">) => joined(trace),
  order: ({ number }: Columns<"number">) => joined(number),
  /** Whoever looks for a project knows what it is called. */
  project: ({ title }: Columns<"title">) => joined(title),
  payMethod: ({ label }: Columns<"label">) => joined(label),
  promotion: ({ code }: Columns<"code">) => joined(code),
  quote: ({ number, prospect, subject }: Columns<"number" | "prospect" | "subject">) =>
    joined(number, subject, sql`${prospect} ->> 'name'`, sql`${prospect} ->> 'email'`),
  server: ({ hostname, ip, name }: Columns<"hostname" | "ip" | "name">) => joined(name, hostname, ip),
  service: ({ domain, ip, username }: Columns<"domain" | "ip" | "username">) => joined(domain, username, ip),
  staffNote: ({ text, title }: Columns<"text" | "title">) => joined(title, text),
  todo: ({ text, title }: Columns<"text" | "title">) => joined(title, text),
  ticket: ({ guestEmail, guestName, number, subject }: Columns<"guestEmail" | "guestName" | "number" | "subject">) =>
    joined(number, subject, guestName, guestEmail),
  transaction: ({ reference }: Columns<"reference">) => joined(reference),
};

/** What each of the words is that someone looks for. Names of domains are stored in ASCII form. */
const wanted = (search: string) =>
  pipe(
    normalized("NFKC")(search),
    String.split(/\s+/),
    Array.filter(String.isNonEmpty),
    Array.map((word) => Array.dedupe([word, toAscii(word)])),
  );

/** Whether each word that someone looks for is in a text. Nothing is said if they look for none. */
export const matching = (search: string | undefined, text: SQL): SQL | undefined =>
  and(
    ...Array.map(wanted(search ?? ""), (forms) =>
      or(...Array.map(forms, (form) => sql`${text} like ${folded(containing(form))}`)),
    ),
  );

/** How well a text fits: the same, the same at its beginning, at the beginning of a word, or only somewhere. */
export const closeness = (search: string, text: SQL): SQL => {
  const whole = folded(String.trim(normalized("NFKC")(search)));
  return sql`case
    when ${text} = ${whole} then 0
    when starts_with(${text}, ${whole}) then 1
    when position(' ' || ${whole} in ${text}) > 0 then 2
    else 3 end`;
};

/** Whether an address is in a network. */
export const isFrom = (ip: SQLWrapper, network: IpNetwork.IpNetwork): SQL =>
  sql`${ip} <<= ${IpNetwork.format(network)}::inet`;

/**
 * Whether a moment is on one of some days, on the clocks of a zone. Without a
 * first or a last one there is no end on that side. Written so that an index
 * on the column is of use.
 */
export const within = (
  moment: SQLWrapper,
  { from, until, zone }: { readonly from?: CalendarDate; readonly until?: CalendarDate; readonly zone: string },
): SQL =>
  sql`(${moment} >= ${from ?? "-infinity"}::date::timestamp at time zone ${zone}
    and ${moment} < (${until ?? "infinity"}::date + 1)::timestamp at time zone ${zone})`;

/** Whether something names one of some records. */
export const naming = (names: SQLWrapper, ids: ReadonlyArray<string>): SQL =>
  sql`${names} ?| ${sql.param([...ids])}::text[]`;

/** A part of a filter, which lets everything through if it was left out. */
export const given = <A>(part: A | undefined) => (part === undefined ? EmptyFilter : part);

/** What comes after an entry of a list that begins with the newest. */
export const after = <Id>(before: Id | undefined) => given(before === undefined ? undefined : { lt: before });

/** The same in a log, where the ID of an entry tells its age, whichever log it is from. */
export const since = <Id>(ids: { readonly make: (id: string) => Id }, before: string | undefined) =>
  after(before === undefined ? undefined : ids.make(before));
