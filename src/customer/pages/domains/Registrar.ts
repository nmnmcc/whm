/**
 * What is done with a domain at its registrar. That may be slow or not answer
 * at all, so the page shows its own records, and those of the registry as soon
 * as they are there.
 */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Leaving } from "#components/domain/Leaving";
import * as Revealed from "#components/Revealed";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import { DomainView } from "#domain/Domains";
import { DomainId } from "#domain/Ids";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { GetInformation } from "./Queries.ts";

class SetLock extends UiHttpApi.CommandService<SetLock>()("customer/SetLock", {
  ...commands,
  group: "domains",
  endpoint: "setLock",
}) {}
class ShowAuthCode extends UiHttpApi.CommandService<ShowAuthCode>()("customer/ShowAuthCode", {
  ...commands,
  group: "domains",
  endpoint: "showAuthCode",
  invalidates: () => [],
}) {}

const LockButton = Action.make("LockButton", Schema.Struct({ id: DomainId, isLocked: Schema.Boolean }), {
  command: SetLock,
  args: ({ id, isLocked }) => ({ params: { id }, payload: { isLocked } }),
});
const TransferCode = Revealed.make("TransferCode", DomainId, {
  command: ShowAuthCode,
  args: (id) => ({ params: { id } }),
  secretOf: Struct.get("code"),
});

export const Registrar = Html.component({
  name: "Registrar",
  props: Schema.Struct(Struct.pick(DomainView.fields, ["actions", "id", "name", "registrant"])),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    information: {
      query: GetInformation,
      // Where there is no registrar, nobody could tell.
      args: ({ props: { actions, id } }) => (Array.contains(actions, "lock") ? { params: { id } } : undefined),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { moving, registry } = texts.domains;
      const { actions, id, name, registrant } = h.props;
      const may = (action: (typeof actions)[number]) => Array.contains(actions, action);
      const found = AsyncResult.value(h.queries.information);
      const isLocked = Option.getOrNull(Option.map(found, Struct.get("isLocked")));
      const host = words.format.host(name);

      const lock = LockButton(h, { key: "lock", props: { subject: { id, isLocked: true }, label: moving.lock } });
      const unlock = LockButton(h, {
        key: "unlock",
        props: {
          subject: { id, isLocked: false },
          label: moving.unlock,
          doubt: { question: moving.unlockQuestion(host), consequence: moving.unlockConsequence },
        },
      });

      return h.div.class("stack stack-l").children(
        h.div
          .attr("role", "status")
          .children(AsyncResult.isFailure(h.queries.information) && h.p.class("faint").children(registry.unknown)),
        (may("lock") || may("authCode")) &&
          h.section.class("stack").children(
            h.h2(moving.title),
            isLocked !== null && h.p(isLocked ? moving.locked : moving.unlocked),
            Option.isSome(found) &&
              h.div
                .class("row")
                .children(may("lock") && isLocked !== true && lock, may("unlock") && isLocked !== false && unlock),
            may("authCode") &&
              Facts(h, [
                [
                  moving.code,
                  TransferCode(h, {
                    props: {
                      id,
                      label: moving.showCode,
                      hint: moving.codeHint,
                      nothing: moving.mailed(registrant.email),
                    },
                  }),
                ],
              ]),
          ),
        (may("release") || may("removal")) && Leaving(h, { props: { id, name, actions } }),
      );
    },
  })
  .pipe(Component.provide([GetInformation.layer, SetLock.layer, ShowAuthCode.layer]));
