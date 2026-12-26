/** What is not well with an installation, in words. The pages of the staff and the command line say the same. */
import { Array } from "effect";

import { Finding } from "#domain/Health";

import type { StaffTexts } from "./catalogs/en/staff/index.ts";
import { moduleName, type Naming } from "./Cells.ts";
import type { Format } from "./Format.ts";
import type { Messages } from "./Messages.ts";

export const findingText = (
  { health: { health: own } }: Pick<StaffTexts, "health">,
  { vocabulary }: Pick<Messages, "vocabulary">,
  format: Format,
  naming: Naming,
) =>
  Finding.match({
    ServerSilent: ({ checks, name, since }) =>
      own.ServerSilent(
        name,
        format.list(Array.map(checks, (check) => vocabulary.serverPart[check])),
        format.instant(since),
      ),
    DailyWorkLate: ({ endedAt }) =>
      endedAt === null ? own.DailyWorkLate.never : own.DailyWorkLate.since(format.instant(endedAt)),
    TaskHeldBack: ({ count, limit, task }) =>
      own.TaskHeldBack(vocabulary.scheduledTask[task], format.number(count), format.number(limit)),
    JobsWaiting: ({ jobs, since }) => own.JobsWaiting(format.count(jobs), format.instant(since)),
    DiskFull: ({ free, size }) => own.DiskFull(format.fileSize(free), format.fileSize(size)),
    MailsOnlyLogged: () => own.MailsOnlyLogged,
    MailServerClosed: ({ address, detail }) => own.MailServerClosed(address, detail),
    MailsNotSent: ({ mails }) => own.MailsNotSent(format.count(mails)),
    MailsReturned: ({ mails }) => own.MailsReturned(format.count(mails)),
    SenderUnproven: ({ domain, lacks }) => own.SenderUnproven(domain, format.list(lacks)),
    WorkFailed: ({ jobs }) => own.WorkFailed(format.count(jobs)),
    SystemSilent: ({ calls, module }) => own.SystemSilent(moduleName(module, naming), format.count(calls)),
    UseUnknown: ({ services }) => own.UseUnknown(format.count(services)),
    FilesUnavailable: ({ files }) => own.FilesUnavailable(format.count(files)),
    HookFailing: ({ name, since }) => own.HookFailing(name, format.instant(since)),
    KeyEnding: ({ expiresAt, hasEnded, name, owner }) =>
      own.KeyEnding[hasEnded ? "over" : "soon"](name, owner, format.instant(expiresAt)),
    SecretEnding: ({ endsOn, hasEnded, name }) =>
      own.SecretEnding[hasEnded ? "over" : "soon"](name, format.day(endsOn)),
    ProxyUnknown: () => own.ProxyUnknown,
    ClocksApart: ({ seconds }) => own.ClocksApart(format.count(seconds)),
    TestMode: ({ module }) => own.TestMode(moduleName(module, naming)),
    BackupLate: ({ madeAt }) => (madeAt === null ? own.BackupLate.never : own.BackupLate.since(format.instant(madeAt))),
    OneStepOnly: ({ admins }) => own.OneStepOnly(format.count(admins)),
  });
