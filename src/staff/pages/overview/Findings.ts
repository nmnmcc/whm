/** What is not well with this installation, in words and with the page where one sees more of it. */
import { UiHttpApi } from "effect/ui";

import type { Wording } from "#components/Words";
import { Finding } from "#domain/Health";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { moduleName } from "#localization/Cells";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";

export class GetHealth extends UiHttpApi.QueryService<GetHealth>()("staff/GetHealth", {
  ...queries,
  group: "overview",
  endpoint: "health",
}) {}

export const findingsIn = ({ health, modules }: StaffTexts, { format }: Wording) => {
  const { health: own } = health;
  return Finding.match({
    DailyWorkLate: ({ endedAt }) => ({
      text: endedAt === null ? own.DailyWorkLate.never : own.DailyWorkLate.since(format.instant(endedAt)),
      tag: "DailyWork" as const,
      href: StaffRoute.DailyWork.href(),
    }),
    JobsWaiting: ({ jobs, since }) => ({
      text: own.JobsWaiting(format.count(jobs), format.instant(since)),
      tag: "Failures" as const,
      href: StaffRoute.Failures.href(),
    }),
    MailsOnlyLogged: () => ({
      text: own.MailsOnlyLogged,
      tag: "Mails" as const,
      href: StaffRoute.Mails.href(),
    }),
    MailsNotSent: ({ mails }) => ({
      text: own.MailsNotSent(format.count(mails)),
      tag: "Mails" as const,
      href: StaffRoute.Mails.href(),
    }),
    WorkFailed: ({ jobs }) => ({
      text: own.WorkFailed(format.count(jobs)),
      tag: "Failures" as const,
      href: StaffRoute.Failures.href(),
    }),
    SystemSilent: ({ calls, module }) => ({
      text: own.SystemSilent(moduleName(module, modules), format.count(calls)),
      tag: "ModuleCalls" as const,
      href: StaffRoute.ModuleCalls.href(),
    }),
    HookFailing: ({ id, name, since }) => ({
      text: own.HookFailing(name, format.instant(since)),
      tag: "Hook" as const,
      href: StaffRoute.Hook.href({ params: { id } }),
    }),
    TestMode: ({ module }) => ({
      text: own.TestMode(moduleName(module, modules)),
      tag: "Gateways" as const,
      href: StaffRoute.Gateways.href(),
    }),
    BackupLate: ({ madeAt }) => ({
      text: madeAt === null ? own.BackupLate.never : own.BackupLate.since(format.instant(madeAt)),
      tag: "Backups" as const,
      href: StaffRoute.Backups.href(),
    }),
    OneStepOnly: ({ admins }) => ({
      text: own.OneStepOnly(format.count(admins)),
      tag: "Admins" as const,
      href: StaffRoute.Admins.href(),
    }),
  });
};
