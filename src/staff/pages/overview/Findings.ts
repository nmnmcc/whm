/** What is not well with this installation, in words and with the page where one sees more of it. */
import { UiHttpApi } from "effect/ui";

import type { Wording } from "#components/Words";
import { Connection } from "#domain/Connections";
import { Finding } from "#domain/Health";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { findingText } from "#localization/Findings";

import { queries } from "../../Client.ts";
import { modulePlace } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";

export class GetHealth extends UiHttpApi.QueryService<GetHealth>()("staff/GetHealth", {
  ...queries,
  group: "overview",
  endpoint: "health",
}) {}

/** The page of a connection. */
const connectionPlace = Connection.match({
  Module: ({ kind, name }) => modulePlace[kind](name),
  Mail: ({ id }) => ({ tag: "MailAccount" as const, href: StaffRoute.MailAccount.href({ params: { id } }) }),
  Hook: ({ id }) => ({ tag: "Hook" as const, href: StaffRoute.Hook.href({ params: { id } }) }),
  SignIn: ({ id }) => ({
    tag: "IdentityProvider" as const,
    href: StaffRoute.IdentityProvider.href({ params: { id } }),
  }),
  Application: ({ id }) => ({ tag: "Application" as const, href: StaffRoute.Application.href({ params: { id } }) }),
});

/** The page with more about a finding. There is none for what only the machine of wsctl can tell. */
const placeOf = Finding.match({
  ServerSilent: ({ id }) => ({ tag: "Server" as const, href: StaffRoute.Server.href({ params: { id } }) }),
  DailyWorkLate: () => ({ tag: "DailyWork" as const, href: StaffRoute.DailyWork.href() }),
  TaskHeldBack: ({ task }) => ({ tag: "DailyTask" as const, href: StaffRoute.DailyTask.href({ params: { task } }) }),
  JobsWaiting: () => ({ tag: "Health" as const, href: StaffRoute.Health.href() }),
  DiskFull: () => ({ tag: "Files" as const, href: StaffRoute.Files.href() }),
  MailsOnlyLogged: () => ({ tag: "Log" as const, href: StaffRoute.Log.href({ search: { kind: "Mail" } }) }),
  MailServerClosed: () => null,
  MailsNotSent: () => ({ tag: "Log" as const, href: StaffRoute.Log.href({ search: { kind: "Mail" } }) }),
  MailsReturned: () => ({
    tag: "Log" as const,
    href: StaffRoute.Log.href({ search: { kind: "Mail", only: "failed" } }),
  }),
  SenderUnproven: () => null,
  WorkFailed: () => ({ tag: "Health" as const, href: StaffRoute.Health.href() }),
  SystemSilent: () => ({ tag: "Log" as const, href: StaffRoute.Log.href({ search: { kind: "Call" } }) }),
  UseUnknown: () => ({ tag: "Servers" as const, href: StaffRoute.Servers.href() }),
  FilesUnavailable: () => ({
    tag: "Downloads" as const,
    href: StaffRoute.Downloads.href({ search: { link: "broken" } }),
  }),
  HookFailing: ({ id }) => ({ tag: "Hook" as const, href: StaffRoute.Hook.href({ params: { id } }) }),
  KeyEnding: () => ({ tag: "ApiKeys" as const, href: StaffRoute.ApiKeys.href() }),
  SecretEnding: ({ connection }) => connectionPlace(connection),
  ProxyUnknown: () => null,
  ClocksApart: () => null,
  TestMode: () => ({ tag: "Connections" as const, href: StaffRoute.Connections.href() }),
  BackupLate: () => ({ tag: "Backups" as const, href: StaffRoute.Backups.href() }),
  OneStepOnly: () => ({ tag: "Admins" as const, href: StaffRoute.Admins.href() }),
});

export const findingsIn = (texts: StaffTexts, { format, messages, naming }: Wording) => {
  const textOf = findingText(texts, messages, format, naming);
  return (finding: Finding) => ({ text: textOf(finding), place: placeOf(finding) });
};
