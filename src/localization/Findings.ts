/** What is not well with an installation, in words. The pages of the staff and the command line say the same. */
import { Finding } from "#domain/Health";

import type { StaffTexts } from "./catalogs/en/staff/index.ts";
import { moduleName } from "./Cells.ts";
import type { Format } from "./Format.ts";

export const findingText = (
  { health: { health: own }, modules }: Pick<StaffTexts, "health" | "modules">,
  format: Format,
) =>
  Finding.match({
    DailyWorkLate: ({ endedAt }) =>
      endedAt === null ? own.DailyWorkLate.never : own.DailyWorkLate.since(format.instant(endedAt)),
    JobsWaiting: ({ jobs, since }) => own.JobsWaiting(format.count(jobs), format.instant(since)),
    DiskFull: ({ free, size }) => own.DiskFull(format.fileSize(free), format.fileSize(size)),
    MailsOnlyLogged: () => own.MailsOnlyLogged,
    MailServerClosed: ({ address, detail }) => own.MailServerClosed(address, detail),
    MailsNotSent: ({ mails }) => own.MailsNotSent(format.count(mails)),
    SenderUnproven: ({ domain, lacks }) => own.SenderUnproven(domain, format.list(lacks)),
    WorkFailed: ({ jobs }) => own.WorkFailed(format.count(jobs)),
    SystemSilent: ({ calls, module }) => own.SystemSilent(moduleName(module, modules), format.count(calls)),
    HookFailing: ({ name, since }) => own.HookFailing(name, format.instant(since)),
    ProxyUnknown: () => own.ProxyUnknown,
    ClocksApart: ({ seconds }) => own.ClocksApart(format.count(seconds)),
    TestMode: ({ module }) => own.TestMode(moduleName(module, modules)),
    BackupLate: ({ madeAt }) => (madeAt === null ? own.BackupLate.never : own.BackupLate.since(format.instant(madeAt))),
    OneStepOnly: ({ admins }) => own.OneStepOnly(format.count(admins)),
  });
