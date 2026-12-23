/** Whose a record is. */
import { type SQL, sql, type SQLWrapper } from "drizzle-orm";
import { Array } from "effect";

import * as tables from "./schema/index.ts";

const { contacts, customers, domains, invoices, orders, projects, quotes, services, tickets, transactions } = tables;

/** The records that customers have. */
const held = [services, domains, invoices, orders, quotes, tickets, projects, transactions, contacts];

/** The customer who has the record with this ID, or who is it themselves. No two records have the same ID, whatever they are. */
export const holderOf = (id: SQLWrapper): SQL =>
  sql`coalesce(
    (select ${customers.id} from ${customers} where ${customers.id} = ${id}),
    ${sql.join(
      Array.map(held, (table) => sql`(select ${table.customerId} from ${table} where ${table.id} = ${id})`),
      sql`, `,
    )})`;
