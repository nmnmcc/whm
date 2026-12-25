/** The mails that somebody finds in an account, and what they can do with them. */
import { and, countDistinct, desc, eq, getColumns, ilike, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { Array, type DateTime, Effect, Option, Schema, Struct } from "effect";

import type { CustomerSession } from "#domain/Access";
import { NotFound } from "#domain/Errors";
import type { CustomerId, EmailLogId } from "#domain/Ids";
import type { MailFilter } from "#domain/Mail";
import { isOpen, type MessageName } from "#domain/Message";
import { pageOf, size } from "#domain/Page";
import type { Email } from "#domain/Text";
import { AccountMailKind, OwnMailKind } from "#domain/Vocabulary";

import * as CustomerFiles from "./CustomerFiles.ts";
import { Database } from "./database/Database.ts";
import { customerFiles, emailLogs, users } from "./database/schema/index.ts";
import { containing, naming } from "./database/Search.ts";
import * as Jobs from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import { following } from "./Occasion.ts";
import { Account, asked, auditAccount } from "./Operation.ts";
import { standingOf } from "./OwnMatters.ts";
import * as Postman from "./Postman.ts";
import { newestYear, yearOf } from "./Years.ts";

/**
 * The mails that somebody finds in an account: those to its people, and those to them alone about how they sign in or
 * about their place in this account. An administrator who acts for the customer got none of the latter.
 */
const foundBy = (customerId: CustomerId, { as }: CustomerSession) => {
  const theirs =
    as._tag === "Staff"
      ? undefined
      : and(
          isNull(emailLogs.customerId),
          naming(emailLogs.names, [as._tag === "Contact" ? as.userId : as.id]),
          or(eq(emailLogs.kind, "signIn"), naming(emailLogs.names, [customerId])),
        );
  return and(
    isNotNull(emailLogs.sentAt),
    inArray(emailLogs.kind, [...OwnMailKind.literals]),
    or(and(eq(emailLogs.customerId, customerId), eq(emailLogs.isOwn, true)), theirs),
  );
};

/** Puts what went to whoever reads before what others got, as each gets it in their own language. */
const theirsFirst = ({ as }: CustomerSession) => {
  const reader = as._tag === "Staff" ? null : as._tag === "Contact" ? as.userId : as.id;
  return sql`${emailLogs.recipient} = (select ${users.email} from ${users} where ${users.id} = ${reader}) desc nulls last, ${emailLogs.id}`;
};

const isAccountKind = Schema.is(AccountMailKind);

/** All of these mails are of such a kind. */
const kind = sql<OwnMailKind>`${emailLogs.kind}`;

/**
 * The mails that somebody finds in the account. One that several of its people got is there once, as whoever reads got
 * it, and otherwise as the first of them did.
 */
export const list = Effect.fn("OwnMails.list")(function* (
  { before, kind: wanted, recipient, search, year }: MailFilter,
  session: CustomerSession,
) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const inYear = yield* yearOf;
  const id = sql<EmailLogId>`(array_agg(${emailLogs.id} order by ${emailLogs.id}))[1]`;
  const pattern = containing(search ?? "");
  const { entries, isLast } = pageOf(
    yield* read
      .select({
        id,
        recipients: sql<ReadonlyArray<Email>>`json_agg(${emailLogs.recipient} order by ${theirsFirst(session)})`,
        subject: sql<string>`(array_agg(${emailLogs.subject} order by ${theirsFirst(session)}))[1]`,
        kind,
        matter: emailLogs.matter,
        createdAt: sql<DateTime.Utc>`min(${emailLogs.createdAt})`.mapWith(emailLogs.createdAt),
      })
      .from(emailLogs)
      .where(
        and(
          foundBy(customer.id, session),
          wanted === undefined ? undefined : eq(emailLogs.kind, wanted),
          year === undefined ? undefined : eq(inYear(emailLogs.createdAt), year),
        ),
      )
      .groupBy(emailLogs.mailId, emailLogs.kind, emailLogs.matter)
      .having(
        and(
          sql`bool_or(${or(ilike(emailLogs.subject, pattern), ilike(emailLogs.recipient, pattern))})`,
          recipient === undefined ? undefined : sql`bool_or(${eq(emailLogs.recipient, recipient)})`,
          before === undefined ? undefined : lt(id, before),
        ),
      )
      .orderBy(desc(id))
      .limit(size + 1),
  );
  const standing = yield* standingOf(Array.map(entries, Struct.get("matter")), session);
  return {
    entries: Array.map(entries, ({ matter, ...entry }) => ({ ...entry, about: standing(matter) })),
    isLast,
  };
});

