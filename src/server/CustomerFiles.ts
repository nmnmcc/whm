/** Files of an account: those that staff keep there, those of them that the customer sees, and those that the customer sends. */
import { and, eq, ne } from "drizzle-orm";
import { Array, Effect, Equal, Predicate, String, Struct } from "effect";

import { contactName } from "#domain/Accounts";
import type { AccountFileView, FileInput, OwnFileInput, OwnFileView } from "#domain/CustomerFiles";
import { NotFound } from "#domain/Errors";
import type { CustomerFileId, CustomerId, ServiceId } from "#domain/Ids";

import { Actor, contactId } from "./Actor.ts";
import { sending, type StoredFile } from "./Attachments.ts";
import { Database, Writer } from "./database/Database.ts";
import { customerFiles } from "./database/schema/index.ts";
import { mailCustomer, mailStaff } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import { Account, asked, auditAccount, first, known } from "./Operation.ts";
import { ofOwnService } from "./Purchases.ts";
import { serviceName } from "./Reference.ts";

const shown = {
  columns: {
    id: true,
    title: true,
    name: true,
    size: true,
    standing: true,
    signBy: true,
    answersId: true,
    isSent: true,
    createdAt: true,
  },
  with: { service: ofOwnService },
} as const;

type Service = Parameters<typeof serviceName>[0] & { readonly customerId: CustomerId };

/** The service that a file is about, unless somebody else has it by now. */
const serviceFor = (customerId: CustomerId, service: Service | null) =>
  service?.customerId === customerId ? serviceName(service) : null;

/** All files of an account, the newest first. */
export const list = Effect.fn("CustomerFiles.list")(function* (customerId: CustomerId) {
  const { read } = yield* Database;
  const { name: customer } = yield* asked(
    read.query.customers.findFirst({ where: { id: customerId }, columns: { name: true } }),
  );
  const found = yield* read.query.customerFiles.findMany({
    ...shown,
    where: { customerId },
    with: { ...shown.with, admin: { columns: { name: true } }, contact: { columns: { name: true, email: true } } },
    orderBy: { id: "desc" },
  });
  return Array.map(found, ({ admin, contact, service, ...file }): AccountFileView => ({
    ...file,
    service: serviceFor(customerId, service),
    author: admin?.name ?? (contact === null ? (file.isSent ? customer : null) : contactName(contact)),
  }));
});

/** Makes sure that what a file is said to be about is a service of the account. */
const requireOwn = Effect.fnUntraced(function* (id: ServiceId | null) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  if (Predicate.isNotNull(id)) {
    yield* asked(read.query.services.findFirst({ where: { id, customerId: customer.id }, columns: { id: true } }));
  }
});

/** The day passes with what it was for. */
const kept = ({ signBy, ...input }: FileInput) => ({ ...input, signBy: input.standing === "to_sign" ? signBy : null });

const activityOf = ({ standing, title }: Pick<FileInput, "standing" | "title">) => ({
  title,
  shared: standing !== "internal",
});

/** Keeps the one file that came. */
const keep = Effect.fnUntraced(function* (
  values: Omit<typeof customerFiles.$inferInsert, "customerId" | keyof StoredFile> & Pick<FileInput, "standing">,
  files: ReadonlyArray<StoredFile>,
) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const [file] = files;
  if (file === undefined) return yield* refuse("file_missing");
  const { id, title } = yield* known(
    first(
      writer
        .insert(customerFiles)
        .values({ ...file, ...values, customerId: customer.id })
        .returning({ id: customerFiles.id, title: customerFiles.title }),
    ),
  );
  yield* auditAccount({ _tag: "AccountFileAdded", ...activityOf({ ...values, title }) });
  return id;
});

export const add = Effect.fn("CustomerFiles.add")(function* (input: FileInput, files: ReadonlyArray<StoredFile>) {
  const actor = yield* Actor;
  const { customer } = yield* Account;
  yield* requireOwn(input.serviceId);
  const id = yield* keep({ ...kept(input), adminId: actor._tag === "Admin" ? actor.id : null }, files);
  if (input.standing === "to_sign") yield* mailCustomer(customer.id, { _tag: "SignatureWanted", fileId: id });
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

/** Keeps a file that the customer sends. If it is one that they have signed, they need not sign it any more. */
export const send = Effect.fn("CustomerFiles.send")(function* (
  { answersId, serviceId }: OwnFileInput,
  files: ReadonlyArray<StoredFile>,
) {
  const writer = yield* Writer;
  const actor = yield* Actor;
  const { customer } = yield* Account;
  yield* Limits.allow(["customerFile", customer.id], { limit: 50, window: "1 day" });
  yield* requireOwn(serviceId);
  const answered = answersId === null ? null : yield* fileOf(answersId);
  if (answered !== null) {
    if (answered.standing === "internal") return yield* new NotFound();
    if (answered.standing !== "to_sign") return yield* refuse("signature_not_wanted");
    yield* writer
      .update(customerFiles)
      .set({ standing: "signed", signBy: null })
      .where(eq(customerFiles.id, answered.id));
  }
  const id = yield* keep(
    {
      title: answered?.title ?? String.slice(0, 200)(files[0]?.name ?? ""),
      standing: answered === null ? "shared" : "signed",
      serviceId: answered === null ? serviceId : answered.serviceId,
      answersId,
      isSent: true,
      adminId: actor._tag === "Admin" ? actor.id : null,
      contactId: contactId(actor),
    },
    files,
  );
  // Staff who do it for the customer know of it.
  if (actor._tag !== "Admin") yield* mailStaff({ _tag: "StaffFileReceived", fileId: id });
  return id;
});

export const edit = Effect.fn("CustomerFiles.edit")(function* (id: CustomerFileId, input: FileInput) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const before = yield* fileOf(id);
  const after = kept(input);
  if (Equal.equals(after, Struct.pick(before, ["title", "standing", "serviceId", "signBy"]))) return;
  yield* requireOwn(input.serviceId);
  yield* writer.update(customerFiles).set(after).where(eq(customerFiles.id, id));
  yield* auditAccount({ _tag: "AccountFileChanged", ...activityOf(input) });
  if (input.standing === "to_sign" && before.standing !== "to_sign") {
    yield* mailCustomer(customer.id, { _tag: "SignatureWanted", fileId: id });
  }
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

/** The files of an account that its customer sees. */
export const isSeen = (customerId: CustomerId) =>
  and(eq(customerFiles.customerId, customerId), ne(customerFiles.standing, "internal"));

export const ownList = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const found = yield* read.query.customerFiles.findMany({
    ...shown,
    where: { customerId: customer.id, standing: { ne: "internal" } },
    orderBy: { id: "desc" },
  });
  return Array.map(found, ({ service, ...file }): OwnFileView => ({
    ...file,
    service: serviceFor(customer.id, service),
  }));
}).pipe(Effect.withSpan("CustomerFiles.ownList"));

/** A file that the customer sees. The others are not there for them. */
export const ownFile = Effect.fn("CustomerFiles.ownFile")(function* (id: CustomerFileId) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  return yield* sending(
    yield* asked(
      read.query.customerFiles.findFirst({ where: { id, customerId: customer.id, standing: { ne: "internal" } } }),
    ),
  );
});
