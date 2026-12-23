/** The way that the mails of wsctl take, whether they get away on it, and the switch that stops them all. */
import { and, gt, isNotNull } from "drizzle-orm";
import { DateTime, Effect, Struct } from "effect";

import { MailWay } from "#domain/MailAccounts";
import type { MailSending } from "#domain/MailAccounts";

import { beyond } from "./database/Changes.ts";
import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { Mailer } from "./mail/Mailer.ts";
import { tryWay } from "./mail/Trial.ts";
import { isOpen, outgoing } from "./MailAccounts.ts";
import { unsupported } from "./modules/ModuleError.ts";
import { audit, Office } from "./Operation.ts";
import * as Settings from "./Settings.ts";

const { emailLogs } = tables;

export const way = Effect.gen(function* () {
  const { read } = yield* Database;
  const { usual } = yield* Mailer;
  const account = yield* read.query.mailAccounts.findFirst({ where: { sends: true } });
  if (account !== undefined) {
    const { address, id, service } = account;
    return MailWay.cases.Account.make({ id, address, service: service._tag, isOpen: isOpen(account) });
  }
  return usual === null ? MailWay.cases.Nowhere.make({}) : MailWay.cases.Server.make(usual);
}).pipe(Effect.withSpan("MailSending.way"));

/** How many mails of the last seven days have a word on what went wrong. */
const lately = Effect.fnUntraced(function* (trouble: typeof emailLogs.error) {
  const { read } = yield* Database;
  const { now } = yield* Office;
  return yield* read.$count(
    emailLogs,
    and(isNotNull(trouble), gt(emailLogs.createdAt, DateTime.subtract(now, { days: 7 }))),
  );
});

/** How many of them did not get away. */
export const failed = lately(emailLogs.error);
/** How many of them came back. */
export const returned = lately(emailLogs.returned);

export const state = Effect.gen(function* () {
  // With time, what did not get away is too long ago to tell of.
  yield* beyond;
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const last = yield* read.query.emailLogs.findFirst({
    where: { sentAt: { isNotNull: true } },
    columns: { sentAt: true },
    orderBy: { id: "desc" },
  });
  return {
    way: yield* way,
    on: settings.sendMails,
    sentAt: last?.sentAt ?? null,
    failed: yield* failed,
  } satisfies MailSending;
}).pipe(Effect.withSpan("MailSending.state"));

/** Stops all mails, or lets them go out again. */
export const switchTo = Effect.fn("MailSending.switchTo")(function* (on: boolean) {
  const { sendMails } = yield* Settings.change(Struct.assign({ sendMails: on }));
  if (sendMails !== on) yield* audit({ _tag: "MailsSwitched", on });
});

/** Sends a mail to whoever asks, so that they see whether one arrives, or what the mail server has against it. */
export const test = Effect.gen(function* () {
  const taken = yield* way;
  return yield* MailWay.match(taken, {
    Account: ({ address }) => Effect.flatMap(outgoing, (route) => tryWay(route, address)),
    Server: ({ address }) => tryWay(null, address),
    Nowhere: () => unsupported("There is no mail server. Add a mail account first."),
  });
}).pipe(Effect.withSpan("MailSending.test"));
