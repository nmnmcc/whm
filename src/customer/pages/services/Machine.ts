/** What a customer can do to the virtual machine of a service, as far as the operator allows it. */
import { Component, UiHttpApi } from "effect/ui";

import * as Machines from "#components/Machine";

import { commands } from "../../Client.ts";

class ActOnMachine extends UiHttpApi.CommandService<ActOnMachine>()("customer/ActOnMachine", {
  ...commands,
  group: "services",
  endpoint: "act",
}) {}

export const Machine = Machines.make(ActOnMachine).pipe(Component.provide([ActOnMachine.layer]));
