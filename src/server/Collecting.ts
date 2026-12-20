/**
 * Takes in what has arrived in the mailboxes of the departments. A mail is
 * deleted there once the database has it, and not before. If wsctl ends in
 * between, the next round only deletes it.
 */
import { and, eq } from "drizzle-orm";
import { Array, Cause, DateTime, Duration, Effect, Number, Predicate } from "effect";

import type { MailAccountId } from "#domain/Ids";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Inbound from "./Inbound.ts";
import { readMailbox } from "./Jobs.ts";
import { exclusively } from "./Lease.ts";
import { type Mailbox, Mailboxes, type Waiting } from "./mail/Mailboxes.ts";
import { type Account, isOpen, mailboxOf } from "./MailAccounts.ts";
import { refused, unreachable } from "./modules/ModuleError.ts";
import { asked, inquiry, Office, operation } from "./Operation.ts";

const { mailAccounts, takenMails } = tables;

/** How long wsctl waits before it looks into a mailbox again. */
const pause = Duration.minutes(2);
/** After a failure it waits longer each time, but never longer than this. */
const longestPause = Duration.hours(1);
/** After so many failures in a row the staff are told. */
const worthTelling = 5;

/** What was taken in from a mailbox, but is perhaps still there. */
const takenFrom = ({ id }: Account) =>
  inquiry(Database.use(({ read }) => read.query.takenMails.findMany({ where: { accountId: id } })));

const forget = ({ id }: Account, { validity }: Mailbox, uid: number) =>
  operation(
    Writer.use((writer) =>
      writer
        .delete(takenMails)
        .where(and(eq(takenMails.accountId, id), eq(takenMails.validity, validity), eq(takenMails.uid, uid))),
    ),
  );

/** Takes in a mail. If that fails in wsctl, the mail stays where it is, and the others do not wait for it. */
const takeIn = Effect.fnUntraced(function* (account: Account, mailbox: Mailbox, { size, uid }: Waiting) {
  const { address, departmentId, id } = account;
  if (Predicate.isNull(departmentId)) return 0;
  const isWhole = size <= Inbound.largestMessage;
  const bytes = yield* mailbox.read(uid, isWhole ? Inbound.largestMessage : Inbound.beginning);
  const failures = yield* Inbound.takeFrom(
    {
      departmentId,
      address,
      alongside: Writer.use((writer) =>
        writer.insert(takenMails).values({ accountId: id, validity: mailbox.validity, uid }),
      ),
    },
    bytes,
    isWhole,
  ).pipe(
    Effect.as(0),
    Effect.catchCauseIf(
      (cause) => !Cause.hasInterruptsOnly(cause),
      (cause) => Effect.as(Effect.logError("A mail could not be filed.", cause), 1),
    ),
  );
  if (failures > 0) return failures;
  yield* mailbox.remove(uid);
  yield* forget(account, mailbox, uid);
  return 0;
});

/** Empties a mailbox as far as that goes in one round. Answers whether there is more. */
const empty = Effect.fn("Collecting.empty")(function* (account: Account) {
  const mailboxes = yield* Mailboxes;
  const mailbox = yield* mailboxes.open(yield* mailboxOf(account));
  const taken = yield* takenFrom(account);
  const isTaken = ({ uid }: Waiting) =>
    Array.some(taken, (mail) => mail.uid === uid && mail.validity === mailbox.validity);
  const left = Array.filter(mailbox.waiting, isTaken);
  const fresh = Array.filter(mailbox.waiting, Predicate.not(isTaken));
  yield* Effect.forEach(left, ({ uid }) => Effect.andThen(mailbox.remove(uid), forget(account, mailbox, uid)), {
    discard: true,
  });
  const failures = Number.sumAll(yield* Effect.forEach(fresh, (mail) => takeIn(account, mailbox, mail)));
  if (failures > 0) return yield* unreachable(`${failures} mails could not be taken in. The log of wsctl says why.`);
  return mailbox.isMore;
}, Effect.scoped);

const note = (id: MailAccountId, values: Partial<typeof mailAccounts.$inferInsert>) =>
  operation(Writer.use((writer) => writer.update(mailAccounts).set(values).where(eq(mailAccounts.id, id))));

/** Reads the mailbox of an account, and says when that is to be done again. */
export const collect = Effect.fn("Collecting.collect")(function* (id: MailAccountId) {
  const account = yield* inquiry(
    Database.use(({ read }) =>
      asked(read.query.mailAccounts.findFirst({ where: { id, departmentId: { isNotNull: true } } })),
    ),
  );
  yield* empty(account).pipe(
    exclusively(`mailbox:${id}`),
    Effect.flatMap((isMore) =>
      Effect.flatMap(DateTime.now, (now) =>
        note(id, {
          readAt: now,
          dueAt: isMore ? now : DateTime.addDuration(now, pause),
          trouble: null,
          failures: 0,
        }),
      ),
    ),
    Effect.catchTag(
      "ModuleError",
      Effect.fnUntraced(function* ({ detail }) {
        const now = yield* DateTime.now;
        const failures = account.failures + 1;
        const wait = Duration.min(Duration.times(pause, 2 ** Math.min(failures, 10)), longestPause);
        yield* note(id, { dueAt: DateTime.addDuration(now, wait), trouble: detail, failures });
        // The job itself is done in any case, as the next one is ordered by the time that stands at the account.
        return yield* failures === worthTelling ? refused(detail) : Effect.void;
      }),
    ),
  );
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
