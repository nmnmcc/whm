/**
 * What can be done with a service as it is now: with its account at the panel, with what was agreed about it, and with
 * its state. What people come to its page for stands beside the menu.
 */
import { Component, UiHttpApi } from "effect/ui";

import * as Action from "#components/Action";
import * as More from "#components/More";
import type { Wording } from "#components/Words";
import { ServiceId } from "#domain/Ids";
import type { PanelAbilities, PanelWork, StaffServiceView } from "#domain/Services";
import { isLiveService, isOpenService } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import type { Visit } from "../../Visit.ts";
import { watching, WatchRecord } from "../../Watch.ts";

export class GetAbilities extends UiHttpApi.QueryService<GetAbilities>()("staff/GetAbilities", {
  ...queries,
  group: "staffServices",
  endpoint: "abilities",
}) {}
export class WorkAtPanel extends UiHttpApi.CommandService<WorkAtPanel>()("staff/WorkAtPanel", {
  ...commands,
  group: "staffServices",
  endpoint: "work",
}) {}
class SignInToPanel extends UiHttpApi.CommandService<SignInToPanel>()("staff/SignInToPanel", {
  ...commands,
  group: "staffServices",
  endpoint: "signIn",
}) {}
class RemoveService extends UiHttpApi.CommandService<RemoveService>()("staff/RemoveService", {
  ...commands,
  group: "staffServices",
  endpoint: "remove",
}) {}

const about = (id: ServiceId) => ({ params: { id } });

const work = (payload: PanelWork) =>
  More.doing({
    command: WorkAtPanel,
    needs: "services.commands",
    args: (id: ServiceId) => ({ params: { id }, payload }),
  });

export const SignInButton = Action.make("SignInButton", ServiceId, {
  command: SignInToPanel,
  needs: "services.passwords",
  args: (id) => ({ params: { id }, query: {} }),
}).pipe(Component.provide(SignInToPanel.layer));

/** Gives the account the package of the plan once more, as somebody may have changed it at the panel. */
export const AgainButton = Action.make("ApplyPlanButton", ServiceId, {
  command: WorkAtPanel,
  needs: "services.commands",
  args: (id) => ({ params: { id }, payload: { _tag: "Change" as const } }),
}).pipe(Component.provide(WorkAtPanel.layer));

export const ServiceDeeds = More.make("ServiceDeeds", ServiceId, {
  ...watching((id: ServiceId) => ({ _tag: "Service", id })),
  create: work({ _tag: "Create" }),
  unsuspend: work({ _tag: "Unsuspend" }),
  change: work({ _tag: "Change" }),
  terminate: work({ _tag: "Terminate" }),
  remove: More.doing({ command: RemoveService, args: about, backTo: () => StaffRoute.Services.href() }),
}).pipe(Component.provide([WatchRecord.layer, WorkAtPanel.layer, RemoveService.layer]));

type Form = "end" | "handover" | "password" | "suspend";

