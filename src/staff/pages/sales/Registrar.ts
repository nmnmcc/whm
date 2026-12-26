/** What is done with a domain at its registrar, and what that knows of it. */
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import { Leaving } from "#components/domain/Leaving";
import { GetSigning, signingLine } from "#components/domain/Signing";
import { SettingLines } from "#components/Lines";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import * as Revealed from "#components/Revealed";
import { Day, Facts } from "#components/Show";
import { DomainBadge } from "#components/Status";
import { Words } from "#components/Words";
import { DomainPart, StaffDomainView } from "#domain/Domains";
import { DomainId } from "#domain/Ids";
import { DomainJob } from "#domain/Job";

import { commands, outside } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

export class WorkAtRegistrar extends UiHttpApi.CommandService<WorkAtRegistrar>()("staff/WorkAtRegistrar", {
  ...commands,
  group: "staffDomains",
  endpoint: "work",
}) {}
export class GetInformation extends UiHttpApi.QueryService<GetInformation>()("staff/GetInformation", {
  ...outside,
  group: "staffDomains",
  endpoint: "information",
}) {}
class SetLock extends UiHttpApi.CommandService<SetLock>()("staff/SetLock", {
  ...commands,
  group: "staffDomains",
  endpoint: "setLock",
}) {}
class ShowAuthCode extends UiHttpApi.CommandService<ShowAuthCode>()("staff/ShowAuthCode", {
  ...commands,
  group: "staffDomains",
  endpoint: "showAuthCode",
  invalidates: () => [],
}) {}

export const WorkButton = Action.make("WorkButton", Schema.Struct({ id: DomainId, work: DomainJob }), {
  command: WorkAtRegistrar,
  needs: "services.commands",
  args: ({ id, work }) => ({ params: { id }, payload: { work } }),
});
const LockButton = Action.make("LockButton", Schema.Struct({ id: DomainId, isLocked: Schema.Boolean }), {
  command: SetLock,
  needs: "services.commands",
  args: ({ id, isLocked }) => ({ params: { id }, payload: { isLocked } }),
});
const TransferCode = Revealed.make("TransferCode", DomainId, {
  command: ShowAuthCode,
  needs: "services.passwords",
  args: (id) => ({ params: { id } }),
  secretOf: Struct.get("code"),
});

export const Registrar = Html.component({
  name: "Registrar",
  props: Schema.Struct(Struct.pick(StaffDomainView.fields, ["actions", "id", "name"])),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    information: {
      query: GetInformation,
      args: ({ props: { actions, id } }) => (Array.contains(actions, "sync") ? { params: { id } } : undefined),
    },
    signing: {
      query: GetSigning,
      args: ({ props: { actions, id } }) => (Array.contains(actions, "sign") ? { params: { id } } : undefined),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { domain: own, domains, state } = texts.sales;
      const { format } = words;
      const { actions, id } = h.props;
      const may = new Set(actions);
      const name = format.host(h.props.name);

      /** What the registrar charges for, and nobody can take back. */
      const ordering = (work: "register" | "renew" | "transfer") =>
        may.has(work) &&
        WorkButton(h, {
          key: work,
          props: {
            subject: { id, work },
            label: own[work],
            look: "main",
            doubt: { question: own.workQuestion[work](name), consequence: own.costs },
          },
        });
      const lock = (isLocked: boolean) =>
        isLocked
          ? may.has("unlock") &&
            LockButton(h, {
              key: "unlock",
              props: {
                subject: { id, isLocked: false },
                label: own.unlock,
                look: "text",
                doubt: { question: own.unlockQuestion(name), consequence: own.unlockConsequence },
              },
            })
          : may.has("lock") &&
            LockButton(h, {
              key: "lock",
              props: { subject: { id, isLocked: true }, label: own.lockNow, look: "text" },
            });

      return h.section.class("card stack").children(
        h.h2(own.section),
        h.div.class("row").children(
          ordering("register"),
          ordering("transfer"),
          ordering("renew"),
          may.has("sync") &&
            WorkButton(h, {
              key: "sync",
              props: { subject: { id, work: "sync" }, label: own.sync, success: own.synced },
            }),
          may.has("nameservers") &&
            Opening(h, {
              props: {
                label: own.nameservers,
                needs: "services.commands",
                href: StaffRoute.Domain.href({ params: { id }, search: { form: "nameservers" } }),
              },
            }),
          ...Array.map(
            DomainPart.literals,
            (part) =>
              may.has(part) &&
              LinkButton(h, {
                label: words.messages.registry.part[part],
                href: StaffRoute.DomainPart.href({ params: { id, part } }),
              }).key(part),
          ),
        ),
        may.has("sync") &&
          h.section.class("stack").children(
            h.h3(own.known),
            Loaded(h, words, h.queries.information, ({ expiresOn, isLocked, nameservers, status }) =>
              Facts(h, [
                [state, DomainBadge(h, words, status)],
                [domains.expiresOn, expiresOn === null ? null : Day(h, words, expiresOn)],
                [own.nameservers, h.div(...Array.map(nameservers, (host) => h.div.key(host).children(host)))],
                [
                  own.lock,
                  isLocked === null
                    ? null
                    : h.div.class("row").children(isLocked ? own.isOn : own.isOff, lock(isLocked)),
                ],
              ]),
            ),
          ),
        may.has("sign") && SettingLines(h, [signingLine(h, words, h.props, h.queries.signing)]),
        may.has("authCode") &&
          Facts(h, [[own.authCode, TransferCode(h, { props: { id, label: own.showAuthCode, nothing: own.mailed } })]]),
        (may.has("release") || may.has("removal")) && Leaving(h, { props: { id, name: h.props.name, actions } }),
      );
    },
  })
  .pipe(
    Component.provide([
      WorkAtRegistrar.layer,
      GetInformation.layer,
      GetSigning.layer,
      SetLock.layer,
      ShowAuthCode.layer,
    ]),
  );
