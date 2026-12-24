/** What a customer has done with a domain from more than one of the pages about it. */
import { type Command, Component, UiHttpApi } from "effect/ui";

import * as Action from "#components/Action";
import type { Failure } from "#components/Failure";
import * as More from "#components/More";
import * as Toggle from "#components/Toggle";
import { DomainId } from "#domain/Ids";

import { commands } from "../../Client.ts";

export class SetLock extends UiHttpApi.CommandService<SetLock>()("customer/SetLock", {
  ...commands,
  group: "domains",
  endpoint: "setLock",
}) {}
export class OrderExtra extends UiHttpApi.CommandService<OrderExtra>()("customer/OrderExtra", {
  ...commands,
  group: "domains",
  endpoint: "orderExtra",
}) {}
export class EndExtra extends UiHttpApi.CommandService<EndExtra>()("customer/EndExtra", {
  ...commands,
  group: "domains",
  endpoint: "endExtra",
}) {}
class ResendVerification extends UiHttpApi.CommandService<ResendVerification>()("customer/ResendVerification", {
  ...commands,
  group: "domains",
  endpoint: "resendVerification",
}) {}

/** It only leads to the pages on which something is done, so it needs nothing itself. */
export const DomainMenu = More.make<DomainId, string, Readonly<Record<string, never>>>("DomainMenu", DomainId, {});

export const LockSwitch = Toggle.make("LockSwitch", DomainId, (id, isLocked) =>
  SetLock.make({ params: { id }, payload: { isLocked } }),
).pipe(Component.provide(SetLock.layer));

export const ResendButton = Action.make("ResendButton", DomainId, {
  command: ResendVerification,
  args: (id) => ({ params: { id } }),
}).pipe(Component.provide(ResendVerification.layer));

type Protecting = Command.Unmatched<unknown, Failure, EndExtra | OrderExtra, "Effect">;

/** Hides the registrant in what the registry tells everyone. Where that costs something, it is ordered as any other extra. */
export const ProtectionSwitch = Toggle.make("ProtectionSwitch", DomainId, (id, isOn): Protecting =>
  isOn
    ? OrderExtra.make({ params: { id }, payload: { extra: "idProtection" } })
    : EndExtra.make({ params: { id, extra: "idProtection" } }),
).pipe(Component.provide([OrderExtra.layer, EndExtra.layer]));