/** The entries that stand beside the menu, and those in it. What is not possible now is not there. */
export const entriesOf = (
  {
    texts,
    visit,
    words,
  }: { readonly texts: StaffTexts; readonly visit: Component.Shared.Value<typeof Visit>; readonly words: Wording },
  service: StaffServiceView,
  {
    abilities,
    isLate,
    title,
    watched,
  }: {
    readonly abilities: PanelAbilities;
    readonly isLate: boolean;
    readonly title: string;
    readonly watched: More.Entry | false;
  },
): { readonly front: ReadonlyArray<More.Entry>; readonly rest: ReadonlyArray<More.Entry> } => {
  const { sales, titles } = texts;
  const own = sales.service;
  const { cancellation, customer, failedSetup, id, nextDue, panel, parent, status } = service;
  const can = new Set(service.actions);
  const mayChange = visit.may("services.change");
  const mayWork = visit.may("services.commands");
  const maySecret = visit.may("services.passwords");
  const isLive = isLiveService(status);

  const asking = (form: Form, entry: Pick<More.Entry, "group" | "icon" | "isBad" | "label">): More.Entry => ({
    ...entry,
    href: StaffRoute.Service.href({ params: { id }, search: { form } }),
  });
  const { account, state, terms } = own.groups;

  // A set-up that has failed is tried again with the form for it.
  const creating: More.Entry | false = failedSetup === null &&
    mayWork &&
    can.has("create") && {
      name: "create",
      label: panel === null ? own.activate : own.create,
      icon: "check",
      isMain: true,
    };
  const resuming: More.Entry | false = mayWork &&
    can.has("unsuspend") && { name: "unsuspend", label: own.unsuspend, icon: "check", isMain: true };
  const writing: More.Entry | false = visit.sees("WriteMail") && {
    label: texts.customers.customer.write,
    icon: "mail",
    group: account,
    href: StaffRoute.WriteMail.href({ search: { service: id } }),
  };
  const changing: More.Entry | false = mayChange &&
    status === "active" &&
    service.productId !== null && {
      label: sales.change.link,
      icon: "switch",
      group: terms,
      href: StaffRoute.ServiceChange.href({ params: { id } }),
    };

  const isSuspended = status === "suspended";
  const showsChange = !isLate && status === "active";
  const mayEnd = mayChange && isLive;

  return {
    front: More.possible([creating, resuming, isSuspended && writing, showsChange && changing]),
    rest: More.possible([
      maySecret &&
        can.has("password") &&
        abilities.password !== null &&
        asking("password", { label: own.password, icon: "key", group: account }),
      mayWork &&
        panel !== null &&
        can.has("change") && {
          name: "change",
          label: own.change,
          icon: "renew",
          group: account,
          success: own.changed,
        },
      !isSuspended && writing,
      !showsChange && changing,
      mayChange &&
        status === "active" &&
        nextDue !== null &&
        cancellation === null && {
          label: sales.change.due.move,
          icon: "schedule",
          group: terms,
          href: StaffRoute.ServiceChange.href({ params: { id }, search: { kind: "day" } }),
        },
      mayChange &&
        isOpenService(status) &&
        parent === null && {
          label: titles.NewAddon,
          icon: "add",
          group: terms,
          href: StaffRoute.NewService.href({ params: { id: customer.id }, search: { parent: id } }),
        },
      mayChange && {
        label: words.messages.common.edit,
        icon: "edit",
        group: terms,
        href: StaffRoute.EditService.href({ params: { id } }),
      },
      mayWork &&
        can.has("suspend") &&
        // Whoever suspends a service once more gives another reason for it.
        asking("suspend", { label: isSuspended ? own.changeSuspension : own.suspend, icon: "suspend", group: state }),
      maySecret &&
        isLive &&
        parent === null &&
        asking("handover", { label: sales.handover.link, icon: "customer", group: state }),
      mayEnd &&
        asking("end", {
          label: cancellation === null ? own.end : own.changeEnd,
          icon: "close",
          group: state,
          isBad: true,
        }),
      // What does not run has no day on which it could end. Only what it has left at its panel goes.
      !mayEnd &&
        mayWork &&
        can.has("terminate") && {
          name: "terminate",
          label: own.terminate,
          icon: "close",
          group: state,
          isBad: true,
          doubt: {
            question: own.terminateQuestion(title),
            consequence: panel === null ? own.endConsequence : own.terminateConsequence,
          },
        },
      !isOpenService(status) && {
        name: "remove",
        label: sales.record.remove,
        icon: "delete",
        group: state,
        isBad: true,
        doubt: { question: sales.record.question(title), consequence: sales.record.consequence },
      },
      {
        label: titles.NewTodo,
        icon: "check",
        href: StaffRoute.Todos.href({ search: { edit: "new", of: "Service", about: id } }),
      },
      {
        label: titles.NewNote,
        icon: "note",
        href: StaffRoute.Notes.href({ search: { edit: "new", of: "Service", about: id } }),
      },
      watched,
    ]),
  };
};
