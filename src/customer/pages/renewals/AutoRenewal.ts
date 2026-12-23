/**
 * Whether something renews itself. A service that does not is one whose end was asked for, so its switch asks for that
 * and takes it back.
 */
import { Schema } from "effect";
import { type Command, Component, UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { Failure } from "#components/Failure";
import * as Toggle from "#components/Toggle";
import type { Wording } from "#components/Words";
import { type CustomerSession, mayAccess } from "#domain/Access";
import { DomainId, ServiceId } from "#domain/Ids";
import type { OutlookEntry } from "#domain/Renewals";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { commands } from "../../Client.ts";
import { nameOf } from "./Name.ts";

class RenewDomain extends UiHttpApi.CommandService<RenewDomain>()("customer/renewals/RenewDomain", {
  ...commands,
  group: "domains",
  endpoint: "setAutoRenew",
}) {}
class EndService extends UiHttpApi.CommandService<EndService>()("customer/renewals/EndService", {
  ...commands,
  group: "services",
  endpoint: "cancel",
}) {}
class KeepService extends UiHttpApi.CommandService<KeepService>()("customer/renewals/KeepService", {
  ...commands,
  group: "services",
  endpoint: "withdrawCancellation",
}) {}

const Subject = Schema.TaggedUnion({ Service: { id: ServiceId }, Domain: { id: DomainId } });

type Turning = Command.Unmatched<unknown, Failure, EndService | KeepService | RenewDomain, "Effect">;

const RenewalSwitch = Toggle.make("AutoRenewal", Subject, (subject, isOn): Turning => {
  if (subject._tag === "Domain") {
    return RenewDomain.make({ params: { id: subject.id }, payload: { isAutomatic: isOn } });
  }
  const params = { id: subject.id };
  return isOn
    ? KeepService.make({ params })
    : EndService.make({ params, payload: { kind: "end_of_period", reason: "", stopDomain: false } });
}).pipe(Component.provide([RenewDomain.layer, EndService.layer, KeepService.layer]));

/** The switch for one of the renewals. Whoever may not change it sees how it stands. */
export const AutoRenewal = <M>(
  h: Html.H<M>,
  words: Wording,
  { renewals: own }: CustomerTexts,
  session: CustomerSession,
  { isAutomatic, isChangeable, what }: Pick<OutlookEntry, "isAutomatic" | "isChangeable" | "what">,
  isBare: boolean,
) => {
  const name = nameOf(words, what);
  return RenewalSwitch(h, {
    key: what.id,
    props: {
      subject: what,
      id: `renewal-${what.id}`,
      isOn: isAutomatic,
      isOff: !isChangeable || !mayAccess(session, what._tag === "Domain" ? "domains.change" : "services.change"),
      label: isBare ? words.messages.common.about(own.automatic, name) : own.automatic,
      isBare,
      told: { on: own.turnedOn(name), off: own.turnedOff(name) },
    },
  });
};
