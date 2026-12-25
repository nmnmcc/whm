/**
 * Who has asked, written or added something. What is of an account and names no contact is from its owner. So before
 * somebody else becomes that, whatever the owner until then has said has to name them.
 */
import { and, eq, inArray, isNull } from "drizzle-orm";
import { Array, Effect } from "effect";

import { contactName } from "#domain/Accounts";
import type { ContactId, CustomerId } from "#domain/Ids";

import { Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";

const { customerFiles, projectFiles, projectMessages, projects, quoteMessages, quotes, ticketReplies, tickets } =
  tables;

/** What is read of whoever has said something. */
export const ofAuthor = {
  admin: { columns: { name: true } },
  contact: { columns: { name: true, email: true } },
} as const;

export interface Said {
  readonly isStaff: boolean;
  readonly admin: { readonly name: string } | null;
  readonly contact: Parameters<typeof contactName>[0] | null;
}

/** How whoever has said something is called. The account stands for its owner. */
export const nameOf = ({ admin, contact, isStaff }: Said, account: { readonly name: string } | null): string | null => {
  if (isStaff) return admin?.name ?? null;
  return contact === null ? (account?.name ?? null) : contactName(contact);
};

/** Where the owner of an account has said something: each table, and which of its rows. */
export const ofOwner = Effect.fnUntraced(function* (customerId: CustomerId) {
  const writer = yield* Writer;
  const ownOf = (table: typeof projects | typeof quotes | typeof tickets) =>
    writer.select({ id: table.id }).from(table).where(eq(table.customerId, customerId));
  const said = [
    { table: customerFiles, isTheirs: and(eq(customerFiles.customerId, customerId), eq(customerFiles.isSent, true)) },
    { table: tickets, isTheirs: eq(tickets.customerId, customerId) },
    {
      table: ticketReplies,
      isTheirs: and(eq(ticketReplies.author, "customer"), inArray(ticketReplies.ticketId, ownOf(tickets))),
    },
    {
      table: quoteMessages,
      isTheirs: and(eq(quoteMessages.isStaff, false), inArray(quoteMessages.quoteId, ownOf(quotes))),
    },
    {
      table: projectMessages,
      isTheirs: and(eq(projectMessages.isStaff, false), inArray(projectMessages.projectId, ownOf(projects))),
    },
    {
      table: projectFiles,
      isTheirs: and(eq(projectFiles.isStaff, false), inArray(projectFiles.projectId, ownOf(projects))),
    },
  ];
  return Array.map(said, ({ isTheirs, table }) => ({ table, which: and(isNull(table.contactId), isTheirs) }));
});

/** Has everything that the owner of an account has said name the contact that they are from now on. */
export const handOver = Effect.fn("Authors.handOver")(function* (customerId: CustomerId, former: ContactId) {
  const writer = yield* Writer;
  for (const { table, which } of yield* ofOwner(customerId))
    yield* writer.update(table).set({ contactId: former }).where(which);
});
