/**
 * Takes in what has arrived in the mailboxes of the departments. A mail is
 * deleted there once the database has it, and not before. If wsctl ends in
 * between, the next round only deletes it.
 *
 * What cannot be taken in is the trouble of one mail, not of its mailbox. A
 * job of its own goes on with it, and the rounds pass it over.
 */
import { and, eq, sql } from "drizzle-orm";
import { Array, type Cause, DateTime, Duration, Effect, Option, Predicate } from "effect";

import { NotFound } from "#domain/Errors";
import type { DepartmentId, MailAccountId } from "#domain/Ids";
import type { Job } from "#domain/Job";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Inbound from "./Inbound.ts";
import { Jobs, readMailbox } from "./Jobs.ts";
import { exclusively } from "./Lease.ts";
import { type Mailbox, Mailboxes, type Waiting } from "./mail/Mailboxes.ts";
import { type Account, isOpen, mailboxOf } from "./MailAccounts.ts";
import { refused, unreachable } from "./modules/ModuleError.ts";
import { begun } from "./Occasion.ts";
import { asked, inquiry, Office, operation } from "./Operation.ts";

const { mailAccountDays, mailAccounts, takenMails } = tables;

/** How long wsctl waits before it looks into a mailbox again. */
const pause = Duration.minutes(2);
/** After a failure it waits longer each time, but never longer than this. */
const longestPause = Duration.hours(1);
/** After so many failures in a row the staff are told. */
const worthTelling = 5;
/** So many mails are deleted in one round, and no more are tried if the server deletes none. */
const mostDeleted = 100;

/** An account whose mailbox is read for a department. */
type Reading = Account & { readonly departmentId: DepartmentId };

type Known = typeof takenMails.$inferSelect;

/** The mails that wsctl knows: it has them and is to delete them there, or a job is to take them in. */
const knownOf = ({ id: accountId }: Account) =>
  inquiry(Database.use(({ read }) => read.query.takenMails.findMany({ where: { accountId } })));

const forget = ({ accountId, uid, validity }: Omit<Known, "isFiled">) =>
  operation(
    Writer.use((writer) =>
      writer
        .delete(takenMails)
        .where(and(eq(takenMails.accountId, accountId), eq(takenMails.validity, validity), eq(takenMails.uid, uid))),
    ),
  );

const isWhole = ({ size }: Waiting): boolean => size <= Inbound.largestMessage;

const contentOf = (mailbox: Mailbox, mail: Waiting) =>
  mailbox.read(mail.uid, isWhole(mail) ? Inbound.largestMessage : Inbound.beginning);

/** Files a mail, and notes in the same transaction that the database has it. */
const enter = Effect.fnUntraced(function* (account: Reading, { validity }: Mailbox, mail: Waiting, bytes: Uint8Array) {
  const { address, departmentId, id: accountId } = account;
  const alongside = Writer.use((writer) =>
    writer
      .insert(takenMails)
      .values({ accountId, validity, uid: mail.uid })
      .onConflictDoUpdate({
        target: [takenMails.accountId, takenMails.validity, takenMails.uid],
        set: { isFiled: true },
      }),
  );
  yield* Inbound.takeFrom({ accountId, departmentId, address, alongside }, bytes, isWhole(mail));
});

/** Has a job go on with a mail. */
const leave = Effect.fnUntraced(function* (
  { id: accountId }: Account,
  { validity }: Mailbox,
  { size, uid }: Waiting,
  cause: Cause.Cause<unknown>,
) {
  yield* Effect.logWarning("A mail could not be taken in, and is tried again by itself", cause);
  yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      yield* writer.insert(takenMails).values({ accountId, validity, uid, isFiled: false }).onConflictDoNothing();
      yield* Jobs.use((jobs) =>
        jobs.offer({ _tag: "File", accountId, validity, uid, size }, { id: `file:${accountId}:${validity}:${uid}` }),
      );
    }),
  );
});

/** Takes in a mail if it is still there. What comes of it has nothing to do with the others. */
const takeIn = Effect.fnUntraced(
  function* (account: Reading, mailbox: Mailbox, mail: Waiting) {
    const bytes = yield* contentOf(mailbox, mail);
    if (Option.isSome(bytes)) yield* enter(account, mailbox, mail, bytes.value);
  },
  (taking, account, mailbox, mail) =>
    Effect.catchCause(
      taking,
      Effect.fnUntraced(function* (cause) {
        yield* leave(account, mailbox, mail, cause);
        // The server may hang up because of this very mail, so that the next round has to begin behind it.
        if (!(yield* mailbox.isOpen)) return yield* unreachable("The connection broke while a mail was read.");
        return undefined;
      }),
    ),
  begun,
);

/** Deletes in the mailbox what the database has. Answers why, if the server does not delete all of it. */
const clear = Effect.fnUntraced(function* (mailbox: Mailbox, filed: ReadonlyArray<Known>) {
  const [deleted, [trouble]] = yield* Effect.partition(filed, (mail) => Effect.as(mailbox.remove(mail.uid), mail));
  yield* Effect.forEach(deleted, forget, { discard: true });
  if (trouble === undefined) return null;
  return (yield* mailbox.isOpen) ? trouble.detail : yield* trouble;
});

