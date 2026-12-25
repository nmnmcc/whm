/** What both pages about members ask the server. */
import { UiHttpApi } from "effect/ui";

import { commands, queries } from "../../Client.ts";

const group = "account";

export class GetMembers extends UiHttpApi.QueryService<GetMembers>()("customer/GetMembers", {
  ...queries,
  group,
  endpoint: "members",
}) {}
export class InviteAgain extends UiHttpApi.CommandService<InviteAgain>()("customer/InviteAgain", {
  ...commands,
  group,
  endpoint: "inviteContact",
}) {}
export class RemoveContact extends UiHttpApi.CommandService<RemoveContact>()("customer/RemoveContact", {
  ...commands,
  group,
  endpoint: "removeContact",
}) {}
