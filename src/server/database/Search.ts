/** Looking for a text within others, and for records by what someone has filled in of a filter. */
import { type AnyColumn, EmptyFilter, ilike, or, type SQL } from "drizzle-orm";
import { Array, String } from "effect";

/** A pattern for `like` that finds a text anywhere, in which `%` and `_` mean themselves. */
export const containing = (text: string): string => `%${String.replace(/[\\%_]/g, "\\$&")(text)}%`;

/** Whether a text is in one of the columns, if one is looked for. */
export const matching = (search: string | undefined, columns: ReadonlyArray<AnyColumn>): SQL | undefined =>
  search === undefined || search === ""
    ? undefined
    : or(...Array.map(columns, (column) => ilike(column, containing(search))));

/** A part of a filter, which lets everything through if it was left out. */
export const given = <A>(part: A | undefined) => (part === undefined ? EmptyFilter : part);

/** What comes after an entry of a list that begins with the newest. */
export const after = <Id>(before: Id | undefined) => given(before === undefined ? undefined : { lt: before });
