/** What staff write to customers, and the log of everything that was sent. */
import { and, eq, inArray, ne, type SQL } from "drizzle-orm";
import { Array, Effect, Option, Redacted, Result, Schema } from "effect";
import { Base64Url } from "effect/encoding";

import { type CustomerId, CustomerId as CustomerIds, type EmailLogId } from "#domain/Ids";
import { IssuedStatus } from "#domain/Invoices";
import type { StaffMailFilter } from "#domain/Mail";
import { Audience, type Mailing, type Meant, topicOf } from "#domain/Mailings";
import { Matter } from "#domain/Message";
import { pageOf, size } from "#domain/Page";
import { variablesOf } from "#domain/Templates";
import { find } from "#domain/Translated";
import { LiveServiceStatus } from "#domain/Vocabulary";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, containing, given } from "./database/Search.ts";
import { mailCustomer } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import { checkAll } from "./mail/Template.ts";
import { Account, asked, audit, auditAccount, Office, operation, withAccount } from "./Operation.ts";
import { Vault } from "./security/Vault.ts";
import { ownTemplate } from "./Templates.ts";

const { customers, domains, invoices, projects, services } = tables;

/** Whom something goes to that staff write. */
const readersOf = Effect.fnUntraced(function* ({ audience, isMarketing }: Meant) {
  const { read } = yield* Database;
  const having = (condition: SQL) =>
    inArray(
      customers.id,
      read
        .select({ id: services.customerId })
        .from(services)
        .where(and(inArray(services.status, LiveServiceStatus.literals), condition)),
    );
  const isMeant = Audience.match(audience, {
    Customer: ({ id }) => eq(customers.id, id),
    Group: ({ id }) => eq(customers.groupId, id),
    Product: ({ id }) => having(eq(services.productId, id)),
    Server: ({ id }) => having(eq(services.serverId, id)),
    Everyone: () => undefined,
    Service: ({ id }) =>
      inArray(customers.id, read.select({ id: services.customerId }).from(services).where(eq(services.id, id))),
    Domain: ({ id }) =>
      inArray(customers.id, read.select({ id: domains.customerId }).from(domains).where(eq(domains.id, id))),
    Invoice: ({ id }) =>
      inArray(
        customers.id,
        read
          .select({ id: invoices.customerId })
          .from(invoices)
          .where(and(eq(invoices.id, id), inArray(invoices.status, IssuedStatus.literals))),
      ),
    Project: ({ id }) =>
      inArray(customers.id, read.select({ id: projects.customerId }).from(projects).where(eq(projects.id, id))),
  });
  return yield* read
    .select({ id: customers.id, name: customers.name })
    .from(customers)
    .where(and(ne(customers.status, "closed"), isMarketing ? eq(customers.marketing, true) : undefined, isMeant))
    .orderBy(customers.id);
});

/** So many are named to whoever is about to write to them. */
const named = 3;

/** Who would get what staff write. */
export const count = Effect.fn("Mails.count")(function* (meant: Meant) {
  const readers = yield* readersOf(meant);
  return { customers: readers.length, names: Array.map(Array.take(readers, named), ({ name }) => name) };
});

const isMatter = Schema.is(Matter);

/** Sends what staff have written to everyone whom it is for. Answers how many that are. */
export const send = Effect.fn("Mails.send")(function* (mailing: Mailing) {
  const { audience, ...written } = mailing;
  const { settings } = yield* Office;
  const topic = topicOf(audience._tag);
  yield* checkAll(written.draft, variablesOf(topic));
  if (written.templateId !== null) yield* ownTemplate(written.templateId, topic);
  const readers = yield* readersOf(mailing);
  yield* Effect.forEach(
    readers,
    ({ id }) => {
      const about: Matter = isMatter(audience) ? audience : { _tag: "Customer", id };
      return mailCustomer(id, { _tag: "Custom", about, ...written });
    },
    { discard: true },
  );
  if (Array.isArrayNonEmpty(readers)) {
    const subject = find(written.draft, [settings.language])?.text.subject ?? "";
    yield* audit(
      { _tag: "MessageSent", subject, customers: readers.length },
      isMatter(audience) ? readers[0].id : null,
    );
  }
  return { customers: readers.length };
});

const entry = { id: true, recipient: true, subject: true, createdAt: true } as const;
const content = { language: true, body: true } as const;
const staffEntry = { ...entry, customerId: true, message: true, sentAt: true, error: true } as const;

/** The mails that the people of the account got. */
export const ownLog = Effect.fn("Mails.ownLog")(function* (before?: EmailLogId) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  return pageOf(
    yield* read.query.emailLogs.findMany({
      columns: entry,
      where: {
        id: after(before),
        customerId: customer.id,
        isOwn: true,
        sentAt: { isNotNull: true },
      },
      orderBy: { id: "desc" },
      limit: size + 1,
    }),
  );
});

export const ownMail = Effect.fn("Mails.ownMail")(function* (id: EmailLogId) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  return yield* asked(
    read.query.emailLogs.findFirst({
      columns: { ...entry, ...content },
      where: { id, customerId: customer.id, isOwn: true, sentAt: { isNotNull: true } },
    }),
  );
});

/** All mails, or those about one customer, also if they could not be sent. */
export const log = Effect.fn("Mails.log")(function* (
  { before, search, state }: StaffMailFilter,
  customerId?: CustomerId,
) {
  const { read } = yield* Database;
  const like = { ilike: containing(search ?? "") };
  return pageOf(
    yield* read.query.emailLogs.findMany({
      columns: staffEntry,
      where: {
        id: after(before),
        customerId: given(customerId),
        ...(search === undefined || search === "" ? {} : { OR: [{ subject: like }, { recipient: like }] }),
        sentAt: given(state === undefined ? undefined : state === "sent" ? { isNotNull: true } : { isNull: true }),
        error: given(state === "failed" ? { isNotNull: true } : state === "withheld" ? { isNull: true } : undefined),
      },
      orderBy: { id: "desc" },
      limit: size + 1,
    }),
  );
});

/** Any mail, or one about a customer. */
export const mail = Effect.fn("Mails.mail")(function* (id: EmailLogId, customerId?: CustomerId) {
  const { read } = yield* Database;
  return yield* asked(
    read.query.emailLogs.findFirst({
      columns: { ...staffEntry, ...content },
      where: { id, customerId: given(customerId) },
    }),
  );
});

/** Ends the news and offers for whoever has the link from one of them. */
export const unsubscribe = Effect.fn("Mails.unsubscribe")(function* (token: string) {
  const vault = yield* Vault;
  const sealed = Result.getSuccess(Base64Url.decode(token));
  const opened = Option.isNone(sealed) ? Option.none() : yield* vault.tryOpen("unsubscribe", sealed.value);
  const id = Option.flatMap(opened, (secret) => Schema.decodeOption(CustomerIds)(Redacted.value(secret)));
  if (Option.isNone(id)) return yield* refuse("link_expired");
  return yield* operation(
    withAccount(id.value)(
      Effect.gen(function* () {
        const writer = yield* Writer;
        const { customer } = yield* Account;
        if (!customer.marketing) return;
        yield* writer.update(customers).set({ marketing: false }).where(eq(customers.id, customer.id));
        yield* auditAccount({ _tag: "ProfileChanged" });
      }),
    ),
  );
});
