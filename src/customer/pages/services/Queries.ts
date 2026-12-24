/** What the pages about a service ask for. */
import { Query, UiHttpApi } from "effect/ui";

import { Everything } from "#components/Everything";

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
export class GetMetering extends UiHttpApi.QueryService<GetMetering>()("customer/GetMetering", {
  ...queries,
  group: "services",
  endpoint: "metering",
}) {}

/** What a new mailbox makes old. The rest of the panel stays as it is, as each part of it asks the panel again. */
export const Mailboxes = Query.Tag("mailboxes");
export class GetMailboxes extends UiHttpApi.QueryService<GetMailboxes>()("customer/GetMailboxes", {
  ...outside,
  group: "services",
  endpoint: "mailboxes",
  staleTime: "5 minutes",
  tags: [Everything, Mailboxes],
}) {}
