/** What staff can do to the virtual machine of a service. */
import { Component, UiHttpApi } from "effect/ui";

import * as Machines from "#components/Machine";

import { commands } from "../../Client.ts";

class ActOnMachine extends UiHttpApi.CommandService<ActOnMachine>()("staff/ActOnMachine", {
  ...commands,
  group: "staffServices",
  endpoint: "act",
}) {}

export const Machine = Machines.make(ActOnMachine).pipe(Component.provide([ActOnMachine.layer]));
