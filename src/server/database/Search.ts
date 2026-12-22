/** Looking for records by what someone types, and by what they have filled in of a filter. */
import { type AnyColumn, and, EmptyFilter, or, type SQL, sql, type SQLWrapper } from "drizzle-orm";
import { Array, pipe, String } from "effect";
import { IpNetwork } from "effect/net";

import { toAscii } from "#domain/Text";

/** A pattern for `like` that finds a text anywhere, in which `%` and `_` mean themselves. */
export const containing = (text: string): string => `%${String.replace(/[\\%_]/g, "\\$&")(text)}%`;

/**
 * What texts are compared by: without capitals, without accents, and without
 * the widths that letters have in East Asia. It is a function of the
 * database, so that its indexes know it too.
 */
export const folded = (text: SQLWrapper | string) => sql`folded(${text})`;

const joined = (...columns: ReadonlyArray<SQLWrapper>) =>
  folded(
    sql.join(
      Array.map(columns, (column) => sql`coalesce(${column}, '')`),
      sql` || ' ' || `,
    ),
  );

type Columns<Name extends string> = Readonly<Record<Name, AnyColumn>>;

/** What each kind of record is found by. The table has an index of the same, in which the database finds parts of words. */
export const searchable = {
  affiliate: ({ code }: Columns<"code">) => joined(code),
  billable: ({ description }: Columns<"description">) => joined(description),
  contact: ({ email, name, phone }: Columns<"email" | "name" | "phone">) => joined(name, email, phone),
  customer: ({ company, email, name, phone, taxId }: Columns<"company" | "email" | "name" | "phone" | "taxId">) =>
    joined(name, company, email, phone, taxId),
  domain: ({ name }: Columns<"name">) => joined(name),
  invoice: ({ number }: Columns<"number">) => joined(number),
  mistake: ({ trace }: Columns<"trace">) => joined(trace),
  order: ({ number }: Columns<"number">) => joined(number),
  payMethod: ({ label }: Columns<"label">) => joined(label),
  promotion: ({ code }: Columns<"code">) => joined(code),
  quote: ({ number, prospect, subject }: Columns<"number" | "prospect" | "subject">) =>
    joined(number, subject, sql`${prospect} ->> 'name'`, sql`${prospect} ->> 'email'`),
  service: ({ domain, ip, username }: Columns<"domain" | "ip" | "username">) => joined(domain, username, ip),
  ticket: ({ guestEmail, guestName, number, subject }: Columns<"guestEmail" | "guestName" | "number" | "subject">) =>
    joined(number, subject, guestName, guestEmail),
  transaction: ({ reference }: Columns<"reference">) => joined(reference),
};

/** What each of the words is that someone looks for. Names of domains are stored in ASCII form. */
const wanted = (search: string) =>
  pipe(
    String.normalize("NFKC")(search),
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
  const whole = folded(String.trim(String.normalize("NFKC")(search)));
  return sql`case
    when ${text} = ${whole} then 0
    when starts_with(${text}, ${whole}) then 1
    when position(' ' || ${whole} in ${text}) > 0 then 2
    else 3 end`;
};

/** Whether an address is in a network. */
export const isFrom = (ip: SQLWrapper, network: IpNetwork.IpNetwork): SQL =>
  sql`${ip} <<= ${IpNetwork.format(network)}::inet`;

/** A part of a filter, which lets everything through if it was left out. */
export const given = <A>(part: A | undefined) => (part === undefined ? EmptyFilter : part);

/** What comes after an entry of a list that begins with the newest. */
export const after = <Id>(before: Id | undefined) => given(before === undefined ? undefined : { lt: before });