/** What there is to choose from among these mails. */
export const summary = Effect.fn("OwnMails.summary")(function* (session: CustomerSession) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const year = (yield* yearOf)(emailLogs.createdAt);
  const isTheirs = foundBy(customer.id, session);
  const kinds = yield* read
    .select({ kind, mails: countDistinct(emailLogs.mailId) })
    .from(emailLogs)
    .where(isTheirs)
    .groupBy(emailLogs.kind);
  const years = yield* read.selectDistinct({ year }).from(emailLogs).where(isTheirs);
  const recipients = yield* read
    .selectDistinct({ recipient: emailLogs.recipient })
    .from(emailLogs)
    .where(isTheirs)
    .orderBy(emailLogs.recipient);
  return {
    kinds,
    years: Array.sort(Array.map(years, Struct.get("year")), newestYear),
    recipients: Array.map(recipients, Struct.get("recipient")),
    files: yield* read.$count(customerFiles, CustomerFiles.isSeen(customer.id)),
  };
});

/** Messages to one address, which somebody has chosen. Those who get mails of the kind have not. */
const chosen: ReadonlyArray<MessageName> = ["AddressChanged", "Custom", "MailboxSettings"];

/**
 * What goes out if a mail of the account is sent once more, to those who get mails of its kind now. There is nothing if
 * it let its reader in, or if what it said is not so any more.
 */
const again = Effect.fnUntraced(function* ({
  content,
  isOwn,
  kind: of,
}: Pick<typeof emailLogs.$inferSelect, "content" | "isOwn" | "kind">) {
  const { customer } = yield* Account;
  if (!isOwn || !isAccountKind(of) || content === null || !isOpen(content)) return Option.none();
  const { id } = customer;
  const recipient = Array.contains(chosen, content._tag)
    ? ({ _tag: "Owner", customerId: id } as const)
    : ({ _tag: "Customer", id } as const);
  const next = { recipient, message: content };
  return (yield* Postman.wouldReach(next)) ? Option.some(next) : Option.none();
});

export const view = Effect.fn("OwnMails.view")(function* (id: EmailLogId, session: CustomerSession) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const mail = read.select({ id: emailLogs.mailId }).from(emailLogs).where(eq(emailLogs.id, id));
  const [first, ...others] = yield* read
    .select({ ...getColumns(emailLogs), kind })
    .from(emailLogs)
    .where(and(foundBy(customer.id, session), eq(emailLogs.mailId, mail)))
    .orderBy(theirsFirst(session));
  if (first === undefined) return yield* new NotFound();
  const standing = yield* standingOf([first.matter], session);
  return {
    ...Struct.pick(first, ["id", "subject", "kind", "createdAt", "language", "body"]),
    recipients: Array.map([first, ...others], ({ recipient }) => recipient),
    about: standing(first.matter),
    isRepeatable: Option.isSome(yield* again(first)),
  };
});

/** Sends a mail of the account once more. What led to the first one has led to this one too. */
export const repeat = Effect.fn("OwnMails.repeat")(function* (id: EmailLogId) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const mail = yield* asked(
    read.query.emailLogs.findFirst({
      where: { id, customerId: customer.id, isOwn: true, sentAt: { isNotNull: true } },
    }),
  );
  const next = yield* again(mail);
  if (Option.isNone(next)) return yield* refuse("mail_not_repeatable");
  yield* Limits.allow(["repeatedMail", customer.id], { limit: 20, window: "1 day" });
  yield* Jobs.mail(next.value.recipient, next.value.message).pipe(following(mail.occasion));
  return yield* auditAccount({ _tag: "MessageSent", subject: mail.subject, customers: 1 });
});
