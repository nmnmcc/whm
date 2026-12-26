/** What the pages about a service ask for. */
import { AsyncResult } from "effect/reactivity";
import { Query, UiHttpApi } from "effect/ui";

import { known } from "#components/Everything";

import { outside, queries } from "../../Client.ts";

export class GetService extends UiHttpApi.QueryService<GetService>()("customer/GetService", {
  ...queries,
  group: "services",
  endpoint: "get",
}) {}
export class GetSite extends UiHttpApi.QueryService<GetSite>()("customer/GetSite", {
  ...queries,
  group: "services",
  endpoint: "site",
}) {}
export class GetUsage extends UiHttpApi.QueryService<GetUsage>()("customer/GetUsage", {
  ...queries,
  group: "services",
  endpoint: "usage",
}) {}
/** A machine does something else every minute. */
export class GetMachine extends UiHttpApi.QueryService<GetMachine>()("customer/GetMachine", {
  ...outside,
  group: "services",
  endpoint: "machine",
  staleTime: "50 seconds",
  refetchInterval: "1 minute",
}) {}
export class GetReinstallation extends UiHttpApi.QueryService<GetReinstallation>()("customer/GetReinstallation", {
  ...queries,
  group: "services",
  endpoint: "reinstallation",
}) {}
export class GetMetering extends UiHttpApi.QueryService<GetMetering>()("customer/GetMetering", {
  ...queries,
  group: "services",
  endpoint: "metering",
}) {}

/** What is ordered at the backups makes them old. As long as something goes on there, they are asked for again and again. */
export const SiteBackupsTag = Query.Tag("siteBackups");
export class GetBackups extends UiHttpApi.QueryService<GetBackups>()("customer/GetBackups", {
  ...outside,
  group: "services",
  endpoint: "backups",
  staleTime: "5 minutes",
  tags: [...known.tags, SiteBackupsTag],
  refetchInterval: (result) =>
    AsyncResult.isSuccess(result) && result.value.run !== null && result.value.run.endedAt === null
      ? "15 seconds"
      : undefined,
}) {}

/** What a change of the mail makes old. The rest of the panel stays as it is, as each part of it asks the panel again. */
export const SiteMailTag = Query.Tag("siteMail");
export class GetMail extends UiHttpApi.QueryService<GetMail>()("customer/GetMail", {
  ...outside,
  group: "services",
  endpoint: "mail",
  staleTime: "5 minutes",
  tags: [...known.tags, SiteMailTag],
}) {}
