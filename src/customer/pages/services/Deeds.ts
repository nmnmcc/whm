/** What a customer does with a service from any page about it: with its machine, its domain and its end. */
import { Component, UiHttpApi } from "effect/ui";

import * as Action from "#components/Action";
import * as More from "#components/More";
import { ServiceId } from "#domain/Ids";
import type { MachineAction } from "#domain/Modules";

import { commands } from "../../Client.ts";
import { KeepService } from "./Ending.ts";

class ActOnMachine extends UiHttpApi.CommandService<ActOnMachine>()("customer/ActOnMachine", {
  ...commands,
  group: "services",
  endpoint: "act",
}) {}
class LookAtDomain extends UiHttpApi.CommandService<LookAtDomain>()("customer/LookAtDomain", {
  ...commands,
  group: "services",
  endpoint: "look",
}) {}

const acting = (action: MachineAction) =>
  More.doing({ command: ActOnMachine, args: (id: ServiceId) => ({ params: { id, action } }) });

/** What can be done with a service, the first of which stands beside the menu. */
export const ServiceMenu = More.make("ServiceMenu", ServiceId, {
  start: acting("start"),
  shutdown: acting("shutdown"),
  reboot: acting("reboot"),
  reinstall: acting("reinstall"),
}).pipe(Component.provide(ActOnMachine.layer));

export const LookButton = Action.make("LookButton", ServiceId, {
  command: LookAtDomain,
  args: (id) => ({ params: { id } }),
}).pipe(Component.provide(LookAtDomain.layer));

export const KeepButton = Action.make("KeepButton", ServiceId, {
  command: KeepService,
  args: (id) => ({ params: { id } }),
}).pipe(Component.provide(KeepService.layer));
