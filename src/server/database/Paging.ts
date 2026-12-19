/** Lists in another order than that of the IDs. */
import { type AnyColumn, sql, type Table } from "drizzle-orm";

/**
 * Whether a row comes after another one, which is known by its ID, if the
 * latest moment comes first. Rows of the same moment are in the order of
 * their IDs.
 */
export const isAfter = (
  row: { readonly id: AnyColumn; readonly at: AnyColumn },
  { at, id, table }: { readonly table: Table; readonly id: AnyColumn; readonly at: AnyColumn },
  before: string,
) => sql`(${row.at}, ${row.id}) < (select ${at}, ${id} from ${table} where ${id} = ${before})`;
