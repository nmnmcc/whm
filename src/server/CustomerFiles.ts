/** Files that staff keep with an account. The customer sees and downloads those that are shared, and no others. */
import { and, eq } from "drizzle-orm";
import { Array, Effect } from "effect";

import type { AccountFileView, FileInput, OwnFileView } from "#domain/CustomerFiles";
import type { CustomerFileId, CustomerId } from "#domain/Ids";

import { Actor } from "./Actor.ts";
import { sending, type StoredFile } from "./Attachments.ts";
import { Database, Writer } from "./database/Database.ts";
import { customerFiles } from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import { Account, asked, auditAccount, first, known } from "./Operation.ts";

const shown = { id: true, title: true, name: true, size: true, createdAt: true } as const;

/** All files of an account, the newest first. */
export const list = Effect.fn("CustomerFiles.list")(function* (customerId: CustomerId) {
  const { read } = yield* Database;
  yield* asked(read.query.customers.findFirst({ where: { id: customerId }, columns: { id: true } }));
  const found = yield* read.query.customerFiles.findMany({
    where: { customerId },
    columns: { ...shown, shared: true },
    with: { admin: { columns: { id: true, name: true } } },
    orderBy: { id: "desc" },
  });
  return Array.map(found, ({ admin, ...file }): AccountFileView => ({ ...file, author: admin }));
});

/** Keeps the one file that came. */
export const add = Effect.fn("CustomerFiles.add")(function* (input: FileInput, files: ReadonlyArray<StoredFile>) {
  const writer = yield* Writer;
  const actor = yield* Actor;
  const { customer } = yield* Account;
  const [file] = files;
  if (file === undefined) return yield* refuse("file_missing");
  const { id } = yield* known(
    first(
      writer
        .insert(customerFiles)
        .values({ ...file, ...input, customerId: customer.id, adminId: actor._tag === "Admin" ? actor.id : null })
        .returning({ id: customerFiles.id }),
    ),
  );
  yield* auditAccount({ _tag: "AccountFileAdded", ...input });
  return id;
});

/** One of the account, locked for a change. */
const fileOf = Effect.fnUntraced(function* (id: CustomerFileId) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  return yield* asked(
    first(
      writer
        .select()
        .from(customerFiles)
        .where(and(eq(customerFiles.id, id), eq(customerFiles.customerId, customer.id)))
        .for("update"),
    ),
  );
});

export const edit = Effect.fn("CustomerFiles.edit")(function* (id: CustomerFileId, input: FileInput) {
  const writer = yield* Writer;
  const before = yield* fileOf(id);
  if (before.title === input.title && before.shared === input.shared) return;
  yield* writer.update(customerFiles).set(input).where(eq(customerFiles.id, id));
  yield* auditAccount({ _tag: "AccountFileChanged", ...input });
});

/** Forgets a file. What lies in its store goes with the daily sweep. */
export const remove = Effect.fn("CustomerFiles.remove")(function* (id: CustomerFileId) {
  const writer = yield* Writer;
  const { title } = yield* fileOf(id);
  yield* writer.delete(customerFiles).where(eq(customerFiles.id, id));
  yield* auditAccount({ _tag: "AccountFileRemoved", title });
});

export const download = Effect.fn("CustomerFiles.download")(function* (customerId: CustomerId, id: CustomerFileId) {
  const { read } = yield* Database;
  return yield* sending(yield* asked(read.query.customerFiles.findFirst({ where: { id, customerId } })));
});

/** The files of the account that the customer sees. */
export const ownList = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const found: ReadonlyArray<OwnFileView> = yield* read.query.customerFiles.findMany({
    where: { customerId: customer.id, shared: true },
    columns: shown,
    orderBy: { id: "desc" },
  });
  return found;
}).pipe(Effect.withSpan("CustomerFiles.ownList"));

/** A file that the customer sees. The others are not there for them. */
export const ownFile = Effect.fn("CustomerFiles.ownFile")(function* (id: CustomerFileId) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  return yield* sending(
    yield* asked(read.query.customerFiles.findFirst({ where: { id, customerId: customer.id, shared: true } })),
  );
});