/** Empties a mailbox as far as that goes in one round. */
const empty = Effect.fn("Collecting.empty")(function* (account: Reading) {
  const mailboxes = yield* Mailboxes;
  const mailbox = yield* mailboxes.open(yield* mailboxOf(account));
  const isOfNow = ({ validity }: Known) => validity === mailbox.validity;
  const known = yield* knownOf(account);
  const { gone, isMore, mails } = yield* mailbox.besides(Array.map(Array.filter(known, isOfNow), ({ uid }) => uid));
  yield* Effect.forEach(
    Array.filter(known, (mail) => !isOfNow(mail) || Array.contains(gone, mail.uid)),
    forget,
    { discard: true },
  );
  yield* Effect.forEach(mails, (mail) => takeIn(account, mailbox, mail), { discard: true });
  const filed = Array.filter(yield* knownOf(account), ({ isFiled }) => isFiled);
  return { isMore, trouble: yield* clear(mailbox, Array.take(filed, mostDeleted)) };
}, Effect.scoped);

/** Notes how a round went, and counts it among those of today. The account may have been removed in the meantime. */
const finish = Effect.fnUntraced(function* (
  accountId: MailAccountId,
  isRead: boolean,
  values: Partial<typeof mailAccounts.$inferInsert>,
) {
  const writer = yield* Writer;
  const { today: day } = yield* Office;
  const kept = yield* writer
    .update(mailAccounts)
    .set(values)
    .where(eq(mailAccounts.id, accountId))
    .returning({ id: mailAccounts.id });
  if (Array.isArrayEmpty(kept)) return;
  const { failed, worked } = mailAccountDays;
  yield* writer
    .insert(mailAccountDays)
    .values({ accountId, day, worked: isRead ? 1 : 0, failed: isRead ? 0 : 1 })
    .onConflictDoUpdate({
      target: [mailAccountDays.accountId, mailAccountDays.day],
      set: isRead ? { worked: sql`${worked} + 1` } : { failed: sql`${failed} + 1` },
    });
}, operation);

const find = Effect.fnUntraced(function* (id: MailAccountId) {
  const account = yield* Database.use(({ read }) => asked(read.query.mailAccounts.findFirst({ where: { id } })));
  const { departmentId } = account;
  return Predicate.isNull(departmentId) ? yield* new NotFound() : ({ ...account, departmentId } satisfies Reading);
}, inquiry);

/** Nobody else opens the mailbox in the meantime. */
const alone = (id: MailAccountId) => exclusively(`mailbox:${id}`);

/** Reads the mailbox of an account, and says when that is to be done again. */
export const collect = Effect.fn("Collecting.collect")(function* (id: MailAccountId) {
  const account = yield* find(id);
  yield* empty(account).pipe(
    alone(id),
    // That something cannot be deleted there is no reason to look there less often.
    Effect.map(({ isMore, trouble }) => ({
      isRead: true,
      failures: 0,
      trouble,
      wait: isMore ? Duration.zero : pause,
      isNews: trouble !== account.trouble,
    })),
    Effect.catchTag("ModuleError", ({ detail }) => {
      const failures = account.failures + 1;
      return Effect.succeed({
        isRead: false,
        failures,
        trouble: detail,
        wait: Duration.min(Duration.times(pause, 2 ** Math.min(failures, 10)), longestPause),
        isNews: failures === worthTelling,
      });
    }),
    Effect.flatMap(
      Effect.fnUntraced(function* ({ failures, isNews, isRead, trouble, wait }) {
        const now = yield* DateTime.now;
        const read = isRead ? { readAt: now } : {};
        yield* finish(id, isRead, { ...read, dueAt: DateTime.addDuration(now, wait), trouble, failures });
        // The job itself is done in any case, as the next one is ordered by the time that stands at the account.
        return yield* isNews && trouble !== null ? refused(trouble) : Effect.void;
      }),
    ),
  );
});

type Stuck = Pick<Extract<Job, { readonly _tag: "File" }>, "accountId" | "size" | "uid" | "validity">;

/** Goes on with a mail that could not be taken in. The next round deletes it. */
export const file = Effect.fn("Collecting.file")(function* ({ accountId, size, uid, validity }: Stuck) {
  const account = yield* find(accountId);
  yield* Effect.gen(function* () {
    const mailboxes = yield* Mailboxes;
    const mailbox = yield* mailboxes.open(yield* mailboxOf(account));
    // Its number may mean another mail by now, or the job was interrupted after it was filed.
    const isWaiting =
      mailbox.validity === validity &&
      Array.some(yield* knownOf(account), (mail) => mail.validity === validity && mail.uid === uid && !mail.isFiled);
    if (!isWaiting) return;
    const bytes = yield* contentOf(mailbox, { size, uid });
    yield* Option.match(bytes, {
      onNone: () => forget({ accountId, validity, uid }),
      onSome: (content) => enter(account, mailbox, { size, uid }, content),
    });
  }).pipe(Effect.scoped, alone(accountId));
});

/** Orders the reading of every mailbox whose time has come, if wsctl is let in. */
export const order = Effect.gen(function* () {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const due = yield* read.query.mailAccounts.findMany({
    columns: { id: true, service: true, grant: true },
    where: { departmentId: { isNotNull: true }, dueAt: { lte: now } },
  });
  yield* Effect.forEach(Array.filter(due, isOpen), ({ id }) => readMailbox(id), { discard: true });
}).pipe(inquiry, Effect.withSpan("Collecting.order"));
